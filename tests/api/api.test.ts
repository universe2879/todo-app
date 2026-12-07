import { describe, expect, it } from 'vitest';
import { call, setupCleanDb, testUser } from '../support/api';
import { runAsSystem as sys, runAsUser } from '@/lib/requestUser';
import { todayLocal, weekOf } from '@/lib/date';
import * as tasks from '@/app/api/tasks/route';
import * as task from '@/app/api/tasks/[id]/route';
import * as board from '@/app/api/tasks/board/route';
import * as plans from '@/app/api/weekly-plans/route';
import * as plan from '@/app/api/weekly-plans/[id]/route';
import * as goals from '@/app/api/year-goals/route';
import * as goal from '@/app/api/year-goals/[id]/route';
import { Task } from '@/models/Task';

setupCleanDb();

const MISSING = '0123456789abcdef01234567';

const createGoal = async (year = 2026, title = '건강') =>
  (await call(goals.POST, 'POST', '/api/year-goals', { title, year })).json;
const createPlan = async (date = '2026-12-09', yearGoalId?: string | null, title = '운동') =>
  (await call(plans.POST, 'POST', '/api/weekly-plans', { title, date, yearGoalId })).json;
const createTask = async (body: Record<string, unknown>) =>
  call(tasks.POST, 'POST', '/api/tasks', { title: '할 일', ...body });
const patchTask = (id: string, body: unknown) => call(task.PATCH, 'PATCH', `/api/tasks/${id}`, body, id);
const deleteTask = (id: string) => call(task.DELETE, 'DELETE', `/api/tasks/${id}`, undefined, id);
const getPlan = async (id: string) =>
  (await call(plan.GET, 'GET', `/api/weekly-plans/${id}`, undefined, id)).json;

describe('할 일 생성 기본값', () => {
  it('status를 생략하면 todo, date를 생략하면 오늘', async () => {
    const res = await createTask({});
    expect(res.status).toBe(201);
    expect(res.json.status).toBe('todo');
    expect(res.json.date).toBe(todayLocal());
    // 할 일은 항상 주간 계획에 속한다: 그 주에 계획이 없으면 기본 계획이 만들어진다
    expect(typeof res.json.weeklyPlanId).toBe('string');
    expect(typeof res.json.id).toBe('string');
    expect(res.json._id).toBeUndefined();
  });
});

describe('검증 오류', () => {
  it('잘못된 본문 → 400', async () => {
    expect((await createTask({ title: '' })).status).toBe(400);
    expect((await createTask({ status: 'blocked' })).status).toBe(400);
    expect((await createTask({ date: '2026-02-30' })).status).toBe(400);
    expect((await call(tasks.POST, 'POST', '/api/tasks', '{not json')).status).toBe(400);
  });
  it('ObjectId 형식이 아니면 400', async () => {
    expect((await call(task.GET, 'GET', '/api/tasks/abc', undefined, 'abc')).status).toBe(400);
    expect((await call(plan.DELETE, 'DELETE', '/api/weekly-plans/abc', undefined, 'abc')).status).toBe(400);
  });
  it('없는 id → 404', async () => {
    expect((await call(task.GET, 'GET', `/api/tasks/${MISSING}`, undefined, MISSING)).status).toBe(404);
    expect((await patchTask(MISSING, { title: 'x' })).status).toBe(404);
    expect((await deleteTask(MISSING)).status).toBe(404);
    expect((await call(goal.GET, 'GET', '/api/year-goals/x', undefined, MISSING)).status).toBe(404);
  });
  it('잘못된 쿼리 파라미터 → 400', async () => {
    expect((await call(tasks.GET, 'GET', '/api/tasks?status=blocked')).status).toBe(400);
    expect((await call(board.GET, 'GET', '/api/tasks/board?weekStart=2026-13-01')).status).toBe(400);
  });
});

describe('존재하지 않는 상위 항목 연결', () => {
  it('없는 weeklyPlanId로 할 일 생성 → 400, 문서 없음', async () => {
    const res = await createTask({ date: '2026-12-09', weeklyPlanId: MISSING });
    expect(res.status).toBe(400);
    expect(await sys(() => Task.countDocuments())).toBe(0);
  });
  it('없는 yearGoalId로 주간 계획 생성 → 400', async () => {
    const res = await call(plans.POST, 'POST', '/api/weekly-plans', {
      title: 'a',
      date: '2026-12-09',
      yearGoalId: MISSING,
    });
    expect(res.status).toBe(400);
  });
});

describe('상위 항목 삭제 시 연결만 해제', () => {
  it('주간 계획 삭제 → 할 일은 남고 같은 주의 다른 계획으로, 없으면 그 주의 기본 계획으로 옮겨진다', async () => {
    const p = await createPlan();
    const other = await createPlan('2026-12-10', null, '공부');
    const t = (await createTask({ date: '2026-12-09', weeklyPlanId: p.id })).json;
    expect((await call(plan.DELETE, 'DELETE', '', undefined, p.id)).status).toBe(204);
    const after = await call(task.GET, 'GET', '', undefined, t.id);
    expect(after.status).toBe(200);
    expect(after.json.weeklyPlanId).toBe(other.id);

    expect((await call(plan.DELETE, 'DELETE', '', undefined, other.id)).status).toBe(204);
    const last = (await call(task.GET, 'GET', '', undefined, t.id)).json;
    expect(last.weeklyPlanTitle).toBe('12/7~12/13 주간 계획');
  });
  it('1년 목표 삭제 → 주간 계획은 남고 yearGoalId null', async () => {
    const g = await createGoal();
    const p = await createPlan('2026-12-09', g.id);
    expect(p.yearGoal.title).toBe('건강');
    expect((await call(goal.DELETE, 'DELETE', '', undefined, g.id)).status).toBe(204);
    const after = await getPlan(p.id);
    expect(after.yearGoalId).toBeNull();
    expect(after.yearGoal).toBeNull();
  });
});

describe('주(월~일)는 서버가 계산', () => {
  it('수요일 날짜로 만들면 월~일로 저장되고, 보낸 weekEnd는 무시', async () => {
    const res = await call(plans.POST, 'POST', '/api/weekly-plans', {
      title: '운동',
      date: '2026-12-09',
      weekStart: '2026-12-01',
      weekEnd: '2026-12-31',
    });
    expect(res.status).toBe(201);
    expect(res.json.weekStart).toBe('2026-12-07');
    expect(res.json.weekEnd).toBe('2026-12-13');
  });
});

describe('날짜 정합성 (할 일 ↔ 주간 계획)', () => {
  it('기간 밖 날짜로 생성·연결 → 400', async () => {
    const p = await createPlan();
    expect((await createTask({ date: '2026-12-14', weeklyPlanId: p.id })).status).toBe(400);
    const t = (await createTask({ date: '2026-12-06' })).json;
    expect((await patchTask(t.id, { weeklyPlanId: p.id })).status).toBe(400);
    expect((await createTask({ date: '2026-12-13', weeklyPlanId: p.id })).status).toBe(201);
  });
  it('날짜를 다른 주로 바꾸면 그 주의 계획으로 옮겨지고, 계획을 명시했는데 기간 밖이면 400', async () => {
    const p = await createPlan();
    const next = await createPlan('2026-12-16', null, '다음 주');
    const t = (await createTask({ date: '2026-12-09', weeklyPlanId: p.id })).json;
    const bad = await patchTask(t.id, { date: '2026-12-16', weeklyPlanId: p.id });
    expect(bad.status).toBe(400);
    expect((await call(task.GET, 'GET', '', undefined, t.id)).json.date).toBe('2026-12-09');
    const ok = await patchTask(t.id, { date: '2026-12-16' });
    expect(ok.status).toBe(200);
    expect(ok.json.date).toBe('2026-12-16');
    expect(ok.json.weeklyPlanId).toBe(next.id);
    // null을 보내도 연결은 끊기지 않는다 (그 주의 계획 유지)
    expect((await patchTask(t.id, { weeklyPlanId: null })).json.weeklyPlanId).toBe(next.id);
  });
  it('기간 안에서 날짜를 바꾸면 연결 유지', async () => {
    const p = await createPlan();
    const t = (await createTask({ date: '2026-12-09', weeklyPlanId: p.id })).json;
    const res = await patchTask(t.id, { date: '2026-12-11' });
    expect(res.status).toBe(200);
    expect(res.json.weeklyPlanId).toBe(p.id);
  });
});

describe('날짜 정합성 (주간 계획 ↔ 1년 목표)', () => {
  it('연도가 다른 목표에 연결 → 400', async () => {
    const g = await createGoal(2027);
    const res = await call(plans.POST, 'POST', '/api/weekly-plans', {
      title: 'a',
      date: '2026-12-09',
      yearGoalId: g.id,
    });
    expect(res.status).toBe(400);
    const p = await createPlan();
    expect((await call(plan.PATCH, 'PATCH', '', { yearGoalId: g.id }, p.id)).status).toBe(400);
  });
});

describe('상위 기간 변경 → 409 / unlinkMismatched', () => {
  it('주간 계획의 주를 바꾸면 409와 개수, unlinkMismatched=true면 맞지 않는 할 일은 원래 주의 계획으로 옮겨진다', async () => {
    const p = await createPlan('2026-12-09');
    const inOld = (await createTask({ date: '2026-12-08', weeklyPlanId: p.id })).json;
    const inOld2 = (await createTask({ date: '2026-12-13', weeklyPlanId: p.id })).json;

    const conflict = await call(plan.PATCH, 'PATCH', `/api/weekly-plans/${p.id}`, { date: '2026-12-15' }, p.id);
    expect(conflict.status).toBe(409);
    expect(conflict.json.mismatchedCount).toBe(2);
    expect((await getPlan(p.id)).weekStart).toBe('2026-12-07');

    // 다른 계획에 연결된 할 일은 영향을 받지 않아야 한다
    const other = await createPlan('2026-12-09', null, '다른 계획');
    const otherTask = (await createTask({ date: '2026-12-09', weeklyPlanId: other.id })).json;

    const ok = await call(
      plan.PATCH,
      'PATCH',
      `/api/weekly-plans/${p.id}?unlinkMismatched=true`,
      { date: '2026-12-15' },
      p.id,
    );
    expect(ok.status).toBe(200);
    expect(ok.json.weekStart).toBe('2026-12-14');
    expect(ok.json.weekEnd).toBe('2026-12-20');
    // 원래 주(12/7~12/13)에 남은 다른 계획으로 옮겨진다
    for (const id of [inOld.id, inOld2.id]) {
      expect((await call(task.GET, 'GET', '', undefined, id)).json.weeklyPlanId).toBe(other.id);
    }
    expect((await call(task.GET, 'GET', '', undefined, otherTask.id)).json.weeklyPlanId).toBe(other.id);
  });

  it('같은 주 안의 다른 날짜를 고르면 주가 그대로라 409 없이 연결 유지', async () => {
    const p = await createPlan('2026-12-30');
    const keep = (await createTask({ date: '2026-12-29', weeklyPlanId: p.id })).json;
    const res = await call(plan.PATCH, 'PATCH', '', { date: '2027-01-02' }, p.id);
    expect(res.status).toBe(200);
    expect((await call(task.GET, 'GET', '', undefined, keep.id)).json.weeklyPlanId).toBe(p.id);
  });

  it('1년 목표의 연도를 바꾸면 409, unlinkMismatched=true면 주간 계획 연결 해제', async () => {
    const g = await createGoal(2026);
    const p = await createPlan('2026-12-09', g.id);
    const conflict = await call(goal.PATCH, 'PATCH', '', { year: 2027 }, g.id);
    expect(conflict.status).toBe(409);
    expect(conflict.json.mismatchedCount).toBe(1);
    const ok = await call(goal.PATCH, 'PATCH', '/api/year-goals/x?unlinkMismatched=true', { year: 2027 }, g.id);
    expect(ok.status).toBe(200);
    expect(ok.json.year).toBe(2027);
    expect((await getPlan(p.id)).yearGoalId).toBeNull();
  });

  it('제목만 바꾸면 409 없음', async () => {
    const g = await createGoal(2026);
    await createPlan('2026-12-09', g.id);
    expect((await call(goal.PATCH, 'PATCH', '', { title: '새 제목' }, g.id)).status).toBe(200);
  });
});

describe('칸반 표시 범위 /api/tasks/board', () => {
  it('그 주의 할 일만(todo/doing/done), 다른 주는 미완료여도 제외, 날짜→생성 순 정렬', async () => {
    const thisWeek = '2026-12-07';
    const t1 = (await createTask({ title: '이번주 수', date: '2026-12-09' })).json;
    const t2 = (await createTask({ title: '이번주 월', date: '2026-12-07' })).json;
    const t3 = (await createTask({ title: '이번주 월 2', date: '2026-12-07' })).json;
    const done = (await createTask({ title: '이번주 done', date: '2026-12-10', status: 'done' })).json;
    await createTask({ title: '지난주 todo', date: '2026-12-01' });
    await createTask({ title: '지난주 doing', date: '2026-11-20', status: 'doing' });
    await createTask({ title: '지난주 done', date: '2026-12-02', status: 'done' });
    await createTask({ title: '다음주', date: '2026-12-14' });

    const res = await call(board.GET, 'GET', `/api/tasks/board?weekStart=${thisWeek}`);
    expect(res.status).toBe(200);
    expect(res.json.weekStart).toBe('2026-12-07');
    expect(res.json.weekEnd).toBe('2026-12-13');
    expect(res.json.tasks.map((t: { id: string }) => t.id)).toEqual([
      t2.id,
      t3.id,
      t1.id,
      done.id,
    ]);
  });
  it('weekStart를 생략하면 이번 주, 주 중간 날짜도 월요일로 정규화', async () => {
    const def = await call(board.GET, 'GET', '/api/tasks/board');
    expect(def.json.weekStart).toBe(weekOf(todayLocal()).weekStart);
    const mid = await call(board.GET, 'GET', '/api/tasks/board?weekStart=2026-12-10');
    expect(mid.json.weekStart).toBe('2026-12-07');
  });
  it('카드에 주간 계획 제목이 붙는다', async () => {
    const p = await createPlan('2026-12-09', null, '사이드 프로젝트');
    await createTask({ date: '2026-12-09', weeklyPlanId: p.id });
    const res = await call(board.GET, 'GET', '/api/tasks/board?weekStart=2026-12-07');
    expect(res.json.tasks[0].weeklyPlanTitle).toBe('사이드 프로젝트');
  });
});

describe('주간 진행률 자동 반영', () => {
  it('할 일 생성·상태 변경·연결 변경·삭제 직후 진행률이 맞다', async () => {
    const p = await createPlan('2026-12-09');
    let s = await getPlan(p.id);
    expect([s.progress, s.doneCount, s.totalCount]).toEqual([0, 0, 0]);

    // 생성
    const a = (await createTask({ date: '2026-12-08', weeklyPlanId: p.id })).json;
    const b = (await createTask({ date: '2026-12-09', weeklyPlanId: p.id })).json;
    const c = (await createTask({ date: '2026-12-10', weeklyPlanId: p.id, status: 'done' })).json;
    s = await getPlan(p.id);
    expect([s.progress, s.doneCount, s.totalCount]).toEqual([33, 1, 3]);

    // 상태 변경
    await patchTask(a.id, { status: 'done' });
    s = await getPlan(p.id);
    expect([s.progress, s.doneCount, s.totalCount]).toEqual([67, 2, 3]);

    // 연결 변경 (같은 주의 다른 계획으로)
    const other = await createPlan('2026-12-09', null, '다른 계획');
    await patchTask(b.id, { weeklyPlanId: other.id });
    s = await getPlan(p.id);
    expect([s.progress, s.doneCount, s.totalCount]).toEqual([100, 2, 2]);

    // 삭제
    await deleteTask(c.id);
    s = await getPlan(p.id);
    expect([s.progress, s.doneCount, s.totalCount]).toEqual([100, 1, 1]);

    // 목록 API도 같은 값
    const list = (await call(plans.GET, 'GET', '/api/weekly-plans')).json;
    expect(list.find((x: { id: string }) => x.id === p.id)).toMatchObject({ progress: 100, doneCount: 1, totalCount: 1 });
  });
});

describe('할 일 목록 필터', () => {
  it('date, from/to, status 필터', async () => {
    await createTask({ title: 'a', date: '2026-12-07' });
    await createTask({ title: 'b', date: '2026-12-08', status: 'done' });
    await createTask({ title: 'c', date: '2026-12-20' });
    const byDate = (await call(tasks.GET, 'GET', '/api/tasks?date=2026-12-08')).json;
    expect(byDate.map((t: { title: string }) => t.title)).toEqual(['b']);
    const range = (await call(tasks.GET, 'GET', '/api/tasks?from=2026-12-07&to=2026-12-13')).json;
    expect(range.map((t: { title: string }) => t.title)).toEqual(['a', 'b']);
    const done = (await call(tasks.GET, 'GET', '/api/tasks?status=done')).json;
    expect(done.map((t: { title: string }) => t.title)).toEqual(['b']);
  });
});

describe('1년 목표 / 주간 계획 CRUD', () => {
  it('생성·조회·수정·삭제', async () => {
    const g = await createGoal(2026, '독서');
    expect((await call(goals.GET, 'GET', '/api/year-goals')).json).toHaveLength(1);
    const g2 = await call(goal.PATCH, 'PATCH', '', { title: '독서 50권' }, g.id);
    expect(g2.json.title).toBe('독서 50권');

    const p = await createPlan('2026-12-09', g.id);
    const moved = await call(plan.PATCH, 'PATCH', '', { title: '새 제목', yearGoalId: null }, p.id);
    expect(moved.json).toMatchObject({ title: '새 제목', yearGoalId: null });
    expect((await call(plan.DELETE, 'DELETE', '', undefined, p.id)).status).toBe(204);
    expect((await call(plans.GET, 'GET', '/api/weekly-plans')).json).toHaveLength(0);
  });
  it('해를 걸친 주(2026-12-28~2027-01-03)는 week_start 연도인 2026 목표와 연결된다', async () => {
    const g = await createGoal(2026);
    const p = await createPlan('2027-01-02', g.id);
    expect(p.weekStart).toBe('2026-12-28');
    expect(p.yearGoal.year).toBe(2026);
  });
});

describe('일일 ↔ 주간 자동 연동 (날짜가 속한 주)', () => {
  it('계획을 지정하지 않으면(생략·null) 그 주의 (먼저 만든) 계획에 들어간다', async () => {
    const first = await createPlan('2026-12-07', null, '운동');
    await createPlan('2026-12-09', null, '공부');
    expect((await createTask({ date: '2026-12-13' })).json.weeklyPlanId).toBe(first.id);
    expect((await createTask({ date: '2026-12-08', weeklyPlanId: null })).json.weeklyPlanId).toBe(first.id);
  });

  it('그 주에 계획이 없으면 "M/D~M/D 주간 계획"을 만들어 넣고, 이후 할 일도 같은 계획에 들어간다', async () => {
    const a = (await createTask({ date: '2026-12-22' })).json;
    expect(a.weeklyPlanTitle).toBe('12/21~12/27 주간 계획');
    const b = (await createTask({ date: '2026-12-27' })).json;
    expect(b.weeklyPlanId).toBe(a.weeklyPlanId);
    const p = await getPlan(a.weeklyPlanId);
    expect([p.weekStart, p.weekEnd, p.totalCount]).toEqual(['2026-12-21', '2026-12-27', 2]);
  });

  it('미연결로 남아 있던 할 일은 그 주의 첫 계획을 만들면 그 계획에 들어간다', async () => {
    const legacy = await runAsUser(testUser(), () =>
      Task.create({ title: '예전 할 일', date: '2026-12-08', status: 'todo', weeklyPlanId: null }),
    );
    const p = await createPlan('2026-12-07');
    expect(p.totalCount).toBe(1);
    expect((await call(task.GET, 'GET', '', undefined, String(legacy._id))).json.weeklyPlanId).toBe(p.id);
  });
});

describe('할 일 상세 필드: 설명·우선순위·주간 목표 이름', () => {
  it('설명·우선순위 기본값과 저장, 잘못된 우선순위는 400', async () => {
    const plain = (await createTask({ date: '2026-12-08' })).json;
    expect([plain.description, plain.priority]).toEqual(['', 'medium']);

    const t = (await createTask({ date: '2026-12-08', description: '  스쿼트 5세트  ', priority: 'high' })).json;
    expect([t.description, t.priority]).toEqual(['스쿼트 5세트', 'high']);
    const upd = await patchTask(t.id, { priority: 'low', description: '' });
    expect([upd.json.priority, upd.json.description]).toEqual(['low', '']);

    expect((await createTask({ priority: 'urgent' })).status).toBe(400);
  });

  it('weeklyPlanTitle: 그 주에 같은 이름이 있으면 연결, 없으면 그 이름으로 만든다 (주가 다르면 따로)', async () => {
    const p = await createPlan('2026-12-07', null, '운동');
    expect((await createTask({ date: '2026-12-09', weeklyPlanTitle: '운동' })).json.weeklyPlanId).toBe(p.id);

    const study = (await createTask({ date: '2026-12-09', weeklyPlanTitle: ' 공부 ' })).json;
    expect(study.weeklyPlanTitle).toBe('공부');
    const studyPlan = await getPlan(study.weeklyPlanId);
    expect([studyPlan.weekStart, studyPlan.totalCount]).toEqual(['2026-12-07', 1]);

    // 다음 주의 "운동"은 별도 계획
    const next = (await createTask({ date: '2026-12-15', weeklyPlanTitle: '운동' })).json;
    expect(next.weeklyPlanId).not.toBe(p.id);
    expect((await getPlan(next.weeklyPlanId)).weekStart).toBe('2026-12-14');

    // 수정으로 다른 주간 목표로 옮기기
    const moved = await patchTask(study.id, { weeklyPlanTitle: '운동' });
    expect(moved.json.weeklyPlanId).toBe(p.id);
    expect((await createTask({ weeklyPlanTitle: '   ' })).status).toBe(400);
  });
});
