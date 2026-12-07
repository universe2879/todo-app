import { z } from 'zod';
import { handle, parseBody } from '@/lib/http';
import { isValidDate } from '@/lib/date';
import { statusSchema, taskCreateSchema } from '@/lib/schemas';
import { createTask, listTasks } from '@/server/tasks';

const dateParam = z.string().refine(isValidDate, '날짜 형식이 잘못되었습니다').optional();
const querySchema = z.object({
  date: dateParam,
  from: dateParam,
  to: dateParam,
  status: statusSchema.optional(),
});

export async function GET(req: Request) {
  return handle(req, async () => {
    const params = Object.fromEntries(new URL(req.url).searchParams);
    return listTasks(querySchema.parse(params));
  });
}

export async function POST(req: Request) {
  return handle(req, async () => createTask(await parseBody(req, taskCreateSchema)), 201);
}
