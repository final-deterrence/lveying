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

  return <main className="festival-backdrop min-h-screen text-gray-800">
    <GuestNavBar />
    <div className="mx-auto max-w-5xl px-4 pb-28 pt-4 sm:px-8 sm:pb-16 sm:pt-24">
      <div className="rounded-2xl border border-white/50 bg-white/80 p-4 shadow-2xl sm:p-6">
      <h1 className="mb-5 border-b border-black/15 pb-4 text-3xl font-bold tracking-tight sm:text-4xl">抽奖结果</h1>
      <div className="mb-6 rounded-xl border border-black/10 bg-white/65 p-4 shadow-sm">
        <label htmlFor="lottery-search" className="block text-sm font-semibold text-gray-700">搜索中奖号码</label>
        <input
          id="lottery-search"
          value={search}
          onChange={event => setSearch(event.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
          inputMode="numeric"
          maxLength={4}
          placeholder="输入四位号码，例如 0719"
          className="mt-2 w-full rounded-lg border border-black/15 bg-white/90 px-4 py-3 font-mono text-lg tracking-wider text-gray-800 outline-none transition focus:border-[#8b4654] focus:ring-2 focus:ring-[#8b4654]/25"
        />
        {trimmedSearch && searchNumber === null && <p className="mt-2 text-sm text-[#8b4654]">请输入 1 至 4 位数字。</p>}
        {searchNumber !== null && <p className="mt-2 text-sm text-gray-600">{matchingCount > 0 ? `找到 ${matchingCount} 个匹配号码。` : '暂未找到这个号码。'}</p>}
      </div>
      {error && <p role="alert" className="mb-5 rounded border border-red-300 bg-red-50 px-4 py-3 text-red-700">
        连接暂时中断，正在重试。
      </p>}
      {loading && <p role="status" className="text-gray-600">正在读取中奖号码…</p>}
      {!loading && !error && awards.size === 0 && <p role="status" className="text-gray-600">请等待开奖。</p>}
      <div className="grid gap-5 sm:grid-cols-2">
        {Array.from(awards, ([title, batches]) => {
          const count = batches.reduce((n, batch) => n + batch.numbers.length, 0);
          const hasLongTicket = batches.some(batch => batch.numbers.some(number => number > MAX_TICKET_NUMBER));
          return <section key={title} className={`overflow-hidden rounded-xl border border-black/10 bg-white/65 shadow-lg ${count > 4 ? 'sm:col-span-2' : ''}`}>
            <h2 className="border-l-[3px] border-[#8b4654] bg-[#eadbd3] px-4 py-3 text-xl font-semibold text-[#3b252b] sm:px-6">{title}</h2>
            <ul aria-label={title + '中奖号码'} className={`grid gap-2 p-4 sm:p-5 ${hasLongTicket ? 'grid-cols-[repeat(auto-fill,minmax(7.75rem,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))]'}`}>
              {batches.flatMap(batch => batch.numbers.map((number, i) => (
                <li key={`${batch.id}-${i}`} className={`rounded-lg border px-2 py-2.5 text-center font-mono text-xl tabular-nums transition-all sm:py-3 sm:text-2xl ${searchNumber !== null && number === searchNumber
                  ? 'border-[#d39a45] bg-[#9a5b45] text-white shadow-[0_0_18px_rgba(211,154,69,.75)] ring-2 ring-[#edc477]'
                  : 'border-black/10 bg-white/85 text-[#2d2024]'}`}>
                  {formatNumber(number)}
                </li>
              )))}
            </ul>
          </section>;
        })}
      </div>
      </div>
    </div>
  </main>;
}
