// 날짜는 항상 'YYYY-MM-DD' 문자열로 다룬다 (PLAN 설계 원칙 2).
// 입력 문자열을 new Date(string)으로 파싱하지 않는다: UTC로 해석되어 하루가 밀릴 수 있다.
// 요일 계산은 Date.UTC 산술만 사용하므로 실행 환경의 시간대와 무관하다.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function parts(date: string): [number, number, number] {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid date string: ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function toUtcMs(date: string): number {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** 'YYYY-MM-DD' 형식이면서 실제로 존재하는 날짜인지 (예: 2026-02-30은 false) */
export function isValidDate(date: string): boolean {
  const m = DATE_RE.exec(date);
  if (!m) return false;
  return fromUtcMs(toUtcMs(date)) === date;
}

/** 현재 실행 환경(브라우저라면 사용자 기기)의 로컬 날짜 */
export function todayLocal(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(date: string, days: number): string {
  return fromUtcMs(toUtcMs(date) + days * DAY_MS);
}

/** 날짜가 속한 주(월요일 시작 ~ 일요일 종료, PRD §4.4) */
export function weekOf(date: string): { weekStart: string; weekEnd: string } {
  const dow = new Date(toUtcMs(date)).getUTCDay(); // 0=일 ... 6=토
  const sinceMonday = (dow + 6) % 7;
  const weekStart = addDays(date, -sinceMonday);
  return { weekStart, weekEnd: addDays(weekStart, 6) };
}

/** start <= date <= end (문자열 비교는 YYYY-MM-DD에서 날짜 순서와 같다) */
export function isInRange(date: string, start: string, end: string): boolean {
  return start <= date && date <= end;
}

export function yearOf(date: string): number {
  return parts(date)[0];
}

/** 'M/D' 표시용 */
export function shortLabel(date: string): string {
  const [, m, d] = parts(date);
  return `${m}/${d}`;
}

/** 한국어 요일 한 글자 ('월', '화', ...) */
export function weekdayKo(date: string): string {
  return '일월화수목금토'[new Date(toUtcMs(date)).getUTCDay()];
}

/** 'YYYY년 M월 D일 (요일)' 표시용 */
export function longLabel(date: string): string {
  const [y, m, d] = parts(date);
  return `${y}년 ${m}월 ${d}일 (${weekdayKo(date)})`;
}
