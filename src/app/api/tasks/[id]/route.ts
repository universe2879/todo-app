import { handle, parseBody } from '@/lib/http';
import { taskUpdateSchema } from '@/lib/schemas';
import { deleteTask, getTask, updateTask } from '@/server/tasks';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  return handle(req, async () => getTask((await params).id));
}

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(req, async () => updateTask((await params).id, await parseBody(req, taskUpdateSchema)));
}

export async function DELETE(req: Request, { params }: Ctx) {
  return handle(req, async () => deleteTask((await params).id), 204);
}
