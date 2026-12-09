'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';

type Pending = { message: string; confirmLabel: string; resolve: (ok: boolean) => void };

/**
 * 확인 대화상자. const [dialog, confirm] = useConfirm();
 * await confirm('삭제할까요?')가 true/false로 끝난다. dialog는 JSX 어딘가에 렌더링한다.
 */
export function useConfirm(): [ReactNode, (message: string, confirmLabel?: string) => Promise<boolean>] {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirm = useCallback(
    (message: string, confirmLabel = '확인') =>
      new Promise<boolean>((resolve) => setPending({ message, confirmLabel, resolve })),
    [],
  );

  const close = useCallback(
    (ok: boolean) => {
      pending?.resolve(ok);
      setPending(null);
    },
    [pending],
  );

  const dialog = pending ? (
    <ConfirmDialog message={pending.message} confirmLabel={pending.confirmLabel} onClose={close} />
  ) : null;
  return [dialog, confirm];
}

function ConfirmDialog({
  message,
  confirmLabel,
  onClose,
}: {
  message: string;
  confirmLabel: string;
  onClose: (ok: boolean) => void;
}) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} className="card w-full max-w-sm p-6 shadow-float">
        <p id={titleId} className="mb-6 whitespace-pre-line text-base text-ink">
          {message}
        </p>
        <div className="flex justify-end gap-2">
          <button ref={cancelRef} type="button" className="btn-secondary" onClick={() => onClose(false)}>
            취소
          </button>
          <button type="button" className="btn-primary" onClick={() => onClose(true)}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ErrorBanner({ message, onClose }: { message: string | null; onClose?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-4 flex items-start justify-between gap-3 rounded-sm border border-hairline bg-surface-soft px-4 py-3 text-sm text-error">
      <span>{message}</span>
      {onClose && (
        <button type="button" className="text-error hover:text-error-hover" onClick={onClose} aria-label="닫기">
          ×
        </button>
      )}
    </div>
  );
}
