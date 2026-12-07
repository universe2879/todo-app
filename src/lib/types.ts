import type { TaskPriority, TaskStatus } from './schemas';

// API 응답 형태. 화면(클라이언트)과 서버가 함께 쓴다.

export type YearGoalDto = { id: string; title: string; year: number };

export type WeeklyPlanDto = {
  id: string;
  title: string;
  weekStart: string;
  weekEnd: string;
  yearGoalId: string | null;
  yearGoal: YearGoalDto | null;
  progress: number;
  doneCount: number;
  totalCount: number;
};

export type TaskDto = {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  date: string;
  status: TaskStatus;
  weeklyPlanId: string | null;
  weeklyPlanTitle?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BoardDto = { weekStart: string; weekEnd: string; tasks: TaskDto[] };

export type ApiError = { error: string; mismatchedCount?: number };
