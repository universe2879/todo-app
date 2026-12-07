import type { TaskPriority, TaskStatus } from '@/lib/schemas';

export const STATUS_STYLE: Record<TaskStatus, string> = {
  todo: 'bg-slate-100 text-slate-700',
  doing: 'bg-amber-100 text-amber-800',
  done: 'bg-green-100 text-green-800',
};

export const PRIORITY_LABEL: Record<TaskPriority, string> = { high: '높음', medium: '보통', low: '낮음' };

export const PRIORITY_STYLE: Record<TaskPriority, string> = {
  high: 'bg-red-100 text-red-700',
  medium: 'bg-sky-100 text-sky-700',
  low: 'bg-slate-100 text-slate-500',
};

/** done인 할 일의 제목은 가운데 줄을 그어 "다 했다"를 표시한다 */
export function titleClass(status: TaskStatus): string {
  return status === 'done' ? 'line-through text-slate-400' : '';
}
