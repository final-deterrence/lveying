'use client';

import { useEffect } from 'react';
import LotteryStage from '@/components/lottery/LotteryStage';
import { useStageScreen } from '@/lib/useLotteryStageSync';

export default function LotteryScreenPage() {
  const view = useStageScreen();

  useEffect(() => {
    const returnToDirector = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.isComposing) return;
      event.preventDefault();

      if (window.opener && !window.opener.closed) {
        const director = window.opener;
        window.close();
        director.focus();
        return;
      }

      window.location.replace('/admin/lottery/display');
    };

    window.addEventListener('keydown', returnToDirector);
    return () => window.removeEventListener('keydown', returnToDirector);
  }, []);

  return <LotteryStage view={view} />;
}
