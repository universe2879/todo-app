import { z } from 'zod';
import { isValidDate } from './date';

// 상태 값은 이 상수 하나에서만 정의한다 (PLAN 설계 원칙 3).
export const TASK_STATUSES = ['todo', 'doing', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const statusSchema = z.enum(TASK_STATUSES);

export const TASK_PRIORITIES = ['high', 'medium', 'low'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const prioritySchema = z.enum(TASK_PRIORITIES);

const title = z.string().trim().min(1, '제목을 입력하세요').max(200);
const date = z.string().refine(isValidDate, '날짜는 실제 존재하는 YYYY-MM-DD여야 합니다');
const objectId = z.string().regex(/^[a-f\d]{24}$/i, '잘못된 id 형식입니다');
const year = z.number().int().min(1900).max(9999);

const description = z.string().trim().max(2000);
// 주간 계획을 이름으로 지정한다. 그 주에 같은 이름의 계획이 없으면 새로 만든다.
const weeklyPlanTitle = z.string().trim().min(1, '주간 목표를 입력하세요').max(200);

export const taskCreateSchema = z.object({
  title,
  description: description.optional(),
  priority: prioritySchema.optional(),
  date: date.optional(),
  status: statusSchema.optional(),
  weeklyPlanId: objectId.nullable().optional(),
  weeklyPlanTitle: weeklyPlanTitle.optional(),
});

export const taskUpdateSchema = z.object({
  title: title.optional(),
  description: description.optional(),
  priority: prioritySchema.optional(),
  date: date.optional(),
  status: statusSchema.optional(),
  weeklyPlanId: objectId.nullable().optional(),
  weeklyPlanTitle: weeklyPlanTitle.optional(),
});

// 주는 서버가 date 하나로 계산한다. weekStart/weekEnd를 보내도 무시된다 (PLAN 설계 원칙 6).
export const weeklyPlanCreateSchema = z.object({
  title,
  date,
  yearGoalId: objectId.nullable().optional(),
});

export const weeklyPlanUpdateSchema = z.object({
  title: title.optional(),
  date: date.optional(),
  yearGoalId: objectId.nullable().optional(),
});

export const yearGoalCreateSchema = z.object({ title, year });
export const yearGoalUpdateSchema = z.object({ title: title.optional(), year: year.optional() });

export type TaskCreate = z.infer<typeof taskCreateSchema>;
export type TaskUpdate = z.infer<typeof taskUpdateSchema>;
export type WeeklyPlanCreate = z.infer<typeof weeklyPlanCreateSchema>;
export type WeeklyPlanUpdate = z.infer<typeof weeklyPlanUpdateSchema>;
export type YearGoalCreate = z.infer<typeof yearGoalCreateSchema>;
export type YearGoalUpdate = z.infer<typeof yearGoalUpdateSchema>;
