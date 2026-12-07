'use client';

import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { shortLabel, weekOf } from '@/lib/date';
import { canLinkTaskToPlan } from '@/lib/linkRules';
import { TASK_PRIORITIES, TASK_STATUSES, type TaskPriority, type TaskStatus } from '@/lib/schemas';
import type { TaskDto, WeeklyPlanDto } from '@/lib/types';
import Modal from './Modal';
import { PRIORITY_LABEL } from './status';

export type TaskBody = {
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  date: string;
  weeklyPlanTitle: string;
};

function defaultPlanTitle(date: string, plans: WeeklyPlanDto[]): string {
  const inWeek = plans.find((p) => canLinkTaskToPlan(date, p));
  if (inWeek) return inWeek.title;
  const w = weekOf(date);
  return `${shortLabel(w.weekStart)}~${shortLabel(w.weekEnd)} 주간 계획`;
}

/**
 * 할 일 추가·수정 창 (모달).
 * 제목, 설명, 우선순위, 상태, 마감일(= 할 일 날짜), 주간 목표를 받는다.
 * 주간 목표는 이름으로 입력한다: 마감일이 속한 주에 같은 이름의 계획이 있으면 거기에, 없으면 새로 만들어 연결한다.
 */
export default function TaskDialog({
  mode,
  task,
  defaultDate,
  defaultPlan,
  header,
  plans,
  onSubmit,
  onClose,
}: {
  mode: 'create' | 'edit';
  task?: TaskDto;
  defaultDate: string;
  /** 주간 계획 화면에서 열 때: 이 계획을 주간 목표로 미리 채운다 */
  defaultPlan?: WeeklyPlanDto;
  /** 폼 위에 덧붙일 내용 (예: 주간 계획 카드에서 수정할 할 일 고르기) */
  header?: ReactNode;
  plans: WeeklyPlanDto[];
  onSubmit: (body: TaskBody) => Promise<boolean>;
  onClose: () => void;
}) {
  const listId = useId();
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'medium');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo');
  const [date, setDate] = useState(task?.date ?? defaultDate);
  // 사용자가 직접 입력하기 전까지는 마감일이 속한 주의 계획 이름을 따라간다
  const [planTitle, setPlanTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const currentPlan = task ? plans.find((p) => p.id === task.weeklyPlanId) : defaultPlan;
  const autoTitle =
    date && currentPlan && canLinkTaskToPlan(date, currentPlan)
      ? currentPlan.title
      : date
        ? defaultPlanTitle(date, plans)
        : '';
  const weeklyPlanTitle = planTitle ?? autoTitle;
  const weekPlans = date ? plans.filter((p) => canLinkTaskToPlan(date, p)) : [];
  const isNewPlan = weeklyPlanTitle.trim() !== '' && !weekPlans.some((p) => p.title === weeklyPlanTitle.trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await onSubmit({
      title,
      description,
      priority,
      status,
      date,
      weeklyPlanTitle: weeklyPlanTitle.trim(),
    });
    setBusy(false);
    if (ok) onClose();
  }

  const heading = mode === 'create' ? '할 일 추가' : '할 일 수정';
  return (
    <Modal title={heading} onClose={onClose}>
      {header}
      <form onSubmit={submit} aria-label={heading} className="space-y-3">
        <label className="flex flex-col gap-1 text-sm">
          제목
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={200}
            placeholder="예: 30분 달리기"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          설명
          <textarea
            className="input min-h-20"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
            placeholder="자세한 내용 (선택)"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm">
            우선순위
            <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            상태
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          마감일
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          주간 목표
          <input
            className="input"
            list={listId}
            value={weeklyPlanTitle}
            onChange={(e) => setPlanTitle(e.target.value)}
            required
            maxLength={200}
            placeholder="예: 운동"
          />
          <datalist id={listId}>
            {weekPlans.map((p) => (
              <option key={p.id} value={p.title} />
            ))}
          </datalist>
          <span className="text-xs text-slate-500" data-testid="plan-hint">
            {date &&
              (isNewPlan
                ? `${shortLabel(weekOf(date).weekStart)}~${shortLabel(weekOf(date).weekEnd)} 주에 "${weeklyPlanTitle.trim()}" 주간 목표가 새로 만들어집니다`
                : `${shortLabel(weekOf(date).weekStart)}~${shortLabel(weekOf(date).weekEnd)} 주의 주간 목표에 연결됩니다`)}
          </span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {mode === 'create' ? '추가' : '저장'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
