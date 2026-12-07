/** 주간 진행률(%) = done ÷ 전체 × 100, 정수 반올림. 전체 0개면 0 (PRD §4.6) */
export function calcProgress(done: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((done / total) * 100);
}
