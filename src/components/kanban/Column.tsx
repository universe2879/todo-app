'use client';

import { useDroppable } from '@dnd-kit/core';
import type { TaskStatus } from '@/lib/schemas';
import type { TaskDto } from '@/lib/types';
import TaskCard from './TaskCard';

export default function Column({
  status,
  tasks,
  today,
  pending,
}: {
  status: TaskStatus;
  tasks: TaskDto[];
  today: string | null;
  pending: ReadonlySet<string>;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div
      ref={setNodeRef}
      role="region"
      aria-label={`${status} 컬럼`}
      data-testid={`column-${status}`}
      className={`flex min-h-64 flex-col gap-2 rounded-md border-2 p-3 transition-colors ${
        isOver ? 'border-ink bg-canvas' : 'border-transparent bg-surface-soft'
      }`}
    >
      <h2 className="mb-1 flex items-center justify-between px-1 text-sm font-semibold uppercase tracking-wide text-ink">
        {status}
        <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs text-muted ring-1 ring-inset ring-hairline" data-testid="column-count">
          {tasks.length}
        </span>
      </h2>
      {tasks.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-soft">카드 없음</p>
      ) : (
        tasks.map((t) => <TaskCard key={t.id} task={t} today={today} pending={pending.has(t.id)} />)
      )}
    </div>
  );
}
