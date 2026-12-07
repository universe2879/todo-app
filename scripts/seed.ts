// 예시 데이터 넣기: npm run db:seed -- --owner <GitHub username>
// MONGODB_URI의 할 일·주간 계획·1년 목표를 비우고 다시 채운다. 로그인 정보(사용자·세션)는 남긴다.
// --owner를 주면 그 사용자(먼저 한 번 로그인해야 함)의 데이터로 넣는다. 없으면 주인 없는 데이터라 화면에 보이지 않는다.
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { connectDb } from '../src/lib/db';
import { addDays, todayLocal, weekOf } from '../src/lib/date';
import { YearGoal } from '../src/models/YearGoal';
import { WeeklyPlan } from '../src/models/WeeklyPlan';
import { Task } from '../src/models/Task';
import { User } from '../src/models/User';
import { assignOwnerToLegacyData } from '../src/server/assignOwner';
import { runAsSystem } from '../src/lib/requestUser';

async function main() {
  if (!process.env.MONGODB_URI && existsSync('.env.local')) process.loadEnvFile('.env.local');

  const { values } = parseArgs({ options: { owner: { type: 'string' } } });
  await connectDb();
  if (values.owner && !(await User.exists({ username: values.owner }))) {
    throw new Error(`GitHub 사용자 '${values.owner}'를 찾을 수 없습니다. 먼저 그 계정으로 한 번 로그인하세요.`);
  }
  await Promise.all([Task.deleteMany({}), WeeklyPlan.deleteMany({}), YearGoal.deleteMany({})]);

  const today = todayLocal();
  const { weekStart, weekEnd } = weekOf(today);
  const year = Number(weekStart.slice(0, 4));

  const health = await YearGoal.create({ title: '건강한 몸 만들기', year });
  const study = await YearGoal.create({ title: '개발 실력 키우기', year });

  const workout = await WeeklyPlan.create({ title: '운동', weekStart, weekEnd, yearGoalId: health._id });
  const side = await WeeklyPlan.create({ title: '사이드 프로젝트', weekStart, weekEnd, yearGoalId: study._id });

  await Task.create([
    { title: '30분 달리기', date: weekStart, status: 'done', weeklyPlanId: workout._id },
    { title: '스트레칭', date: addDays(weekStart, 2), status: 'doing', weeklyPlanId: workout._id },
    { title: '헬스장 등록', date: addDays(weekStart, 4), status: 'todo', weeklyPlanId: workout._id },
    { title: 'API 설계', date: addDays(weekStart, 1), status: 'done', weeklyPlanId: side._id },
    { title: '칸반 화면 만들기', date: addDays(weekStart, 3), status: 'todo', weeklyPlanId: side._id },
    { title: '지난주에 밀린 독서', date: addDays(weekStart, -3), status: 'todo' },
  ]);

  if (values.owner) await assignOwnerToLegacyData(values.owner);
  else console.log('주인 없는 데이터입니다. 로그인한 뒤 npm run db:migrate -- --owner <GitHub username>으로 지정하세요.');

  console.log(`예시 데이터를 넣었습니다: 1년 목표 2개, 주간 계획 2개(${weekStart} ~ ${weekEnd}), 할 일 6개`);
  await mongoose.disconnect();
}

runAsSystem(main).catch((err) => {
  console.error(err);
  process.exit(1);
});
