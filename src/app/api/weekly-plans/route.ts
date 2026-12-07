import { handle, parseBody } from '@/lib/http';
import { weeklyPlanCreateSchema } from '@/lib/schemas';
import { createWeeklyPlan, listWeeklyPlans } from '@/server/weeklyPlans';

// req를 받기만 하면 GET은 요청 시점에 실행된다. 받지 않으면 빌드 때 DB가 켜져 있을 경우
// 목록이 정적으로 프리렌더될 수 있다 (cacheComponents). 목록은 항상 최신 DB 값이어야 한다.
export async function GET(req: Request) {
  void req.signal;
  return handle(req, () => listWeeklyPlans());
}

export async function POST(req: Request) {
  return handle(req, async () => createWeeklyPlan(await parseBody(req, weeklyPlanCreateSchema)), 201);
}
