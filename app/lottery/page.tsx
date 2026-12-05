'use client';

import { useEffect, useState } from 'react';
import GuestNavBar from '@/components/GuestNavBar';
import { formatNumber } from '@/lib/lotteryStage';
import { MAX_TICKET_NUMBER } from '@/public/wujiandao/tickets.mjs';
import type { LotteryResult } from '@/types';

export default function LotteryPage() {
  const [results, setResults] = useState<LotteryResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    const refresh = async () => {
      try {
        const response = await fetch('/api/lottery/history', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('加载失败');
        const { history } = await response.json() as { history?: LotteryResult[] };
        if (controller.signal.aborted) return;
        setResults(history ?? []);
        setError(false);
      } catch { if (!controller.signal.aborted) setError(true); }
      finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = window.setTimeout(refresh, 5000);
        }
      }
    };
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);

  const awards = new Map<string, LotteryResult[]>();
  for (const result of results) {
    const group = awards.get(result.title);
    if (group) group.push(result);
    else awards.set(result.title, [result]);
  }
  const trimmedSearch = search.trim();
  const searchNumber = /^\d{1,4}$/.test(trimmedSearch) ? Number(trimmedSearch) : null;
  const matchingCount = searchNumber === null ? 0 : results.reduce(
    (count, result) => count + result.numbers.filter(number => number === searchNumber).length,
    0,
  );

  return (
    <main className="festival-backdrop min-h-screen text-[#2c1821]">
      <GuestNavBar />
      <div className="mx-auto max-w-5xl px-4 pb-28 pt-4 sm:px-8 sm:pb-16 sm:pt-24">
        <div className="festival-panel space-y-6 rounded-2xl p-4 sm:p-6">
          <h1 className="border-b border-[#712e3a]/20 pb-4 text-3xl font-bold tracking-tight text-[#2c1821] sm:text-4xl">抽奖结果</h1>
          <div className="rounded-xl border border-[#712e3a]/20 bg-white/35 p-4">
            <label htmlFor="lottery-search" className="block text-sm font-semibold text-[#2c1821]">搜索中奖号码</label>
            <input
              id="lottery-search"
              value={search}
              onChange={event => setSearch(event.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
              inputMode="numeric"
              maxLength={4}
              placeholder="输入四位号码，例如 0719"
              className="mt-2 w-full rounded-lg border border-[#712e3a]/25 bg-white/90 px-4 py-3 font-mono text-lg tracking-wider text-[#2c1821] outline-none transition focus:border-[#772938] focus:ring-2 focus:ring-[#772938]/20"
            />
            {trimmedSearch && searchNumber === null && <p className="mt-2 text-sm text-[#772938]">请输入 1 至 4 位数字。</p>}
            {searchNumber !== null && <p className="mt-2 text-sm text-[#684752]">{matchingCount > 0 ? `找到 ${matchingCount} 个匹配号码。` : '暂未找到这个号码。'}</p>}
          </div>
          {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-red-700">
            连接暂时中断，正在重试。
          </p>}
          {loading && <p role="status" className="text-[#684752]">正在读取中奖号码…</p>}
          {!loading && !error && awards.size === 0 && <p role="status" className="text-[#684752]">请等待开奖。</p>}
          <div className="grid gap-5 sm:grid-cols-2">
            {Array.from(awards, ([title, batches]) => {
              const count = batches.reduce((n, batch) => n + batch.numbers.length, 0);
              const hasLongTicket = batches.some(batch => batch.numbers.some(number => number > MAX_TICKET_NUMBER));
              return <section key={title} className={`overflow-hidden rounded-xl border border-[#712e3a]/20 bg-[#fffaf5]/70 shadow-md ${count > 4 ? 'sm:col-span-2' : ''}`}>
                <h2 className="border-l-[3px] border-[#772938] bg-[#e7d5ca] px-4 py-3 text-xl font-semibold text-[#2c1821] sm:px-6">{title}</h2>
                <ul aria-label={title + '中奖号码'} className={`grid gap-2 p-4 sm:p-5 ${hasLongTicket ? 'grid-cols-[repeat(auto-fill,minmax(7.75rem,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))]'}`}>
                  {batches.flatMap(batch => batch.numbers.map((number, i) => (
                    <li key={`${batch.id}-${i}`} className={`rounded-lg border px-2 py-2.5 text-center font-mono text-xl tabular-nums transition-all sm:py-3 sm:text-2xl ${searchNumber !== null && number === searchNumber
                      ? 'border-[#772938] bg-[#772938] text-white shadow-md ring-2 ring-[#c49365]'
                      : 'border-[#712e3a]/15 bg-white/75 text-[#2c1821]'}`}>
                      {formatNumber(number)}
                    </li>
                  )))}
                </ul>
              </section>;
            })}
          </div>
        </div>
      </div>
    </main>
  );
}
