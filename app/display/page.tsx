'use client';

import { useEffect, useRef } from 'react';
import type { Danmaku } from '@/types';
import { useProjectionFeed } from './useProjectionFeed';
import styles from './projection.module.css';

export default function DanmakuProjectionPage() {
  const { items: danmakus, status } = useProjectionFeed<Danmaku>('/api/danmaku/censored', 'danmakus', 2000);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [danmakus, status]);

  const emptyMessage = status === 'loading' ? '正在连接弹幕…'
    : status === 'error' ? '弹幕连接中断，正在重试' : '等待弹幕';

  return (
    <main className={styles.viewport}>
      <section className={`${styles.screen} ${styles.danmaku}`} aria-labelledby="projection-danmaku">
        <div className={styles.content}>
          <h1 id="projection-danmaku" className={styles.title}>实时弹幕</h1>
          {danmakus.length > 0 ? (
            <ol className={`${styles.list} ${styles.bottom}`} ref={listRef}>
              {danmakus.slice(-20).map(danmaku => (
                <li key={danmaku.id} className={styles.message}>{danmaku.content}</li>
              ))}
            </ol>
          ) : <p className={styles.status} role="status">{emptyMessage}</p>}
          {danmakus.length > 0 && status === 'error' && <p className={styles.status} role="status">弹幕连接中断，正在重试</p>}
        </div>
      </section>
    </main>
  );
}
