import type { QueryFilter, Types } from 'mongoose';
import { Task, type TaskDoc } from '../models/Task';
import { WeeklyPlan } from '../models/WeeklyPlan';
import { badRequest, notFound, parseId } from '../lib/http';
import { todayLocal, weekOf } from '../lib/date';
import { canLinkTaskToPlan } from '../lib/linkRules';
import type { TaskCreate, TaskStatus, TaskUpdate } from '../lib/schemas';
import type { BoardDto, TaskDto } from '../lib/types';
import { ensurePlanOfWeek, planOfWeekByTitle, requireWeeklyPlan } from './weeklyPlans';

type TaskInstance = InstanceType<typeof Task>;

const SORT = { date: 1, createdAt: 1, _id: 1 } as const;

function toDto(doc: TaskInstance): TaskDto {
  const json = doc.toJSON() as unknown as TaskDto & { createdAt: Date | string; updatedAt: Date | string };
  return {
    ...json,
    createdAt: new Date(json.createdAt).toISOString(),
    updatedAt: new Date(json.updatedAt).toISOString(),
  };
}

/** 카드에 보여줄 주간 계획 제목을 붙인다. */
async function withPlanTitles(docs: TaskInstance[]): Promise<TaskDto[]> {
  const ids = [...new Set(docs.map((d) => d.weeklyPlanId).filter(Boolean).map(String))];
  const plans = await WeeklyPlan.find({ _id: { $in: ids } }, { title: 1 });
  const titles = new Map(plans.map((p) => [String(p._id), p.title]));
  return docs.map((d) => {
    const dto = toDto(d);
    return { ...dto, weeklyPlanTitle: dto.weeklyPlanId ? (titles.get(dto.weeklyPlanId) ?? null) : null };
  });
}

export type TaskQuery = { date?: string; status?: TaskStatus; from?: string; to?: string };

export async function listTasks(q: TaskQuery): Promise<TaskDto[]> {
  const filter: QueryFilter<TaskDoc> = {};
  if (q.date) filter.date = q.date;
  else if (q.from || q.to) {
    filter.date = {};
    if (q.from) filter.date.$gte = q.from;
    if (q.to) filter.date.$lte = q.to;
  }
  if (q.status) filter.status = q.status;
  return withPlanTitles(await Task.find(filter).sort(SORT));
}

/**
 * 칸반 표시 범위: 그 주(월~일) 날짜의 할 일만 (todo/doing/done 모두).
 * 이전 주의 미완료 할 일은 끌어오지 않는다. 정렬은 날짜 오름차순 → 생성 순.
 */
export async function boardTasks(weekStartParam?: string): Promise<BoardDto> {
  const { weekStart, weekEnd } = weekOf(weekStartParam ?? todayLocal());
  const docs = await Task.find({ date: { $gte: weekStart, $lte: weekEnd } }).sort(SORT);
  return { weekStart, weekEnd, tasks: await withPlanTitles(docs) };
}

export async function getTask(id: string): Promise<TaskDto> {
  const doc = await Task.findById(parseId(id));
  if (!doc) throw notFound('할 일');
  return (await withPlanTitles([doc]))[0];
}

async function checkPlanLink(weeklyPlanId: string, date: string) {
  const plan = await requireWeeklyPlan(weeklyPlanId);
  if (!canLinkTaskToPlan(date, plan)) {
    throw badRequest(
      `할 일 날짜(${date})가 주간 계획 기간(${plan.weekStart} ~ ${plan.weekEnd}) 밖이라 연결할 수 없습니다`,
    );
  }
  return plan._id;
}

export async function createTask(input: TaskCreate): Promise<TaskDto> {
  const date = input.date ?? todayLocal();
  // 할 일은 항상 주간 계획에 속한다. 계획을 지정하지 않으면(null 포함) 그 날짜가 속한 주의 계획에 넣는다.
  // 주간 계획 이름(weeklyPlanTitle)으로 지정하면 그 주에서 같은 이름의 계획을 찾고, 없으면 만든다.
  const weeklyPlanId = input.weeklyPlanId
    ? await checkPlanLink(input.weeklyPlanId, date)
    : input.weeklyPlanTitle
      ? await planOfWeekByTitle(date, input.weeklyPlanTitle)
      : await ensurePlanOfWeek(date);
  const doc = await Task.create({
    title: input.title,
    description: input.description ?? '',
    priority: input.priority ?? 'medium',
    date,
    status: input.status ?? 'todo',
    weeklyPlanId,
  });
  return (await withPlanTitles([doc]))[0];
}

/**
 * 할 일은 항상 주간 계획에 속한다.
 * - 계획을 명시했는데 날짜가 그 기간 밖이면 400
 * - 그 외(기존 연결이 새 날짜와 안 맞거나 연결이 없으면)에는 새 날짜가 속한 주의 계획으로 옮긴다
 */
export async function updateTask(id: string, input: TaskUpdate): Promise<TaskDto> {
  const doc = await Task.findById(parseId(id));
  if (!doc) throw notFound('할 일');

  const date = input.date ?? doc.date;
  let weeklyPlanId: Types.ObjectId;
  if (input.weeklyPlanId) {
    weeklyPlanId = await checkPlanLink(input.weeklyPlanId, date);
  } else if (input.weeklyPlanTitle) {
    weeklyPlanId = await planOfWeekByTitle(date, input.weeklyPlanTitle);
  } else {
    const current = doc.weeklyPlanId ? await WeeklyPlan.findById(doc.weeklyPlanId) : null;
    weeklyPlanId = current && canLinkTaskToPlan(date, current) ? current._id : await ensurePlanOfWeek(date);
  }

  if (input.title !== undefined) doc.title = input.title;
  if (input.status !== undefined) doc.status = input.status;
  if (input.description !== undefined) doc.description = input.description;
  if (input.priority !== undefined) doc.priority = input.priority;
  doc.date = date;
  doc.set('weeklyPlanId', weeklyPlanId);
  await doc.save();
  return (await withPlanTitles([doc]))[0];
}

export async function deleteTask(id: string): Promise<void> {
  const res = await Task.deleteOne({ _id: parseId(id) });
  if (res.deletedCount === 0) throw notFound('할 일');
}
