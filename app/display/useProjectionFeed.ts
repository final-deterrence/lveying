'use client';

import { useEffect, useState } from 'react';

export function useProjectionFeed<T>(url: string, field: string, interval: number) {
  const [items, setItems] = useState<T[]>([]);
  const [currentProgramId, setCurrentProgramId] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let disposed = false;
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let previous: string | undefined;

    async function poll() {
      request = new AbortController();
      const controller = request;
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(url, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('投影数据加载失败');
        const data = await response.json();
        const next = data?.[field];
        if (!Array.isArray(next)) throw new Error('投影数据格式错误');
        if (disposed) return;
        const snapshot = JSON.stringify(next);
        if (snapshot !== previous) {
          previous = snapshot;
          setItems(next);
        }
        setCurrentProgramId(typeof data.currentProgramId === 'string' ? data.currentProgramId : null);
        setStatus('ready');
      } catch {
        if (!disposed) setStatus('error');
      } finally {
        clearTimeout(timeout);
        if (!disposed) timer = setTimeout(poll, interval);
      }
    }

    void poll();
    return () => { disposed = true; request?.abort(); clearTimeout(timer); };
  }, [url, field, interval]);

  return { items, status, currentProgramId };
}
