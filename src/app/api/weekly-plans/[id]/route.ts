import { handle, parseBody } from '@/lib/http';
import { weeklyPlanUpdateSchema } from '@/lib/schemas';
import { deleteWeeklyPlan, getWeeklyPlan, updateWeeklyPlan } from '@/server/weeklyPlans';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  return handle(req, async () => getWeeklyPlan((await params).id));
}

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(req, async () => {
    const unlink = new URL(req.url).searchParams.get('unlinkMismatched') === 'true';
    return updateWeeklyPlan((await params).id, await parseBody(req, weeklyPlanUpdateSchema), unlink);
  });
}

export async function DELETE(req: Request, { params }: Ctx) {
  return handle(req, async () => deleteWeeklyPlan((await params).id), 204);
}
