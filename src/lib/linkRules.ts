import { isInRange, yearOf } from './date';

// 날짜 정합성 규칙 (PRD §4.5, PLAN 설계 원칙 7). 화면과 API가 같은 함수를 쓴다.

export function canLinkTaskToPlan(
  taskDate: string,
  plan: { weekStart: string; weekEnd: string },
): boolean {
  return isInRange(taskDate, plan.weekStart, plan.weekEnd);
}

export function canLinkPlanToGoal(plan: { weekStart: string }, goal: { year: number }): boolean {
  return yearOf(plan.weekStart) === goal.year;
}
