'use client';

import { addDays, shortLabel } from '@/lib/date';
import { calcProgress } from '@/lib/progress';
import type { TaskDto } from '@/lib/types';
import ProgressBar from './ProgressBar';
import { STATUS_STYLE, titleClass } from './status';

const DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];

/**
 * 한 주(월~일)의 일일 할 일을 요일별로 보여준다.
 * 주간 계획 연결 여부와 상관없이 날짜가 그 주에 속하면 여기에 나온다.
 */
export default function WeekOverview({
  weekStart,
  isThisWeek,
  tasks,
  onMove,
}: {
  weekStart: string;
  isThisWeek: boolean;
  tasks: TaskDto[] | null;
  onMove: (weekStart: string | null) => void;
}) {
  const weekEnd = addDays(weekStart, 6);
  const done = tasks?.filter((t) => t.status === 'done').length ?? 0;
  const total = tasks?.length ?? 0;

  return (
    <div className="card mb-4 space-y-3" data-testid="week-overview">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">
          {isThisWeek ? '이번 주' : '주'} 할 일
        </h2>
        <button type="button" className="btn-secondary" aria-label="이전 주" onClick={() => onMove(addDays(weekStart, -7))}>
          ‹
        </button>
        <span className="text-sm font-medium" data-testid="overview-range">
          {shortLabel(weekStart)}(월) ~ {shortLabel(weekEnd)}(일)
        </span>
        <button type="button" className="btn-secondary" aria-label="다음 주" onClick={() => onMove(addDays(weekStart, 7))}>
          ›
        </button>
        {!isThisWeek && (
          <button type="button" className="btn-secondary" onClick={() => onMove(null)}>
            이번 주로
          </button>
        )}
      </div>

      <ProgressBar value={calcProgress(done, total)} label="이번 주 전체 진행률" />
      <div className="text-sm text-slate-500" data-testid="overview-counts">
        {total === 0 ? '이 주에는 할 일이 없습니다' : `완료 ${done} / 전체 ${total}`}
      </div>

      {tasks && total > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {DAY_NAMES.map((name, i) => {
            const day = addDays(weekStart, i);
            const dayTasks = tasks.filter((t) => t.date === day);
            if (dayTasks.length === 0) return null;
            return (
              <li key={day} className="rounded border border-slate-200 p-2" data-testid="overview-day">
                <div className="mb-1 text-xs font-semibold text-slate-500">
                  {shortLabel(day)}({name})
                </div>
                <ul className="space-y-1">
                  {dayTasks.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-1 text-sm" data-testid="overview-task">
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[t.status]}`}>{t.status}</span>
                      <span className={titleClass(t.status)}>{t.title}</span>
                      {t.weeklyPlanTitle && <span className="text-xs text-slate-500">· {t.weeklyPlanTitle}</span>}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
