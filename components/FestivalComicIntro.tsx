'use client';

import { useEffect, useRef, useState } from 'react';
import { festivalComicVisitKey as key } from '@/lib/festivalComicVisit';
import type { Artwork } from '@/lib/festivalComicFilm';
import styles from './FestivalComicIntro.module.css';

let shownInThisWindow = false;

function hasVisited() {
  if (shownInThisWindow) return true;
  try { if (window.localStorage.getItem(key) === '1') return true; } catch {}
  try { return document.cookie.split(';').some(item => item.trim() === key + '=1'); } catch { return false; }
}

function rememberVisit() {
  shownInThisWindow = true;
  try { window.localStorage.setItem(key, '1'); } catch {}
  try { document.cookie = key + '=1; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch {}
}

export default function FestivalComicIntro() {
  const [closed, setClosed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const skipButton = useRef<HTMLButtonElement>(null);
  const finish = useRef<() => void>(() => {});

  useEffect(() => {
    if (closed) return;
    const shell = dialog.current;
    const screen = canvas.current;
    if (!shell || !screen || hasVisited()) return;
    const context = screen.getContext('2d');
    if (!context) return;

    let active = true;
    let frame = 0;
    let drawn = false;
    let playhead = 0;
    let previousTick: number | undefined;
    let stalledAt: number | undefined;
    const ready = new Set<number>();
    const art: Artwork = {};
    const oldOverflow = document.documentElement.style.overflow;
    const previousFocus = document.activeElement;

    function release() {
      if (!active) return;
      active = false;
      cancelAnimationFrame(frame);
      document.documentElement.style.overflow = oldOverflow;
      if (shell!.open) {
        if (typeof shell!.close === 'function') shell!.close();
        else shell!.removeAttribute('open');
      }
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    }
    function dismiss() {
      if (!active) return;
      rememberVisit();
      release();
      setClosed(true);
    }
    finish.current = dismiss;
    if (typeof shell.showModal === 'function') shell.showModal();
    else shell.setAttribute('open', '');
    document.documentElement.style.overflow = 'hidden';
    skipButton.current?.focus({ preventScroll: true });

    function resize() {
      const width = Math.max(1, Math.min(1080, Math.round(screen!.clientWidth * (window.devicePixelRatio || 1))));
      const height = Math.round(width * 16 / 9);
      if (screen!.width !== width || screen!.height !== height) {
        screen!.width = width;
        screen!.height = height;
      }
    }
    resize();
    window.addEventListener('resize', resize);
    // A webview may freeze for minutes in the background. Resume from the last visible frame.
    function resetClock() { previousTick = undefined; stalledAt = undefined; }
    document.addEventListener('visibilitychange', resetClock);
    window.addEventListener('pagehide', dismiss);
    const bootTimeout = window.setTimeout(dismiss, 12000);
    import('@/lib/festivalComicFilm').then(async film => {
      if (!active) return;
      await film.loadArt(film.assetGroups[0], art);
      if (!active) return;
      window.clearTimeout(bootTimeout);
      ready.add(0);
      function tick(now: number) {
        if (!active) return;
        if (!document.hidden) {
          const delta = previousTick === undefined ? 0 : Math.min((now - previousTick) / 1000, .15);
          previousTick = now;
          const next = Math.min(film.filmDuration, playhead + delta);
          if (ready.has(film.pageAt(next))) {
            stalledAt = undefined;
            playhead = next;
            film.paintFilm(context!, art, playhead);
            if (!drawn) {
              drawn = true;
              screen!.style.opacity = '1';
              rememberVisit();
            }
            if (playhead > film.filmDuration - .48) {
              shell!.style.opacity = String(Math.max(0, (film.filmDuration - playhead) / .48));
            }
            if (playhead >= film.filmDuration) { dismiss(); return; }
          } else {
            stalledAt ??= now;
            if (now - stalledAt > 12000) { dismiss(); return; }
          }
        }
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
      // Fetch in story order. The first shot can already play over a slow connection.
      for (let i = 1; i < film.assetGroups.length && active; i++) {
        await film.loadArt(film.assetGroups[i], art);
        ready.add(i);
      }
    }).catch(() => { if (active) dismiss(); });

    return () => {
      window.clearTimeout(bootTimeout);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pagehide', dismiss);
      document.removeEventListener('visibilitychange', resetClock);
      release();
    };
  }, [closed]);

  if (closed) return null;
  return (
    <dialog ref={dialog} className={styles.shell} aria-label="学生节开场漫画"
      onCancel={event => { event.preventDefault(); finish.current(); }}>
      <div className={styles.sheet}>
        <canvas ref={canvas} className={styles.canvas} width="720" height="1280" role="img"
          aria-label="七页原创漫画。两位同学在天台碰面，一支礼花筒让他们想起一起看过的演唱会。最后，两人决定一起去学生节。" />
      </div>
      <button ref={skipButton} type="button" className={styles.skip} onClick={() => finish.current()}>
        跳过<span aria-hidden="true">›</span>
      </button>
    </dialog>
  );
}
