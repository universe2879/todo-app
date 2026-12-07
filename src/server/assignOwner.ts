import { Task } from '../models/Task';
import { User } from '../models/User';
import { WeeklyPlan } from '../models/WeeklyPlan';
import { YearGoal } from '../models/YearGoal';
import { runAsSystem } from '../lib/requestUser';

export class OwnerNotFoundError extends Error {}

export type AssignOwnerResult = { userId: string; tasks: number; weeklyPlans: number; yearGoals: number };

/**
 * 마이그레이션: 로그인 도입 전에 만든(user_id가 없는) 할 일·주간 계획·1년 목표를
 * GitHub 사용자 username의 데이터로 지정한다. 이미 주인이 있는 문서는 건드리지 않으므로 여러 번 실행해도 안전하다.
 * user_id 인덱스도 만든다. 모든 사용자의 데이터를 다루므로 시스템 컨텍스트에서 실행한다.
 */
export function assignOwnerToLegacyData(username: string): Promise<AssignOwnerResult> {
  return runAsSystem(() => assign(username));
}

async function assign(username: string): Promise<AssignOwnerResult> {
  const owner = await User.findOne({ username });
  if (!owner) {
    throw new OwnerNotFoundError(
      `GitHub 사용자 '${username}'를 찾을 수 없습니다. 먼저 그 계정으로 한 번 로그인하세요.`,
    );
  }
  const orphan = { user_id: null }; // null이거나 필드가 없는 문서
  const set = { $set: { user_id: owner._id } };
  const [tasks, weeklyPlans, yearGoals] = await Promise.all(
    [Task, WeeklyPlan, YearGoal].map(async (M) => {
      await M.createIndexes();
      // user_id는 플러그인(ownedByUser)이 추가한 필드라 모델 타입에 없어 컬렉션에 직접 쓴다
      return (await M.collection.updateMany(orphan, set)).modifiedCount;
    }),
  );
  return { userId: String(owner._id), tasks, weeklyPlans, yearGoals };
}
