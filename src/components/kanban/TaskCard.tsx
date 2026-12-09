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
      className={`cursor-grab touch-none rounded-md border bg-canvas p-4 transition-shadow select-none hover:shadow-float active:cursor-grabbing ${
        isDragging ? 'z-10 border-ink opacity-90 shadow-float' : 'border-hairline'
      } ${pending ? 'opacity-60' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`font-semibold ${titleClass(task.status)}`} data-testid="card-title">
          {task.title}
        </span>
        {overdue && (
          <span className="pill shrink-0 bg-primary text-on-primary" data-testid="overdue-badge">
            밀림
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
        <span className={`pill ${PRIORITY_STYLE[task.priority]}`}>{PRIORITY_LABEL[task.priority]}</span>
        <span>{shortLabel(task.date)}</span>
        {task.weeklyPlanTitle && <span data-testid="card-plan">· {task.weeklyPlanTitle}</span>}
      </div>
    </article>
  );
}
