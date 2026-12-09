'use client';

import { useState, type FormEvent } from 'react';
import { api, errorMessage, patchConfirmingUnlink, useApiData, useToday } from '@/lib/client';
import { useConfirm, ErrorBanner } from './ConfirmDialog';
import type { YearGoalDto } from '@/lib/types';

export default function GoalsView() {
  const today = useToday();
  const { data: goals, error: loadError, reload } = useApiData<YearGoalDto[]>('/api/year-goals');
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dialog, confirm] = useConfirm();

  const currentYear = today ? Number(today.slice(0, 4)) : null;

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError(null);
      reload();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  }

  /** 연도를 바꿔 연결이 깨지는 주간 계획이 있으면(409) 확인 후 연결을 끊고 저장한다. */
  async function save(id: string, body: { title: string; year: number }) {
    return run(async () => {
      await patchConfirmingUnlink(
        `/api/year-goals/${id}`,
        body,
        confirm,
        (n) => `${n}개의 주간 계획 연결이 해제됩니다.\n연도가 맞지 않는 주간 계획은 이 목표와의 연결이 끊어집니다.`,
      );
      setEditingId(null);
    });
  }

  async function remove(goal: YearGoalDto) {
    const ok = await confirm(
      `"${goal.title}" 목표를 삭제할까요?\n연결된 주간 계획은 남고 연결만 해제됩니다.`,
      '삭제',
    );
    if (ok) await run(() => api(`/api/year-goals/${goal.id}`, { method: 'DELETE' }));
  }

  return (
    <section aria-labelledby="goals-heading" data-testid="goals-page">
      <h1 id="goals-heading" className="mb-4 text-[28px] leading-tight font-bold tracking-tight">
        1년 목표
      </h1>
      <ErrorBanner message={error ?? loadError} onClose={() => setError(null)} />

      {currentYear !== null && (
        <GoalForm
          key={currentYear}
          initial={{ title: '', year: currentYear }}
          submitLabel="목표 추가"
          onSubmit={(body) => run(() => api('/api/year-goals', { method: 'POST', body }))}
        />
      )}

      {goals === null ? (
        <p className="text-sm text-muted">불러오는 중…</p>
      ) : goals.length === 0 ? (
        <p className="card text-sm text-muted">아직 1년 목표가 없습니다. 위에서 첫 목표를 추가해 보세요.</p>
      ) : (
        <ul className="space-y-2" aria-label="1년 목표 목록">
          {goals.map((g) => (
            <li key={g.id} className="card transition-shadow hover:shadow-float" data-testid="goal-item">
              {editingId === g.id ? (
                <GoalForm
                  initial={{ title: g.title, year: g.year }}
                  submitLabel="저장"
                  onSubmit={(body) => save(g.id, body)}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="pill mr-2 bg-surface-strong text-ink">{g.year}</span>
                    <span className="text-base font-semibold">{g.title}</span>
                  </div>
                  <div className="flex gap-1">
                    <button type="button" className="btn-secondary" onClick={() => setEditingId(g.id)}>
                      수정
                    </button>
                    <button type="button" className="btn-danger" onClick={() => remove(g)}>
                      삭제
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </section>
  );
}

function GoalForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: { title: string; year: number };
  submitLabel: string;
  onSubmit: (body: { title: string; year: number }) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial.title);
  const [year, setYear] = useState(String(initial.year));
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await onSubmit({ title, year: Number(year) });
    setBusy(false);
    if (ok && !onCancel) setTitle('');
  }

  return (
    <form onSubmit={submit} className={onCancel ? 'flex flex-wrap gap-2' : 'card mb-4 flex flex-wrap items-end gap-2'}>
      <label className="flex flex-1 flex-col gap-1 text-sm">
        목표
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="예: 건강한 몸 만들기" />
      </label>
      <label className="flex w-28 flex-col gap-1 text-sm">
        연도
        <input className="input" type="number" min={1900} max={9999} value={year} onChange={(e) => setYear(e.target.value)} required />
      </label>
      <div className="flex items-end gap-2">
        <button type="submit" className="btn-primary" disabled={busy}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn-secondary" onClick={onCancel}>
            취소
          </button>
        )}
      </div>
    </form>
  );
}
