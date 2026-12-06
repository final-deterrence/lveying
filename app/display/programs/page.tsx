'use client';

import { useEffect, useRef } from 'react';
import type { Program } from '@/types';
import { useProjectionFeed } from '../useProjectionFeed';
import styles from '../projection.module.css';

export default function ProgramProjectionPage() {
  const { items: programs, status, currentProgramId } = useProjectionFeed<Program>('/api/programs', 'programs', 2000);
  const listRef = useRef<HTMLOListElement>(null);
  const currentRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const current = currentRef.current;
    if (!list || !current) return;
    const top = current.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollTop += top - list.clientHeight / 3;
  }, [currentProgramId]);

  const mainNumbers = new Map(
    programs.filter(program => !program.parentId).map((program, index) => [program.id, index + 1]),
  );
  const emptyMessage = status === 'loading' ? '正在读取节目单…'
    : status === 'error' ? '节目单连接中断，正在重试' : '敬请期待';

  return (
    <main className={styles.viewport}>
      <section className={`${styles.screen} ${styles.programs}`} aria-label="节目单">
        <div className={styles.content}>
          {programs.length > 0 ? (
            <ol className={styles.list} ref={listRef}>
              {programs.map(program => {
                const current = program.id === currentProgramId;
                const number = program.parentId
                  ? `${mainNumbers.get(program.parentId)}.${program.subOrder ?? 1}`
                  : String(mainNumbers.get(program.id));
                return (
                  <li key={program.id} ref={current ? currentRef : undefined} aria-current={current || undefined}
                    className={`${styles.program} ${program.parentId ? styles.subprogram : ''} ${program.completed ? styles.completed : ''}`}>
                    <span className={styles.number}>{number}</span>
                    <span className={styles.programBody}>
                      <span className={styles.programTitle}>{program.title}</span>
                      {current && <span className={styles.currentLabel}>进行中</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : <p className={styles.status} role="status">{emptyMessage}</p>}
          {programs.length > 0 && status === 'error' && <p className={styles.status} role="status">节目单连接中断，正在重试</p>}
        </div>
      </section>
    </main>
  );
}
