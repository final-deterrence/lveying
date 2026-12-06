'use client';

import { useState } from 'react';

export default function InlineConfirmButton({
  children,
  confirmLabel = '再次点击确认',
  onConfirm,
  disabled = false,
  className,
  confirmClassName = 'rounded-lg bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50',
  cancelClassName = 'rounded-lg px-3 py-2 text-gray-700 underline disabled:opacity-50',
}: {
  children: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  className: string;
  confirmClassName?: string;
  cancelClassName?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);

  const handleClick = async () => {
    if (working || disabled) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }

    setWorking(true);
    try {
      await onConfirm();
    } finally {
      setWorking(false);
      setConfirming(false);
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <button type="button" onClick={handleClick} disabled={disabled || working}
        className={confirming ? confirmClassName : className}>
        {working ? '处理中…' : confirming ? confirmLabel : children}
      </button>
      {confirming && !working && (
        <button type="button" onClick={() => setConfirming(false)} disabled={disabled}
          className={cancelClassName}>
          取消
        </button>
      )}
    </span>
  );
}
