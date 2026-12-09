import type { TaskPriority, TaskStatus } from '@/lib/schemas';

export const STATUS_STYLE: Record<TaskStatus, string> = {
  todo: 'bg-surface-strong text-ink',
  doing: 'bg-ink text-white',
  done: 'bg-canvas text-muted ring-1 ring-inset ring-hairline',
};

export const PRIORITY_LABEL: Record<TaskPriority, string> = { high: '높음', medium: '보통', low: '낮음' };

export const PRIORITY_STYLE: Record<TaskPriority, string> = {
  high: 'bg-canvas text-primary-active ring-1 ring-inset ring-primary',
  medium: 'bg-canvas text-ink ring-1 ring-inset ring-border-strong',
  low: 'bg-canvas text-muted ring-1 ring-inset ring-hairline',
};

/** done인 할 일의 제목은 가운데 줄을 그어 "다 했다"를 표시한다 */
export function titleClass(status: TaskStatus): string {
  return status === 'done' ? 'line-through text-muted-soft' : '';
}
