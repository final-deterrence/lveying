'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import type { Danmaku } from '@/types';
import { useProjectionFeed } from './useProjectionFeed';
import styles from './projection.module.css';

export default function DanmakuProjectionPage() {
  const { items: danmakus, status } = useProjectionFeed<Danmaku & { repeatCount?: number }>('/api/danmaku/censored', 'danmakus', 2000);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [danmakus, status]);

  const emptyMessage = status === 'loading' ? '正在连接弹幕…'
    : status === 'error' ? '弹幕连接中断，正在重试' : <>请扫描上方二维码，<br/>参与弹幕互动</>;

  return (
    <main className={styles.viewport}>
      <section className={`${styles.screen} ${styles.danmaku}`} aria-label="实时弹幕">
        <div className={styles.content}>
          <header className={styles.qrHeader}>
            <div className={styles.qrCopy}>
              <strong>扫码发送弹幕</strong>
              <span>加入现场互动</span>
            </div>
            <div className={styles.qrFrame}>
              <Image src="/festival_eesast_qrcode.svg" alt="学生节网站二维码" width={148} height={148} priority />
            </div>
          </header>
          {danmakus.length > 0 ? (
            <ol className={`${styles.list} ${styles.bottom}`} ref={listRef}>
              {danmakus.slice(-20).map(danmaku => (
                <li key={danmaku.id} className={styles.message}>
                  <span className={styles.messageText}>{danmaku.content}</span>
                  {(danmaku.repeatCount ?? 1) > 1 && <span className={styles.repeatCount}>×{danmaku.repeatCount}</span>}
                </li>
              ))}
            </ol>
          ) : <p className={styles.status} role="status">{emptyMessage}</p>}
          {danmakus.length > 0 && status === 'error' && <p className={styles.status} role="status">弹幕连接中断，正在重试</p>}
        </div>
      </section>
    </main>
  );
}
