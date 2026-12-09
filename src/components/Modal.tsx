'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

/**
 * 작은 창(모달). 열리면 첫 입력 칸에 포커스, Esc나 바깥 클릭으로 닫힌다.
 * 할 일 추가·수정, 주간 계획 추가·수정이 같은 모양을 쓴다.
 */
export default function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    boxRef.current?.querySelector<HTMLElement>('input, textarea, select')?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className="card w-full max-w-lg p-6 shadow-float">
        <h2 id={titleId} className="mb-5 text-xl font-semibold tracking-tight">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}
