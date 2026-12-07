'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { api, errorMessage, patchConfirmingUnlink, useApiData, useToday } from '@/lib/client';
import { isInRange, shortLabel, weekOf, yearOf } from '@/lib/date';
import type { TaskDto, WeeklyPlanDto, YearGoalDto } from '@/lib/types';
import { useConfirm, ErrorBanner } from './ConfirmDialog';
import ProgressBar from './ProgressBar';
import Modal from './Modal';
import TaskDialog, { type TaskBody } from './TaskDialog';
import { PRIORITY_LABEL, PRIORITY_STYLE, STATUS_STYLE, titleClass } from './status';
import WeekOverview from './WeekOverview';

type PlanBody = { title: string; date: string; yearGoalId: string | null };

export function weekLabel(weekStart: string, weekEnd: string) {
  return `${shortLabel(weekStart)}(월) ~ ${shortLabel(weekEnd)}(일)`;
}

export default function WeeklyView() {
  const today = useToday();
  const { data: plans, error: loadError, reload } = useApiData<WeeklyPlanDto[]>('/api/weekly-plans');
  const { data: goals } = useApiData<YearGoalDto[]>('/api/year-goals');
  // 화면 전체가 위쪽에서 고른 한 주(월~일)를 기준으로 한다: 그 주의 할 일과 그 주의 주간 계획만 보인다
  const [pickedWeek, setPickedWeek] = useState<string | null>(null);
  const thisWeek = today ? weekOf(today).weekStart : null;
  const overviewWeek = pickedWeek ?? thisWeek;
  const { data: weekTasks, reload: reloadWeekTasks } = useApiData<TaskDto[]>(
    overviewWeek ? `/api/tasks?from=${overviewWeek}&to=${weekOf(overviewWeek).weekEnd}` : null,
  );
  const weekPlans = plans && overviewWeek ? plans.filter((p) => p.weekStart === overviewWeek) : null;
  // 새 계획의 기본 날짜: 고른 주가 이번 주면 오늘, 아니면 그 주 월요일
  const newPlanDate = overviewWeek && today && overviewWeek === thisWeek ? today : overviewWeek;
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creatingPlan, setCreatingPlan] = useState(false);
  // 주간 계획 카드에서 여는 할 일 창: planId만 있으면 추가, taskId도 있으면 수정.
  // choose면 카드의 "수정"으로 연 것: 창 위에서 그 계획의 할 일 중 수정할 것을 고를 수 있다.
  const [taskDialog, setTaskDialog] = useState<{ planId: string; taskId?: string; choose?: boolean } | null>(
    null,
  );
  const closePlanCreate = useCallback(() => setCreatingPlan(false), []);
  const closePlanEdit = useCallback(() => setEditingId(null), []);
  const closeTaskDialog = useCallback(() => setTaskDialog(null), []);
  const [dialog, confirm] = useConfirm();

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError(null);
      reload();
      reloadWeekTasks();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  }

  /** 주를 바꿔 기간 밖이 되는 할 일이 있으면(409) 확인 후 연결을 끊고 저장한다. */
  async function save(id: string, body: PlanBody) {
    return run(async () => {
      await patchConfirmingUnlink(
        `/api/weekly-plans/${id}`,
        body,
        confirm,
        (n) => `${n}개의 할 일이 새 주에 속하지 않습니다.\n그 할 일들은 원래 날짜가 속한 주의 주간 계획으로 옮겨집니다.`,
      );
      setEditingId(null);
      // 계획을 다른 주로 옮겼으면 그 주를 보여준다 (옮긴 계획이 사라진 것처럼 보이지 않게)
      setPickedWeek(weekOf(body.date).weekStart);
    });
  }

  async function remove(plan: WeeklyPlanDto) {
    const ok = await confirm(
      `"${plan.title}" 주간 계획을 삭제할까요?\n연결된 할 일은 남고, 같은 주의 다른 주간 계획으로 옮겨집니다.`,
      '삭제',
    );
    if (ok) await run(() => api(`/api/weekly-plans/${plan.id}`, { method: 'DELETE' }));
  }

  async function removeTask(task: TaskDto) {
    const ok = await confirm(`"${task.title}" 할 일을 삭제할까요?`, '삭제');
    if (ok) await run(() => api(`/api/tasks/${task.id}`, { method: 'DELETE' }));
  }

  const editingPlan = weekPlans?.find((p) => p.id === editingId);
  const editingTask = weekTasks?.find((t) => t.id === taskDialog?.taskId);
  const taskPlan = weekPlans?.find((p) => p.id === taskDialog?.planId);
  const planTasksOf = (planId: string) => (weekTasks ?? []).filter((t) => t.weeklyPlanId === planId);

  /** 계획 카드의 "수정": 그 계획의 할 일을 할 일 창으로 수정한다. 할 일이 없으면 추가 창을 연다. */
  function editPlanTasks(plan: WeeklyPlanDto) {
    const first = planTasksOf(plan.id)[0];
    setTaskDialog(first ? { planId: plan.id, taskId: first.id, choose: true } : { planId: plan.id });
  }

  return (
    <section aria-labelledby="weekly-heading" data-testid="weekly-page">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 id="weekly-heading" className="text-2xl font-bold">
          주간 계획
        </h1>
        <button type="button" className="btn-primary ml-auto" onClick={() => setCreatingPlan(true)}>
          + 주간 계획 추가
        </button>
      </div>
      <ErrorBanner message={error ?? loadError} onClose={() => setError(null)} />

      {overviewWeek && (
        <WeekOverview
          weekStart={overviewWeek}
          isThisWeek={overviewWeek === thisWeek}
          tasks={weekTasks}
          onMove={setPickedWeek}
        />
      )}

      {weekPlans === null ? (
        <p className="text-sm text-slate-500">불러오는 중…</p>
      ) : weekPlans.length === 0 ? (
        <p className="card text-sm text-slate-500">
          이 주에는 아직 주간 계획이 없습니다. &quot;+ 주간 계획 추가&quot;로 계획을 만들어 보세요.
        </p>
      ) : (
        <ul className="space-y-2" aria-label="주간 계획 목록">
          {weekPlans.map((p) => (
            <li key={p.id} className="card space-y-2" data-testid="plan-item">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-semibold">{p.title}</div>
                  <div className="text-sm text-slate-500">
                    {weekLabel(p.weekStart, p.weekEnd)}
                    <span className="mx-2">·</span>
                    {p.yearGoal ? (
                      <span data-testid="plan-goal">
                        목표: {p.yearGoal.year} {p.yearGoal.title}
                      </span>
                    ) : (
                      <span className="text-slate-400">연결된 1년 목표 없음</span>
                    )}
                  </div>
                </div>
                <div className="flex gap-1">
                  <button type="button" className="btn-secondary" onClick={() => editPlanTasks(p)}>
                    수정
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    title="계획 이름·주·1년 목표 바꾸기"
                    onClick={() => setEditingId(p.id)}
                  >
                    계획 설정
                  </button>
                  <button type="button" className="btn-danger" onClick={() => remove(p)}>
                    삭제
                  </button>
                </div>
              </div>
              <ProgressBar value={p.progress} label={`${p.title} 진행률`} />
              <div className="text-sm text-slate-500" data-testid="plan-counts">
                {p.totalCount === 0 ? '연결된 할 일이 없습니다' : `완료 ${p.doneCount} / 전체 ${p.totalCount}`}
              </div>
              <PlanTasks
                plan={p}
                tasks={weekTasks ?? []}
                onAdd={() => setTaskDialog({ planId: p.id })}
                onEdit={(t) => setTaskDialog({ planId: p.id, taskId: t.id })}
                onDelete={removeTask}
              />
            </li>
          ))}
        </ul>
      )}

      {creatingPlan && newPlanDate && (
        <PlanDialog
          mode="create"
          initial={{ title: '', date: newPlanDate, yearGoalId: null }}
          goals={goals ?? []}
          onClose={closePlanCreate}
          onSubmit={(body) =>
            run(async () => {
              await api('/api/weekly-plans', { method: 'POST', body });
              setPickedWeek(weekOf(body.date).weekStart);
            })
          }
        />
      )}
      {editingPlan && (
        <PlanDialog
          mode="edit"
          initial={{ title: editingPlan.title, date: editingPlan.weekStart, yearGoalId: editingPlan.yearGoalId }}
          goals={goals ?? []}
          onClose={closePlanEdit}
          onSubmit={(body) => save(editingPlan.id, body)}
        />
      )}
      {taskDialog && taskPlan && (
        <TaskDialog
          key={editingTask?.id ?? 'new'}
          header={
            taskDialog.choose &&
            editingTask &&
            planTasksOf(taskPlan.id).length > 1 && (
              <label className="mb-3 flex flex-col gap-1 border-b border-slate-100 pb-3 text-sm">
                수정할 할 일
                <select
                  className="input"
                  value={editingTask.id}
                  onChange={(e) => setTaskDialog({ ...taskDialog, taskId: e.target.value })}
                >
                  {planTasksOf(taskPlan.id).map((t) => (
                    <option key={t.id} value={t.id}>
                      {shortLabel(t.date)} {t.title}
                    </option>
                  ))}
                </select>
              </label>
            )
          }
          mode={editingTask ? 'edit' : 'create'}
          task={editingTask}
          defaultDate={today && isInRange(today, taskPlan.weekStart, taskPlan.weekEnd) ? today : taskPlan.weekStart}
          defaultPlan={taskPlan}
          plans={plans ?? []}
          onClose={closeTaskDialog}
          onSubmit={(body: TaskBody) =>
            run(() =>
              editingTask
                ? api(`/api/tasks/${editingTask.id}`, { method: 'PATCH', body })
                : api('/api/tasks', { method: 'POST', body }),
            )
          }
        />
      )}
      {dialog}
    </section>
  );
}

/** 주간 계획 추가·수정 창: 계획 이름, 주(날짜 하나 → 월~일), 1년 목표 */
function PlanDialog({
  mode,
  initial,
  goals,
  onSubmit,
  onClose,
}: {
  mode: 'create' | 'edit';
  initial: PlanBody;
  goals: YearGoalDto[];
  onSubmit: (body: PlanBody) => Promise<boolean>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initial.title);
  const [date, setDate] = useState(initial.date);
  const [yearGoalId, setYearGoalId] = useState(initial.yearGoalId ?? '');
  const [busy, setBusy] = useState(false);

  const week = date ? weekOf(date) : null;
  // 주간 계획은 week_start 연도와 같은 1년 목표에만 연결할 수 있다 (PRD §4.5)
  const goalOptions = week ? goals.filter((g) => g.year === yearOf(week.weekStart)) : [];
  const selectedGoal = goalOptions.some((g) => g.id === yearGoalId) ? yearGoalId : '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await onSubmit({ title, date, yearGoalId: selectedGoal || null });
    setBusy(false);
    if (ok) onClose();
  }

  const heading = mode === 'create' ? '주간 계획 추가' : '주간 계획 수정';
  return (
    <Modal title={heading} onClose={onClose}>
      <form onSubmit={submit} aria-label={heading} className="space-y-3">
        <label className="flex flex-col gap-1 text-sm">
          계획 이름
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={200}
            placeholder="예: 운동"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm">
            주 선택 (날짜 하나)
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <div className="flex flex-col gap-1 text-sm">
            <span>기간</span>
            <span className="py-1.5 text-slate-600" data-testid="week-range">
              {week ? weekLabel(week.weekStart, week.weekEnd) : '-'}
            </span>
          </div>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          1년 목표
          <select className="input" value={selectedGoal} onChange={(e) => setYearGoalId(e.target.value)}>
            <option value="">연결 안 함</option>
            {goalOptions.map((g) => (
              <option key={g.id} value={g.id}>
                {g.year} {g.title}
              </option>
            ))}
          </select>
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

/** 주간 계획에 속한 할 일 목록. 각 할 일을 바로 수정·삭제하고, 이 계획으로 새 할 일을 추가한다. */
function PlanTasks({
  plan,
  tasks,
  onAdd,
  onEdit,
  onDelete,
}: {
  plan: WeeklyPlanDto;
  tasks: TaskDto[];
  onAdd: () => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
}) {
  const linked = tasks.filter((t) => t.weeklyPlanId === plan.id);

  return (
    <div className="space-y-2 border-t border-slate-100 pt-2" data-testid="plan-tasks">
      {linked.length > 0 && (
        <ul className="divide-y divide-slate-100" aria-label={`${plan.title} 할 일`}>
          {linked.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2 py-1.5 text-sm" data-testid="plan-task">
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[t.status]}`}>{t.status}</span>
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${PRIORITY_STYLE[t.priority]}`}>
                  {PRIORITY_LABEL[t.priority]}
                </span>
                <span className="text-slate-500">{shortLabel(t.date)}</span>
                <span className={titleClass(t.status)}>{t.title}</span>
              </span>
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  className="btn-secondary px-2 py-1 text-xs"
                  aria-label={`${t.title} 할 일 수정`}
                  onClick={() => onEdit(t)}
                >
                  수정
                </button>
                <button
                  type="button"
                  className="btn-danger px-2 py-1 text-xs"
                  aria-label={`${t.title} 할 일 삭제`}
                  onClick={() => onDelete(t)}
                >
                  삭제
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn-secondary" onClick={onAdd}>
        + 할 일 추가
      </button>
    </div>
  );
}
