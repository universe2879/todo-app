// 마이그레이션: 로그인 도입 전 데이터(user_id 없음)를 한 GitHub 사용자의 것으로 지정한다.
//   npm run db:migrate -- --owner <GitHub username>
// 그 사용자는 먼저 한 번 로그인해 있어야 한다. 이미 주인이 있는 문서는 바꾸지 않으므로 다시 실행해도 안전하다.
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { connectDb } from '../src/lib/db';
import { assignOwnerToLegacyData } from '../src/server/assignOwner';

async function main() {
  if (!process.env.MONGODB_URI && existsSync('.env.local')) process.loadEnvFile('.env.local');
  const { values } = parseArgs({ options: { owner: { type: 'string' } } });
  if (!values.owner) {
    console.error('사용법: npm run db:migrate -- --owner <GitHub username>');
    process.exit(1);
  }

  await connectDb();
  try {
    const r = await assignOwnerToLegacyData(values.owner);
    console.log(
      `'${values.owner}'(${r.userId})에게 지정: 할 일 ${r.tasks}개, 주간 계획 ${r.weeklyPlans}개, 1년 목표 ${r.yearGoals}개`,
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
