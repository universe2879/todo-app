import { Types } from 'mongoose';
import { WeeklyPlan } from '../models/WeeklyPlan';
import { YearGoal } from '../models/YearGoal';
import { Task } from '../models/Task';
import { badRequest, HttpError, notFound, parseId } from '../lib/http';
import { shortLabel, weekOf } from '../lib/date';
import { canLinkPlanToGoal } from '../lib/linkRules';
import { calcProgress } from '../lib/progress';
import type { WeeklyPlanCreate, WeeklyPlanUpdate } from '../lib/schemas';
import type { WeeklyPlanDto, YearGoalDto } from '../lib/types';
import { requireYearGoal } from './yearGoals';

type PlanDoc = InstanceType<typeof WeeklyPlan>;

/** 진행률은 저장하지 않고 조회할 때 aggregate 한 번으로 계산한다 (PLAN 설계 원칙 1). */
async function progressByPlan(planIds: Types.ObjectId[]) {
  const rows: { _id: Types.ObjectId; total: number; done: number }[] = await Task.aggregate([
    { $match: { weeklyPlanId: { $in: planIds } } },
    {
      $group: {
        _id: '$weeklyPlanId',
        total: { $sum: 1 },
        done: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
}

async function toDtos(docs: PlanDoc[]): Promise<WeeklyPlanDto[]> {
  const goalIds = [...new Set(docs.map((d) => d.yearGoalId).filter(Boolean).map(String))];
  const [stats, goals] = await Promise.all([
    progressByPlan(docs.map((d) => d._id)),
    YearGoal.find({ _id: { $in: goalIds } }),
  ]);
  const goalMap = new Map(goals.map((g) => [String(g._id), g.toJSON() as unknown as YearGoalDto]));
  return docs.map((d) => {
    const s = stats.get(String(d._id));
    const doneCount = s?.done ?? 0;
    const totalCount = s?.total ?? 0;
    const yearGoalId = d.yearGoalId ? String(d.yearGoalId) : null;
    return {
      id: String(d._id),
      title: d.title,
      weekStart: d.weekStart,
      weekEnd: d.weekEnd,
      yearGoalId,
      yearGoal: yearGoalId ? (goalMap.get(yearGoalId) ?? null) : null,
      progress: calcProgress(doneCount, totalCount),
      doneCount,
      totalCount,
    };
  });
}

export async function listWeeklyPlans(): Promise<WeeklyPlanDto[]> {
  const docs = await WeeklyPlan.find().sort({ weekStart: -1, _id: 1 });
  return toDtos(docs);
}

export async function getWeeklyPlan(id: string): Promise<WeeklyPlanDto> {
  const doc = await WeeklyPlan.findById(parseId(id));
  if (!doc) throw notFound('주간 계획');
  return (await toDtos([doc]))[0];
}

async function checkGoalLink(yearGoalId: string, weekStart: string) {
  const goal = await requireYearGoal(yearGoalId);
  if (!canLinkPlanToGoal({ weekStart }, goal)) {
    throw badRequest(`주의 연도(${weekStart.slice(0, 4)})와 1년 목표의 연도(${goal.year})가 다릅니다`);
  }
  return goal._id;
}

export async function createWeeklyPlan(input: WeeklyPlanCreate): Promise<WeeklyPlanDto> {
  const { weekStart, weekEnd } = weekOf(input.date);
  const yearGoalId = input.yearGoalId ? await checkGoalLink(input.yearGoalId, weekStart) : null;
  const isFirstOfWeek = !(await WeeklyPlan.exists({ weekStart }));
  const doc = await WeeklyPlan.create({ title: input.title, weekStart, weekEnd, yearGoalId });
  // 그 주의 첫 계획이면, 그 주 날짜인데 아직 어느 계획에도 없는 할 일을 이 계획에 넣는다
  if (isFirstOfWeek) {
    await Task.updateMany(
      { weeklyPlanId: null, date: { $gte: weekStart, $lte: weekEnd } },
      { $set: { weeklyPlanId: doc._id } },
    );
  }
  return (await toDtos([doc]))[0];
}

/**
 * 주를 바꾸면 연결된 할 일 중 새 주 밖에 있는 것이 생길 수 있다 (PLAN 가정 2).
 * unlinkMismatched가 아니면 409와 개수를 돌려주고, 맞으면 그 할 일들의 연결을 먼저 끊은 뒤 저장한다.
 */
export async function updateWeeklyPlan(
  id: string,
  input: WeeklyPlanUpdate,
  unlinkMismatched: boolean,
): Promise<WeeklyPlanDto> {
  const doc = await WeeklyPlan.findById(parseId(id));
  if (!doc) throw notFound('주간 계획');

  const week = input.date ? weekOf(input.date) : { weekStart: doc.weekStart, weekEnd: doc.weekEnd };
  const goalId =
    input.yearGoalId !== undefined ? input.yearGoalId : doc.yearGoalId ? String(doc.yearGoalId) : null;
  const goalChanged =
    input.yearGoalId !== undefined || week.weekStart.slice(0, 4) !== doc.weekStart.slice(0, 4);
  const yearGoalId = goalId && goalChanged ? await checkGoalLink(goalId, week.weekStart) : goalId;

  if (week.weekStart !== doc.weekStart) {
    const mismatch = {
      weeklyPlanId: doc._id,
      $or: [{ date: { $lt: week.weekStart } }, { date: { $gt: week.weekEnd } }],
    };
    const count = await Task.countDocuments(mismatch);
    if (count > 0) {
      if (!unlinkMismatched) {
        throw new HttpError(409, `${count}개의 할 일 연결이 해제됩니다`, { mismatchedCount: count });
      }
      // 새 주에 맞지 않는 할 일은 원래 날짜가 속한 주의 계획으로 옮긴다 (없으면 만든다)
      doc.weekStart = week.weekStart;
      doc.weekEnd = week.weekEnd;
      await doc.save();
      await relinkToTheirWeek(mismatch, doc._id);
    }
  }

  if (input.title !== undefined) doc.title = input.title;
  doc.weekStart = week.weekStart;
  doc.weekEnd = week.weekEnd;
  doc.set('yearGoalId', yearGoalId);
  await doc.save();
  return (await toDtos([doc]))[0];
}

/**
 * 계획을 지운다. 할 일은 남기고, 같은 주의 다른 계획으로 옮긴다.
 * 그 주에 다른 계획이 없으면 그 주의 기본 계획을 새로 만들어 옮긴다 (할 일은 항상 주간 계획에 속한다).
 */
export async function deleteWeeklyPlan(id: string): Promise<void> {
  const _id = parseId(id);
  if (!(await WeeklyPlan.exists({ _id }))) throw notFound('주간 계획');
  await WeeklyPlan.deleteOne({ _id });
  await relinkToTheirWeek({ weeklyPlanId: _id }, _id);
}

/**
 * 날짜가 속한 주의 주간 계획(먼저 만든 것) id. 그 주에 계획이 없으면 기본 계획을 만든다.
 * 할 일은 항상 주간 계획에 속한다.
 */
export async function ensurePlanOfWeek(date: string): Promise<Types.ObjectId> {
  const { weekStart, weekEnd } = weekOf(date);
  const existing = await WeeklyPlan.findOne({ weekStart }, { _id: 1 }).sort({ _id: 1 });
  if (existing) return existing._id as Types.ObjectId;
  const created = await WeeklyPlan.create({
    title: `${shortLabel(weekStart)}~${shortLabel(weekEnd)} 주간 계획`,
    weekStart,
    weekEnd,
    yearGoalId: null,
  });
  return created._id as Types.ObjectId;
}

/** 날짜가 속한 주에서 이름이 같은 주간 계획 id. 없으면 그 이름으로 새로 만든다. */
export async function planOfWeekByTitle(date: string, title: string): Promise<Types.ObjectId> {
  const { weekStart, weekEnd } = weekOf(date);
  const name = title.trim();
  const found = await WeeklyPlan.findOne({ weekStart, title: name }, { _id: 1 }).sort({ _id: 1 });
  if (found) return found._id as Types.ObjectId;
  const created = await WeeklyPlan.create({ title: name, weekStart, weekEnd, yearGoalId: null });
  return created._id as Types.ObjectId;
}

/** 할 일들을 각자 날짜가 속한 주의 계획으로 옮긴다 (excludePlanId는 후보에서 뺀다). */
async function relinkToTheirWeek(taskFilter: Record<string, unknown>, excludePlanId?: Types.ObjectId) {
  const tasks = await Task.find(taskFilter, { date: 1 });
  for (const t of tasks) {
    const { weekStart } = weekOf(t.date);
    const other = await WeeklyPlan.findOne({ weekStart, _id: { $ne: excludePlanId } }, { _id: 1 }).sort({ _id: 1 });
    t.set('weeklyPlanId', other ? other._id : await ensurePlanOfWeek(t.date));
    await t.save();
  }
}

export async function requireWeeklyPlan(id: string) {
  const doc = await WeeklyPlan.findById(parseId(id));
  if (!doc) throw badRequest('연결하려는 주간 계획이 존재하지 않습니다');
  return doc;
}
