import { z } from 'zod';
import { handle } from '@/lib/http';
import { isValidDate } from '@/lib/date';
import { boardTasks } from '@/server/tasks';

const querySchema = z.object({
  weekStart: z.string().refine(isValidDate, '날짜 형식이 잘못되었습니다').optional(),
});

export async function GET(req: Request) {
  return handle(req, async () => {
    const { weekStart } = querySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
    return boardTasks(weekStart);
  });
}
