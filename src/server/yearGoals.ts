import { YearGoal } from '../models/YearGoal';
import { WeeklyPlan } from '../models/WeeklyPlan';
import { badRequest, HttpError, notFound, parseId } from '../lib/http';
import type { YearGoalCreate, YearGoalUpdate } from '../lib/schemas';
import type { YearGoalDto } from '../lib/types';

function toDto(doc: InstanceType<typeof YearGoal>): YearGoalDto {
  return doc.toJSON() as unknown as YearGoalDto;
}

export async function listYearGoals(): Promise<YearGoalDto[]> {
  const docs = await YearGoal.find().sort({ year: -1, _id: 1 });
  return docs.map(toDto);
}

export async function getYearGoal(id: string): Promise<YearGoalDto> {
  const doc = await YearGoal.findById(parseId(id));
  if (!doc) throw notFound('1년 목표');
  return toDto(doc);
}

export async function createYearGoal(input: YearGoalCreate): Promise<YearGoalDto> {
  return toDto(await YearGoal.create(input));
}

/**
 * 연도를 바꾸면 연결된 주간 계획 중 연도가 맞지 않는 것이 생길 수 있다 (PLAN 가정 2).
 * unlinkMismatched가 아니면 409와 개수를 돌려주고, 맞으면 그 계획들의 연결을 먼저 끊은 뒤 저장한다.
 */
export async function updateYearGoal(
  id: string,
  input: YearGoalUpdate,
  unlinkMismatched: boolean,
): Promise<YearGoalDto> {
  const doc = await YearGoal.findById(parseId(id));
  if (!doc) throw notFound('1년 목표');

  if (input.year !== undefined && input.year !== doc.year) {
    const prefix = String(input.year).padStart(4, '0') + '-';
    const mismatch = { yearGoalId: doc._id, weekStart: { $not: { $regex: `^${prefix}` } } };
    const count = await WeeklyPlan.countDocuments(mismatch);
    if (count > 0) {
      if (!unlinkMismatched) {
        throw new HttpError(409, `${count}개의 주간 계획 연결이 해제됩니다`, { mismatchedCount: count });
      }
      await WeeklyPlan.updateMany(mismatch, { $set: { yearGoalId: null } });
    }
  }

  if (input.title !== undefined) doc.title = input.title;
  if (input.year !== undefined) doc.year = input.year;
  await doc.save();
  return toDto(doc);
}

/** 하위 주간 계획의 연결을 먼저 끊고 목표를 지운다 (PLAN 설계 원칙 4). */
export async function deleteYearGoal(id: string): Promise<void> {
  const _id = parseId(id);
  if (!(await YearGoal.exists({ _id }))) throw notFound('1년 목표');
  await WeeklyPlan.updateMany({ yearGoalId: _id }, { $set: { yearGoalId: null } });
  await YearGoal.deleteOne({ _id });
}

export async function requireYearGoal(id: string) {
  const doc = await YearGoal.findById(parseId(id));
  if (!doc) throw badRequest('연결하려는 1년 목표가 존재하지 않습니다');
  return doc;
}
