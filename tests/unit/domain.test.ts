import { describe, expect, it } from 'vitest';
import { calcProgress } from '@/lib/progress';
import { addDays, isInRange, isValidDate, todayLocal, weekOf } from '@/lib/date';
import { canLinkPlanToGoal, canLinkTaskToPlan } from '@/lib/linkRules';
import { taskCreateSchema, TASK_STATUSES } from '@/lib/schemas';
import { Task } from '@/models/Task';

describe('calcProgress', () => {
  it.each([
    [0, 0, 0],
    [0, 3, 0],
    [1, 3, 33],
    [2, 3, 67],
    [3, 3, 100],
  ])('%i / %i → %i%%', (done, total, expected) => {
    expect(calcProgress(done, total)).toBe(expected);
  });
});

describe('zod 스키마', () => {
  const valid = { title: '운동', date: '2026-12-07', status: 'todo' };

  it('정상 할 일은 통과', () => {
    expect(taskCreateSchema.safeParse(valid).success).toBe(true);
  });
  it('알 수 없는 status 거부', () => {
    expect(taskCreateSchema.safeParse({ ...valid, status: 'blocked' }).success).toBe(false);
  });
  it('공백만 있는 제목 거부', () => {
    expect(taskCreateSchema.safeParse({ ...valid, title: '   ' }).success).toBe(false);
  });
  it('존재하지 않는 날짜 2026-02-30 거부', () => {
    expect(taskCreateSchema.safeParse({ ...valid, date: '2026-02-30' }).success).toBe(false);
  });
  it('상태 값은 3개 고정', () => {
    expect(TASK_STATUSES).toEqual(['todo', 'doing', 'done']);
  });
});

describe('Mongoose Task 검증', () => {
  it('알 수 없는 status 거부', async () => {
    const doc = new Task({ title: 'a', date: '2026-12-07', status: 'blocked' });
    await expect(doc.validate()).rejects.toThrow(/status/);
  });
  it('status 기본값은 todo', () => {
    expect(new Task({ title: 'a', date: '2026-12-07' }).status).toBe('todo');
  });
});

describe('date 유틸', () => {
  it('isValidDate', () => {
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2026-2-1')).toBe(false);
  });
  it('addDays는 해를 넘긴다', () => {
    expect(addDays('2026-12-28', 6)).toBe('2027-01-03');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('todayLocal은 로컬 날짜 YYYY-MM-DD', () => {
    expect(todayLocal(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(todayLocal(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31');
    expect(todayLocal()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('weekOf (월~일)', () => {
  it('월요일은 같은 날이 시작일', () => {
    expect(weekOf('2026-12-07')).toEqual({ weekStart: '2026-12-07', weekEnd: '2026-12-13' });
  });
  it('일요일은 6일 전 월요일이 시작일', () => {
    expect(weekOf('2026-12-13')).toEqual({ weekStart: '2026-12-07', weekEnd: '2026-12-13' });
  });
  it('연말: 2026-12-31 → 2026-12-28 ~ 2027-01-03', () => {
    expect(weekOf('2026-12-31')).toEqual({ weekStart: '2026-12-28', weekEnd: '2027-01-03' });
  });
  it('월말 경계: 2026-07-01(수) → 2026-06-29 ~ 2026-07-05', () => {
    expect(weekOf('2026-07-01')).toEqual({ weekStart: '2026-06-29', weekEnd: '2026-07-05' });
  });
  it('윤년: 2028-02-29(화) → 2028-02-28 ~ 2028-03-05', () => {
    expect(weekOf('2028-02-29')).toEqual({ weekStart: '2028-02-28', weekEnd: '2028-03-05' });
  });
  it('실행 환경 시간대와 무관하다 (Date 문자열 파싱 없음)', () => {
    const original = process.env.TZ;
    for (const tz of ['UTC', 'Asia/Seoul', 'America/Los_Angeles']) {
      process.env.TZ = tz;
      expect(weekOf('2026-12-07').weekStart).toBe('2026-12-07');
    }
    process.env.TZ = original;
  });
});

describe('linkRules', () => {
  const plan = { weekStart: '2026-12-07', weekEnd: '2026-12-13' };
  it('주의 첫날·마지막 날은 허용', () => {
    expect(canLinkTaskToPlan('2026-12-07', plan)).toBe(true);
    expect(canLinkTaskToPlan('2026-12-13', plan)).toBe(true);
  });
  it('하루 전·하루 뒤는 거부', () => {
    expect(canLinkTaskToPlan('2026-12-06', plan)).toBe(false);
    expect(canLinkTaskToPlan('2026-12-14', plan)).toBe(false);
  });
  it('주간 계획과 1년 목표의 연도', () => {
    expect(canLinkPlanToGoal(plan, { year: 2026 })).toBe(true);
    expect(canLinkPlanToGoal(plan, { year: 2027 })).toBe(false);
    // 해를 걸친 주는 week_start의 연도를 따른다 (PRD §4.5)
    expect(canLinkPlanToGoal({ weekStart: '2026-12-28' }, { year: 2026 })).toBe(true);
    expect(canLinkPlanToGoal({ weekStart: '2026-12-28' }, { year: 2027 })).toBe(false);
  });
  it('isInRange', () => {
    expect(isInRange('2026-12-10', '2026-12-07', '2026-12-13')).toBe(true);
  });
});

describe('오늘 날짜 표시', () => {
  it('longLabel은 연·월·일과 요일을 보여준다', async () => {
    const { longLabel, weekdayKo } = await import('@/lib/date');
    expect(longLabel('2026-12-07')).toBe('2026년 12월 7일 (월)');
    expect(longLabel('2026-12-13')).toBe('2026년 12월 13일 (일)');
    expect(weekdayKo('2027-01-01')).toBe('금');
  });
});
