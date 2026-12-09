'use client';

import { useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { api, errorMessage, useApiData, useToday } from '@/lib/client';
import { addDays, longLabel, shortLabel, weekOf } from '@/lib/date';
import { TASK_STATUSES, type TaskStatus } from '@/lib/schemas';
import Link from 'next/link';
import { calcProgress } from '@/lib/progress';
import type { BoardDto, TaskDto, YearGoalDto } from '@/lib/types';
import { ErrorBanner } from '../ConfirmDialog';
import Column from './Column';

function byDateThenCreated(a: TaskDto, b: TaskDto) {
  return a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

export default function Board() {
  const today = useToday();
  const [pickedWeek, setPickedWeek] = useState<string | null>(null);
  const weekStart = pickedWeek ?? (today ? weekOf(today).weekStart : null);

  const { data, error: loadError, setData } = useApiData<BoardDto>(
    weekStart ? `/api/tasks/board?weekStart=${weekStart}` : null,
  );
  const { data: goals } = useApiData<YearGoalDto[]>('/api/year-goals');
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  function setStatus(id: string, status: TaskStatus, patch?: Partial<TaskDto>) {
    setData((prev) =>
      prev ? { ...prev, tasks: prev.tasks.map((t) => (t.id === id ? { ...t, status, ...patch } : t)) } : prev,
    );
  }

  function setPendingFor(id: string, on: boolean) {
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** 다른 컬럼에 놓으면 화면을 먼저 바꾸고 저장한다. 실패하면 원래 컬럼으로 되돌린다 (PRD §4.3). */
  async function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || !data) return;
    const task = data.tasks.find((t) => t.id === active.id);
    const to = over.id as TaskStatus;
    if (!task || task.status === to || pending.has(task.id)) return; // 같은 컬럼: 변경 없음

    const from = task.status;
    setStatus(task.id, to);
    setPendingFor(task.id, true);
    try {
      const saved = await api<TaskDto>(`/api/tasks/${task.id}`, { method: 'PATCH', body: { status: to } });
      setStatus(task.id, saved.status, { updatedAt: saved.updatedAt });
      setError(null);
    } catch (e) {
      setStatus(task.id, from);
      setError(`"${task.title}" 상태를 저장하지 못해 원래대로 되돌렸습니다. (${errorMessage(e)})`);
    } finally {
      setPendingFor(task.id, false);
    }
  }

  if (!weekStart) return <p className="text-sm text-muted">불러오는 중…</p>;
  const weekEnd = addDays(weekStart, 6);
  const isThisWeek = today !== null && weekOf(today).weekStart === weekStart;
  const tasks = data && data.weekStart === weekStart ? [...data.tasks].sort(byDateThenCreated) : null;

  const done = tasks?.filter((t) => t.status === 'done').length ?? 0;
  const todayTasks = isThisWeek && tasks ? tasks.filter((t) => t.date === today) : null;
  const year = Number(weekStart.slice(0, 4));
  const yearGoals = goals?.filter((g) => g.year === year) ?? null;

  return (
    <section aria-labelledby="board-heading" data-testid="board-page">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 id="board-heading" className="text-[28px] leading-tight font-bold tracking-tight">
          대시보드
        </h1>
        {today && (
          <time dateTime={today} className="text-base font-medium text-muted" data-testid="today-label">
            {longLabel(today)}
          </time>
        )}
      </div>

      <div className="mb-12 grid gap-4 sm:grid-cols-3" data-testid="dashboard-summary">
        <div className="card">
          <div className="text-sm text-muted">{isThisWeek ? '이번 주' : `${shortLabel(weekStart)} 주`} 진행률</div>
          <div className="mt-1 text-[28px] leading-tight font-bold tracking-tight tabular-nums" data-testid="summary-week">
            {calcProgress(done, tasks?.length ?? 0)}%
          </div>
          <div className="text-xs text-muted">
            완료 {done} / 전체 {tasks?.length ?? 0}
          </div>
        </div>
        <Link href="/daily" className="card block transition-shadow hover:shadow-float">
          <div className="text-sm text-muted">오늘 할 일</div>
          <div className="mt-1 text-[28px] leading-tight font-bold tracking-tight tabular-nums" data-testid="summary-today">
            {todayTasks ? `${todayTasks.filter((t) => t.status === 'done').length} / ${todayTasks.length}` : '-'}
          </div>
          <div className="text-xs text-muted">{todayTasks ? '완료 / 전체' : '이번 주를 보면 표시됩니다'}</div>
        </Link>
        <Link href="/goals" className="card block transition-shadow hover:shadow-float">
          <div className="text-sm text-muted">{year} 1년 목표</div>
          <div className="mt-1 text-[28px] leading-tight font-bold tracking-tight tabular-nums" data-testid="summary-goals">
            {yearGoals ? `${yearGoals.length}개` : '-'}
          </div>
          <div className="truncate text-xs text-muted">
            {yearGoals?.length ? yearGoals.map((g) => g.title).join(', ') : '아직 목표가 없습니다'}
          </div>
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold tracking-tight">칸반 보드</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-secondary"
            aria-label="이전 주"
            onClick={() => setPickedWeek(addDays(weekStart, -7))}
          >
            ‹ 이전 주
          </button>
          <span className="min-w-32 text-center font-semibold tabular-nums" data-testid="board-period">
            {shortLabel(weekStart)} ~ {shortLabel(weekEnd)}
          </span>
          <button
            type="button"
            className="btn-secondary"
            aria-label="다음 주"
            onClick={() => setPickedWeek(addDays(weekStart, 7))}
          >
            다음 주 ›
          </button>
          {!isThisWeek && (
            <button type="button" className="btn-secondary" onClick={() => setPickedWeek(null)}>
              이번 주
            </button>
          )}
        </div>
      </div>
      <p className="mb-3 text-sm text-muted">
        이 주(월~일)의 할 일만 보여줍니다. 카드를 다른 컬럼으로 끌어 상태를 바꾸세요.
      </p>
      <ErrorBanner message={error ?? loadError} onClose={() => setError(null)} />

      {tasks === null ? (
        <p className="text-sm text-muted">불러오는 중…</p>
      ) : (
        <DndContext id="kanban-board" sensors={sensors} onDragEnd={onDragEnd}>
          <div className="grid gap-4 md:grid-cols-3">
            {TASK_STATUSES.map((status) => (
              <Column
                key={status}
                status={status}
                tasks={tasks.filter((t) => t.status === status)}
                today={today}
                pending={pending}
              />
            ))}
          </div>
        </DndContext>
      )}
    </section>
  );
}
