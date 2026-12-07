'use client';

import { useCallback, useState } from 'react';
import { api, errorMessage, useApiData, useToday } from '@/lib/client';
import type { TaskDto, WeeklyPlanDto } from '@/lib/types';
import { useConfirm, ErrorBanner } from './ConfirmDialog';
import TaskDialog, { type TaskBody } from './TaskDialog';
import { PRIORITY_LABEL, PRIORITY_STYLE, STATUS_STYLE, titleClass } from './status';

export default function DailyView() {
  const today = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;

  const { data: tasks, error: loadError, reload } = useApiData<TaskDto[]>(date ? `/api/tasks?date=${date}` : null);
  const { data: plans, reload: reloadPlans } = useApiData<WeeklyPlanDto[]>('/api/weekly-plans');
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const closeCreate = useCallback(() => setCreating(false), []);
  const closeEdit = useCallback(() => setEditingId(null), []);
  const [dialog, confirm] = useConfirm();

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError(null);
      reload();
      reloadPlans();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  }

  async function remove(task: TaskDto) {
    const ok = await confirm(`"${task.title}" 할 일을 삭제할까요?`, '삭제');
    if (ok) await run(() => api(`/api/tasks/${task.id}`, { method: 'DELETE' }));
  }

  if (!date) return <p className="text-sm text-slate-500">불러오는 중…</p>;
  const editing = tasks?.find((t) => t.id === editingId);

  return (
    <section aria-labelledby="daily-heading" data-testid="daily-page">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 id="daily-heading" className="text-2xl font-bold">
          할 일
        </h1>
        <label className="flex items-center gap-2 text-sm">
          <span className="sr-only">조회 날짜</span>
          <input
            className="input"
            type="date"
            aria-label="조회 날짜"
            value={date}
            onChange={(e) => e.target.value && setPicked(e.target.value)}
          />
        </label>
        {date !== today && (
          <button type="button" className="btn-secondary" onClick={() => setPicked(null)}>
            오늘로
          </button>
        )}
        <button type="button" className="btn-primary ml-auto" onClick={() => setCreating(true)}>
          + 할 일 추가
        </button>
      </div>
      <ErrorBanner message={error ?? loadError} onClose={() => setError(null)} />

      {tasks === null ? (
        <p className="text-sm text-slate-500">불러오는 중…</p>
      ) : tasks.length === 0 ? (
        <p className="card text-sm text-slate-500">이 날짜에는 할 일이 없습니다.</p>
      ) : (
        <ul className="space-y-2" aria-label="할 일 목록">
          {tasks.map((t) => (
            <li key={t.id} className="card" data-testid="task-item">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[t.status]}`}>{t.status}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-semibold ${PRIORITY_STYLE[t.priority]}`}
                      data-testid="task-priority"
                    >
                      {PRIORITY_LABEL[t.priority]}
                    </span>
                    <span className={`font-medium ${titleClass(t.status)}`} data-testid="task-title">
                      {t.title}
                    </span>
                    {t.weeklyPlanTitle && <span className="text-sm text-slate-500">· {t.weeklyPlanTitle}</span>}
                  </div>
                  {t.description && (
                    <p className="text-sm whitespace-pre-line text-slate-600" data-testid="task-description">
                      {t.description}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  <button type="button" className="btn-secondary" onClick={() => setEditingId(t.id)}>
                    수정
                  </button>
                  <button type="button" className="btn-danger" onClick={() => remove(t)}>
                    삭제
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <TaskDialog
          mode="create"
          defaultDate={date}
          plans={plans ?? []}
          onClose={closeCreate}
          onSubmit={(body: TaskBody) => run(() => api('/api/tasks', { method: 'POST', body }))}
        />
      )}
      {editing && (
        <TaskDialog
          mode="edit"
          task={editing}
          defaultDate={editing.date}
          plans={plans ?? []}
          onClose={closeEdit}
          onSubmit={(body: TaskBody) => run(() => api(`/api/tasks/${editing.id}`, { method: 'PATCH', body }))}
        />
      )}
      {dialog}
    </section>
  );
}
