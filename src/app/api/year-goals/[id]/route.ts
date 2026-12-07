import { handle, parseBody } from '@/lib/http';
import { yearGoalUpdateSchema } from '@/lib/schemas';
import { deleteYearGoal, getYearGoal, updateYearGoal } from '@/server/yearGoals';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  return handle(req, async () => getYearGoal((await params).id));
}

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(req, async () => {
    const unlink = new URL(req.url).searchParams.get('unlinkMismatched') === 'true';
    return updateYearGoal((await params).id, await parseBody(req, yearGoalUpdateSchema), unlink);
  });
}

export async function DELETE(req: Request, { params }: Ctx) {
  return handle(req, async () => deleteYearGoal((await params).id), 204);
}
