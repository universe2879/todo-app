'use client';

import { useDraggable } from '@dnd-kit/core';
import { shortLabel } from '@/lib/date';
import type { TaskDto } from '@/lib/types';
import { PRIORITY_LABEL, PRIORITY_STYLE, titleClass } from '../status';

export default function TaskCard({ task, today, pending }: { task: TaskDto; today: string | null; pending: boolean }) {
  // 저장 중인 카드는 다시 끌 수 없다
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    disabled: pending,
  });
  // 보고 있는 주와 관계없이 오늘보다 이전 날짜의 미완료 할 일만 "밀림"
  const overdue = today !== null && task.date < today && task.status !== 'done';
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;

  return (
    <article
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      data-testid="task-card"
      data-task-id={task.id}
      aria-label={task.title}
      aria-busy={pending}
      className={`cursor-grab touch-none rounded-md border bg-white p-3 shadow-sm select-none active:cursor-grabbing ${
        isDragging ? 'z-10 opacity-80 shadow-lg ring-2 ring-blue-400' : 'border-slate-200'
      } ${pending ? 'opacity-60' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`font-medium ${titleClass(task.status)}`} data-testid="card-title">
          {task.title}
        </span>
        {overdue && (
          <span className="shrink-0 rounded bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-700" data-testid="overdue-badge">
            밀림
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-500">
        <span className={`rounded px-1.5 text-xs font-semibold ${PRIORITY_STYLE[task.priority]}`}>{PRIORITY_LABEL[task.priority]}</span>
        <span>{shortLabel(task.date)}</span>
        {task.weeklyPlanTitle && <span data-testid="card-plan">· {task.weeklyPlanTitle}</span>}
      </div>
    </article>
  );
}
