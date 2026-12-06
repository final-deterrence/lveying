import { createHash, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import type { Danmaku, DanmakuReview, DanmakuSettings } from '../types';
import { getDatabase, insertDanmaku, transaction } from './database';
import { canonicalIp } from './ip';
import {
  DANMAKU_DUPLICATE_WINDOW_MS, duplicateContentKey, getDanmakuSettings,
  guardDay, isDanmakuSubmissionOpen, reviewDanmaku, RULES_UNDECIDED,
} from './danmakuPolicy';
import { getDanmakuAiMode, isDanmakuAiIpCooldownEnabled } from './danmakuAi';
import { isDanmakuLengthValid } from './danmakuLength';

export const DANMAKU_CLIENT_COOKIE = 'lveying_danmaku_client';
export const MAX_DANMAKU_BODY_BYTES = 4096;
const WINDOW_MS = 60_000;
const AI_VIOLATION_WINDOW_MS = 5 * WINDOW_MS;

export function getDanmakuClientIp(request: Request): string | null {
  // 只接受由入口 Nginx 覆盖的 X-Real-IP；不信任客户端可追加的 X-Forwarded-For。
  const header = request.headers.get('x-real-ip');
  if (header !== null) return canonicalIp(header);
  return process.env.NODE_ENV === 'production' ? null : '127.0.0.1';
}

function ipRateKey(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  // IPv6 按 /64 网段汇总，防止仅轮换同一网段的地址绕过 IP 上限。
  const [left, right] = ip.split('::');
  const leading = left ? left.split(':') : [];
  const trailing = right ? right.split(':') : [];
  const groups = right === undefined ? leading : [...leading, ...Array(8 - leading.length - trailing.length).fill('0'), ...trailing];
  return `${groups.slice(0, 4).map(group => group.padStart(4, '0')).join(':')}::/64`;
}

export function getDanmakuClientId(request: Request): string {
  const value = request.headers.get('cookie')?.split(';')
    .map(entry => entry.trim()).find(entry => entry.startsWith(`${DANMAKU_CLIENT_COOKIE}=`))
    ?.slice(DANMAKU_CLIENT_COOKIE.length + 1);
  return value && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)
    ? value.toLowerCase() : randomUUID();
}

type Submission =
  | { ok: true; danmaku: Danmaku }
  | { ok: false; reason: 'banned' | 'closed' }
  | { ok: false; reason: 'rate_limit'; retryAfter: number };

function findPreviousManualDecision(db: ReturnType<typeof getDatabase>, content: string): DanmakuReview | null {
  const row = db.prepare(`SELECT COALESCE(r.status, 'approved') AS status
    FROM danmakus d LEFT JOIN danmaku_reviews r ON r.danmaku_id = d.id
    WHERE d.content = ? AND (r.source = 'manual' OR (r.danmaku_id IS NULL AND d.censor = 1))
    ORDER BY d.seq DESC LIMIT 1`).get(content);
  if (!row || (row.status !== 'approved' && row.status !== 'rejected')) return null;
  const status = row.status as DanmakuReview['status'];
  return {
    status,
    source: 'auto',
    reason: `复用历史人工审核结论：${status === 'approved' ? '通过' : '拦截'}`,
  };
}

export function submitDanmaku(
  content: string, ip: string, clientId: string,
  settings?: DanmakuSettings, now = Date.now(),
): Submission {
  const db = getDatabase();
  const canonical = canonicalIp(ip);
  if (!canonical) throw new Error('无效的弹幕 IP');
  ip = canonical;
  const normalizedContent = duplicateContentKey(content);
  const contentHash = createHash('sha256').update(normalizedContent).digest('hex');
  const ipKey = ipRateKey(ip);
  let duplicateContent = false;

  // 开放状态、限频检查、计数和消息写入使用同一个事务。
  return transaction(db, () => {
    if (!isDanmakuSubmissionOpen()) return { ok: false, reason: 'closed' };
    const config = settings ?? getDanmakuSettings();
    const policy = config.rateLimit;
    const cutoff = now - WINDOW_MS;
    const cleanup = db.prepare("SELECT value FROM metadata WHERE key = 'rate_cleanup_at'").get();
    if (!cleanup || now - Number(cleanup.value) >= WINDOW_MS) {
      db.prepare('DELETE FROM danmaku_rate_events WHERE timestamp <= ?').run(cutoff);
      db.prepare('DELETE FROM danmaku_ai_violation_events WHERE timestamp <= ?').run(now - AI_VIOLATION_WINDOW_MS);
      db.prepare('DELETE FROM danmaku_submission_events WHERE timestamp <= ?').run(now - AI_VIOLATION_WINDOW_MS);
      db.prepare('DELETE FROM danmaku_cooldowns WHERE until_at <= ?').run(now);
      db.prepare('DELETE FROM danmaku_guard_counters WHERE day < ?').run(guardDay(now - 30 * 24 * 60 * 60 * 1000));
      db.prepare("INSERT INTO metadata VALUES ('rate_cleanup_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(now));
    }
    const countBlocked = (reason: 'banned' | 'rate_limit' | 'duplicate') => {
      db.prepare(`INSERT INTO danmaku_guard_counters (day, reason, total) VALUES (?, ?, 1)
        ON CONFLICT(day, reason) DO UPDATE SET total = total + 1`).run(guardDay(now), reason);
    };
    const temporarilyBlocked = getDanmakuAiMode() === 'auto' && db.prepare(`SELECT 1 FROM danmaku_cooldowns
      WHERE until_at > ? AND ((scope = 'browser' AND key = ?) OR (? = 1 AND scope = 'ip' AND key = ?))`)
      .get(now, clientId, Number(isDanmakuAiIpCooldownEnabled()), ip);
    if (temporarilyBlocked || db.prepare('SELECT 1 FROM banned_ips WHERE ip = ?').get(ip)) {
      countBlocked('banned');
      return { ok: false, reason: 'banned' };
    }
    if (policy.enabled) {
      const client = db.prepare(`SELECT COUNT(*) AS count, MIN(timestamp) AS oldest, MAX(timestamp) AS latest
        FROM danmaku_rate_events WHERE client_key = ? AND timestamp > ?`).get(clientId, cutoff)!;
      const network = db.prepare(`SELECT COUNT(*) AS count, MIN(timestamp) AS oldest
        FROM danmaku_rate_events WHERE ip_key = ? AND timestamp > ?`).get(ipKey, cutoff)!;
      const duplicate = db.prepare(`SELECT MAX(timestamp) AS latest FROM danmaku_rate_events
        WHERE client_key = ? AND content_hash = ? AND timestamp > ?`).get(clientId, contentHash, cutoff)!;

      let retryAt = now;
      const deferUntil = (at: number) => {
        if (at > retryAt) retryAt = at;
      };
      if (client.latest !== null) deferUntil(Number(client.latest) + policy.intervalSeconds * 1000);
      if (Number(client.count) >= policy.clientPerMinute) deferUntil(Number(client.oldest) + WINDOW_MS);
      if (Number(network.count) >= policy.ipPerMinute) deferUntil(Number(network.oldest) + WINDOW_MS);
      duplicateContent = policy.rejectDuplicates && duplicate.latest !== null
        && Number(duplicate.latest) + DANMAKU_DUPLICATE_WINDOW_MS > now;
      if (retryAt > now) {
        const retryAfter = Math.max(1, Math.ceil((retryAt - now) / 1000));
        countBlocked('rate_limit');
        return { ok: false, reason: 'rate_limit', retryAfter };
      }

      db.prepare('INSERT INTO danmaku_rate_events (client_key, ip_key, content_hash, timestamp) VALUES (?, ?, ?, ?)')
        .run(clientId, ipKey, contentHash, now);
      if (duplicateContent) countBlocked('duplicate');
    }
    db.prepare('INSERT INTO danmaku_submission_events (ip_key, timestamp) VALUES (?, ?)').run(ipKey, now);
    const ruleReview = reviewDanmaku(content, config.moderation);
    const previousDecision = config.moderation.enabled && ruleReview.status !== 'rejected'
      ? findPreviousManualDecision(db, content) : null;
    const initialReview = previousDecision ?? ruleReview;
    const review = duplicateContent && !previousDecision && initialReview.status !== 'rejected'
      ? { status: 'pending' as const, source: 'auto' as const, reason: '重复内容已记录，转人工审核' }
      : initialReview;
    const approved = review.status === 'approved';
    const danmaku: Danmaku = { id: randomUUID(), content, timestamp: now, censor: approved, ip,
      ...(approved ? { censoredAt: now } : {}), review };
    insertDanmaku(db, danmaku);
    db.prepare('INSERT INTO danmaku_reviews (danmaku_id, status, source, reason) VALUES (?, ?, ?, ?)')
      .run(danmaku.id, review.status, review.source, review.reason);
    return { ok: true, danmaku };
  });
}

function recordRejectedWithinTransaction(db: ReturnType<typeof getDatabase>, danmaku: Danmaku, clientId: string, now: number): void {
  const ip = danmaku.ip;
  if (!ip) return;
  db.prepare('INSERT INTO danmaku_ai_violation_events (danmaku_id, client_key, ip, timestamp) VALUES (?, ?, ?, ?)')
    .run(danmaku.id, clientId, ip, danmaku.timestamp);
  const cutoff = now - AI_VIOLATION_WINDOW_MS;
  const { browserCount, ipCount } = db.prepare(`SELECT COUNT(CASE WHEN client_key = ? THEN 1 END) AS browserCount,
      COUNT(CASE WHEN ip = ? THEN 1 END) AS ipCount
      FROM danmaku_ai_violation_events WHERE timestamp > ?`).get(clientId, ip, cutoff)!;
  const block = db.prepare(`INSERT INTO danmaku_cooldowns VALUES (?, ?, ?)
      ON CONFLICT(scope, key) DO UPDATE SET until_at = MAX(until_at, excluded.until_at)`);
  if (Number(browserCount) >= 3) block.run('browser', clientId, now + AI_VIOLATION_WINDOW_MS);
  if (isDanmakuAiIpCooldownEnabled() && Number(ipCount) >= 20) {
    const { total } = db.prepare('SELECT COUNT(*) AS total FROM danmaku_submission_events WHERE ip_key = ? AND timestamp > ?')
      .get(ipRateKey(ip), cutoff)!;
    if (Number(total) > 0 && Number(ipCount) >= Number(total) * 0.8) {
      block.run('ip', ip, now + 2 * WINDOW_MS);
    }
  }
}

export function recordRejectedDanmaku(danmaku: Danmaku, clientId: string, now = Date.now()): void {
  const db = getDatabase();
  transaction(db, () => recordRejectedWithinTransaction(db, danmaku, clientId, now));
}

export function saveDanmakuAiReview(danmaku: Danmaku, clientId: string, review: DanmakuReview, now = Date.now()): void {
  const mode = getDanmakuAiMode();
  const ip = danmaku.ip;
  if (mode === 'off' || !ip) return;
  const db = getDatabase();
  transaction(db, () => {
    // Re-read the switch and rules after the network call. Manual decisions take priority.
    if (reviewDanmaku(danmaku.content, getDanmakuSettings().moderation).reason !== RULES_UNDECIDED) return;
    const status = mode === 'shadow' ? 'pending' : review.status;
    const suggestion = { approved: '建议通过', rejected: '建议删除', pending: '待人工' }[review.status];
    const reason = mode === 'shadow' ? `${suggestion} · ${review.reason}` : review.reason;
    const applied = db.prepare(`UPDATE danmaku_reviews SET status = ?, reason = ?
      WHERE danmaku_id = ? AND status = 'pending' AND source = 'auto' AND reason = ?`)
      .run(status, reason, danmaku.id, RULES_UNDECIDED).changes;
    if (!applied || status === 'pending') return;
    if (status === 'approved') {
      db.prepare('UPDATE danmakus SET censor = 1, censored_at = ? WHERE id = ?').run(now, danmaku.id);
      return;
    }

    recordRejectedWithinTransaction(db, danmaku, clientId, now);
  });
}

export class DanmakuBodyError extends Error {
  constructor(public readonly status: 400 | 413, message: string) { super(message); }
}

export async function readDanmakuContent(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) throw new DanmakuBodyError(400, '弹幕内容不能为空');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_DANMAKU_BODY_BYTES) {
        await reader.cancel();
        throw new DanmakuBodyError(413, '提交内容过大');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new DanmakuBodyError(400, '请求内容必须是有效 JSON'); }
  const content = parsed && typeof parsed === 'object' && 'content' in parsed ? parsed.content : undefined;
  if (typeof content !== 'string' || !content.trim()) throw new DanmakuBodyError(400, '弹幕内容不能为空');
  if (!isDanmakuLengthValid(content.trim())) {
    throw new DanmakuBodyError(400, '弹幕超出长度限制（汉字及全角字符按2计，其他字符按1计，上限40）');
  }
  return content.trim();
}
