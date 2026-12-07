import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { call, createLogin, createSessionCookie, setupCleanDb, testUser, useSession } from '../support/api';
import * as tasks from '@/app/api/tasks/route';
import * as task from '@/app/api/tasks/[id]/route';
import * as board from '@/app/api/tasks/board/route';
import * as plans from '@/app/api/weekly-plans/route';
import * as plan from '@/app/api/weekly-plans/[id]/route';
import * as goals from '@/app/api/year-goals/route';
import * as goal from '@/app/api/year-goals/[id]/route';
import * as me from '@/app/api/me/route';
import * as githubLogin from '@/app/auth/github/route';
import * as githubCallback from '@/app/auth/github/callback/route';
import * as logout from '@/app/auth/logout/route';
import { runAsSystem as sys, runAsUser } from '@/lib/requestUser';
import { SESSION_COOKIE, hashSessionToken } from '@/lib/sessionToken';
import { Session } from '@/models/Session';
import { Task } from '@/models/Task';
import { User } from '@/models/User';
import { WeeklyPlan } from '@/models/WeeklyPlan';
import { YearGoal } from '@/models/YearGoal';
import { assignOwnerToLegacyData, OwnerNotFoundError } from '@/server/assignOwner';
import { NoUserScopeError } from '@/models/ownedByUser';

setupCleanDb();

const ID = '0123456789abcdef01234567';
const BASE = 'http://test.local';

describe('로그인하지 않은 요청', () => {
  const endpoints: [string, (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>, string][] = [
    ['GET /api/tasks', tasks.GET, 'GET'],
    ['POST /api/tasks', tasks.POST, 'POST'],
    ['GET /api/tasks/board', board.GET, 'GET'],
    ['GET /api/tasks/:id', task.GET, 'GET'],
    ['PATCH /api/tasks/:id', task.PATCH, 'PATCH'],
    ['DELETE /api/tasks/:id', task.DELETE, 'DELETE'],
    ['GET /api/weekly-plans', plans.GET, 'GET'],
    ['POST /api/weekly-plans', plans.POST, 'POST'],
    ['GET /api/weekly-plans/:id', plan.GET, 'GET'],
    ['PATCH /api/weekly-plans/:id', plan.PATCH, 'PATCH'],
    ['DELETE /api/weekly-plans/:id', plan.DELETE, 'DELETE'],
    ['GET /api/year-goals', goals.GET, 'GET'],
    ['POST /api/year-goals', goals.POST, 'POST'],
    ['GET /api/year-goals/:id', goal.GET, 'GET'],
    ['PATCH /api/year-goals/:id', goal.PATCH, 'PATCH'],
    ['DELETE /api/year-goals/:id', goal.DELETE, 'DELETE'],
    ['GET /api/me', me.GET, 'GET'],
  ];

  it.each(endpoints)('%s → 401', async (_name, handler, method) => {
    useSession(null);
    const body = method === 'POST' || method === 'PATCH' ? { title: 'x' } : undefined;
    const res = await call(handler, method, '/api/x', body, ID);
    expect(res.status).toBe(401);
    expect(res.json.error).toBe('로그인이 필요합니다');
  });

  it('DB에 없는 토큰 → 401', async () => {
    useSession(`${SESSION_COOKIE}=forged-token`);
    expect((await call(tasks.GET, 'GET', '/api/tasks')).status).toBe(401);
  });

  it('만료된 세션 → 401', async () => {
    const { cookie } = await createLogin('old');
    const token = cookie.split('=')[1];
    await Session.updateOne({ token_hash: hashSessionToken(token) }, { $set: { expires_at: new Date(Date.now() - 1000) } });
    useSession(cookie);
    expect((await call(tasks.GET, 'GET', '/api/tasks')).status).toBe(401);
  });

  it('401이어도 아무 데이터도 만들지 않는다', async () => {
    useSession(null);
    await call(tasks.POST, 'POST', '/api/tasks', { title: '몰래' });
    expect(await sys(() => Task.countDocuments())).toBe(0);
  });
});

describe('사용자별 데이터 격리', () => {
  it('사용자·시스템 컨텍스트 밖에서 모델을 쓰면 모든 데이터를 보는 대신 오류를 던진다 (fail closed)', async () => {
    await expect(Task.find()).rejects.toBeInstanceOf(NoUserScopeError);
    await expect(Task.countDocuments()).rejects.toBeInstanceOf(NoUserScopeError);
    await expect(Task.aggregate([{ $match: {} }])).rejects.toBeInstanceOf(NoUserScopeError);
    await expect(Task.create({ title: 'x', date: '2026-12-08' })).rejects.toBeInstanceOf(NoUserScopeError);
    expect(await sys(() => Task.countDocuments())).toBe(0);
  });

  async function setupAlice() {
    const g = (await call(goals.POST, 'POST', '/api/year-goals', { title: 'A 목표', year: 2026 })).json;
    const p = (await call(plans.POST, 'POST', '/api/weekly-plans', { title: 'A 계획', date: '2026-12-09', yearGoalId: g.id })).json;
    const t = (await call(tasks.POST, 'POST', '/api/tasks', { title: 'A 할 일', date: '2026-12-09', weeklyPlanId: p.id, status: 'done' })).json;
    return { g, p, t };
  }

  it('새로 만든 문서에 로그인 사용자의 user_id가 저장되고, 응답에는 나오지 않는다', async () => {
    const { g, p, t } = await setupAlice();
    for (const dto of [g, p, t]) expect(dto.user_id).toBeUndefined();
    const owner = testUser().id;
    expect(String((await sys(() => Task.findById(t.id).lean()))?.user_id)).toBe(String(owner));
    expect(String((await sys(() => WeeklyPlan.findById(p.id).lean()))?.user_id)).toBe(String(owner));
    expect(String((await sys(() => YearGoal.findById(g.id).lean()))?.user_id)).toBe(String(owner));
  });

  it('다른 사용자는 목록·보드에서 볼 수 없고, id로 조회·수정·삭제하면 404', async () => {
    const { g, p, t } = await setupAlice();
    useSession((await createLogin('bob')).cookie);

    expect((await call(tasks.GET, 'GET', '/api/tasks')).json).toEqual([]);
    expect((await call(tasks.GET, 'GET', '/api/tasks?date=2026-12-09')).json).toEqual([]);
    expect((await call(board.GET, 'GET', '/api/tasks/board?weekStart=2026-12-07')).json.tasks).toEqual([]);
    expect((await call(plans.GET, 'GET', '/api/weekly-plans')).json).toEqual([]);
    expect((await call(goals.GET, 'GET', '/api/year-goals')).json).toEqual([]);

    expect((await call(task.GET, 'GET', '', undefined, t.id)).status).toBe(404);
    expect((await call(task.PATCH, 'PATCH', '', { title: '탈취' }, t.id)).status).toBe(404);
    expect((await call(task.DELETE, 'DELETE', '', undefined, t.id)).status).toBe(404);
    expect((await call(plan.GET, 'GET', '', undefined, p.id)).status).toBe(404);
    expect((await call(plan.PATCH, 'PATCH', '', { title: '탈취' }, p.id)).status).toBe(404);
    expect((await call(plan.DELETE, 'DELETE', '', undefined, p.id)).status).toBe(404);
    expect((await call(goal.GET, 'GET', '', undefined, g.id)).status).toBe(404);
    expect((await call(goal.PATCH, 'PATCH', '', { title: '탈취' }, g.id)).status).toBe(404);
    expect((await call(goal.DELETE, 'DELETE', '', undefined, g.id)).status).toBe(404);

    // 다른 사용자의 계획·목표에 연결할 수도 없다
    expect((await call(tasks.POST, 'POST', '/api/tasks', { title: 'B', date: '2026-12-09', weeklyPlanId: p.id })).status).toBe(400);
    expect((await call(plans.POST, 'POST', '/api/weekly-plans', { title: 'B', date: '2026-12-09', yearGoalId: g.id })).status).toBe(400);

    // 원래 사용자의 데이터는 그대로다
    const a = await sys(() => Task.findById(t.id).lean());
    expect(a?.title).toBe('A 할 일');
    expect(await sys(() => WeeklyPlan.exists({ _id: p.id, title: 'A 계획' }))).toBeTruthy();
    expect(await sys(() => YearGoal.exists({ _id: g.id, title: 'A 목표' }))).toBeTruthy();
  });

  it('같은 주에 할 일을 만들어도 다른 사용자의 주간 계획에 들어가지 않고, 진행률도 섞이지 않는다', async () => {
    const { p } = await setupAlice();
    useSession((await createLogin('bob')).cookie);
    const bobTask = (await call(tasks.POST, 'POST', '/api/tasks', { title: 'B 할 일', date: '2026-12-09' })).json;
    expect(bobTask.weeklyPlanId).not.toBe(p.id);

    const bobPlans = (await call(plans.GET, 'GET', '/api/weekly-plans')).json;
    expect(bobPlans).toHaveLength(1);
    expect(bobPlans[0]).toMatchObject({ totalCount: 1, doneCount: 0 });

    useSession(await createSessionCookie(testUser().id));
    const alicePlan = (await call(plan.GET, 'GET', '', undefined, p.id)).json;
    expect(alicePlan).toMatchObject({ totalCount: 1, doneCount: 1, progress: 100 });
  });

  it('/api/me는 로그인 사용자의 GitHub username과 avatar_url을 돌려준다', async () => {
    const res = await call(me.GET, 'GET', '/api/me');
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ id: String(testUser().id), username: 'tester', avatar_url: 'https://avatars.test/tester' });
  });
});


function setCookies(res: Response): string[] {
  return res.headers.getSetCookie();
}

describe('GitHub OAuth', () => {
  beforeEach(() => {
    vi.stubEnv('GITHUB_CLIENT_ID', 'test-client-id');
    vi.stubEnv('GITHUB_CLIENT_SECRET', 'test-client-secret');
    vi.stubEnv('APP_URL', undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('/auth/github: state 쿠키를 주고 GitHub 인가 화면으로 보낸다', async () => {
    const res = await githubLogin.GET(new Request(`${BASE}/auth/github`));
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get('location')!);
    expect(loc.origin + loc.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(loc.searchParams.get('client_id')).toBe('test-client-id');
    expect(loc.searchParams.get('redirect_uri')).toBe(`${BASE}/auth/github/callback`);
    expect(loc.searchParams.get('scope')).toBe('read:user');
    const state = loc.searchParams.get('state')!;
    expect(state.length).toBeGreaterThanOrEqual(16);
    const cookie = setCookies(res).find((c) => c.startsWith('gh_oauth_state='))!;
    expect(cookie).toContain(`gh_oauth_state=${state}`);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).not.toMatch(/Secure/); // http 주소
    expect(loc.toString()).not.toContain('test-client-secret');
  });

  it('APP_URL이 https면 redirect_uri가 그 주소이고 쿠키에 Secure가 붙는다', async () => {
    vi.stubEnv('APP_URL', 'https://todo.example.com');
    const res = await githubLogin.GET(new Request(`${BASE}/auth/github`));
    const loc = new URL(res.headers.get('location')!);
    expect(loc.searchParams.get('redirect_uri')).toBe('https://todo.example.com/auth/github/callback');
    expect(setCookies(res)[0]).toMatch(/; Secure/);
  });

  it('TLS를 끝내는 프록시 뒤(x-forwarded-proto: https)면 쿠키에 Secure가 붙는다', async () => {
    const res = await githubLogin.GET(new Request(`${BASE}/auth/github`, { headers: { 'x-forwarded-proto': 'https' } }));
    expect(setCookies(res)[0]).toMatch(/; Secure/);
  });

  it('CLIENT_ID/SECRET이 없으면 /login?error=config', async () => {
    vi.stubEnv('GITHUB_CLIENT_SECRET', '');
    const res = await githubLogin.GET(new Request(`${BASE}/auth/github`));
    expect(res.headers.get('location')).toBe(`${BASE}/login?error=config`);
  });

  function callbackRequest(query: string, stateCookie?: string) {
    return new Request(`${BASE}/auth/github/callback?${query}`, {
      headers: stateCookie ? { cookie: `gh_oauth_state=${stateCookie}` } : {},
    });
  }

  function mockGitHub(profile: { id: number; login: string; avatar_url: string }, token = 'gho_token') {
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u === 'https://github.com/login/oauth/access_token') {
        const body = JSON.parse(String(init?.body));
        if (body.code !== 'good-code' || body.client_secret !== 'test-client-secret') {
          return Response.json({ error: 'bad_verification_code' });
        }
        return Response.json({ access_token: token, token_type: 'bearer' });
      }
      if (u === 'https://api.github.com/user') {
        const auth = new Headers(init?.headers).get('authorization');
        return auth === `Bearer ${token}` ? Response.json(profile) : new Response('unauthorized', { status: 401 });
      }
      throw new Error(`예상하지 못한 fetch: ${u}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('성공: username·avatar_url을 저장하고 세션 쿠키를 주고 / 로 보낸다', async () => {
    const fetchMock = mockGitHub({ id: 42, login: 'octocat', avatar_url: 'https://avatars.githubusercontent.com/u/42' });
    const res = await githubCallback.GET(callbackRequest('code=good-code&state=abc123', 'abc123'));

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`${BASE}/`);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const user = await User.findOne({ github_id: 42 }).lean();
    expect(user).toMatchObject({ username: 'octocat', avatar_url: 'https://avatars.githubusercontent.com/u/42' });

    const cookies = setCookies(res);
    expect(cookies.some((c) => c.startsWith('gh_oauth_state=;') && c.includes('Max-Age=0'))).toBe(true);
    const session = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!;
    expect(session).toMatch(/HttpOnly/);
    expect(session).toMatch(/SameSite=Lax/);
    const token = decodeURIComponent(session.split(';')[0].split('=')[1]);
    // DB에는 토큰 원문이 아니라 해시만 저장된다
    const stored = await Session.findOne({ user_id: user!._id }).lean();
    expect(stored?.token_hash).toBe(hashSessionToken(token));
    expect(stored?.token_hash).not.toBe(token);

    // 받은 쿠키로 API를 쓸 수 있다
    useSession(`${SESSION_COOKIE}=${token}`);
    expect((await call(me.GET, 'GET', '/api/me')).json.username).toBe('octocat');
  });

  it('다시 로그인하면 같은 사용자의 username·avatar_url을 갱신한다', async () => {
    mockGitHub({ id: 42, login: 'octocat', avatar_url: 'https://a/1' });
    await githubCallback.GET(callbackRequest('code=good-code&state=s1', 's1'));
    mockGitHub({ id: 42, login: 'octocat-renamed', avatar_url: 'https://a/2' });
    await githubCallback.GET(callbackRequest('code=good-code&state=s2', 's2'));

    const users = await User.find({ github_id: 42 }).lean();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ username: 'octocat-renamed', avatar_url: 'https://a/2' });
  });

  it.each([
    ['state 쿠키 없음', 'code=good-code&state=abc', undefined],
    ['state 불일치', 'code=good-code&state=abc', 'xyz'],
    ['state 파라미터 없음', 'code=good-code', 'abc'],
    ['code 없음', 'state=abc', 'abc'],
  ])('%s → 로그인하지 않고 /login?error=state', async (_name, query, cookie) => {
    const fetchMock = mockGitHub({ id: 1, login: 'x', avatar_url: '' });
    const res = await githubCallback.GET(callbackRequest(query, cookie));
    expect(res.headers.get('location')).toBe(`${BASE}/login?error=state`);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(setCookies(res).some((c) => c.startsWith(`${SESSION_COOKIE}=`))).toBe(false);
    expect(await User.countDocuments({ github_id: 1 })).toBe(0);
  });

  it('GitHub에서 거부하면 /login?error=denied', async () => {
    const res = await githubCallback.GET(callbackRequest('error=access_denied&state=abc', 'abc'));
    expect(res.headers.get('location')).toBe(`${BASE}/login?error=denied`);
  });

  it('토큰 교환 실패 → /login?error=github, 세션을 만들지 않는다', async () => {
    mockGitHub({ id: 7, login: 'x', avatar_url: '' });
    const before = await Session.countDocuments();
    const res = await githubCallback.GET(callbackRequest('code=bad-code&state=abc', 'abc'));
    expect(res.headers.get('location')).toBe(`${BASE}/login?error=github`);
    expect(await Session.countDocuments()).toBe(before);
    expect(await User.countDocuments({ github_id: 7 })).toBe(0);
  });

  it('사용자 정보 조회 실패 → /login?error=github', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('access_token') ? Response.json({ access_token: 't' }) : new Response('boom', { status: 500 }),
      ),
    );
    const res = await githubCallback.GET(callbackRequest('code=good-code&state=abc', 'abc'));
    expect(res.headers.get('location')).toBe(`${BASE}/login?error=github`);
  });
});

describe('로그아웃', () => {
  it('DB 세션을 지우고 쿠키를 만료시킨 뒤 /login으로 보낸다. 같은 쿠키는 더 이상 쓸 수 없다', async () => {
    const { user, cookie } = await createLogin('leaver');
    useSession(cookie);
    expect((await call(me.GET, 'GET', '/api/me')).status).toBe(200);
    expect(await Session.countDocuments({ user_id: user._id })).toBe(1);

    const res = await logout.POST(new Request(`${BASE}/auth/logout`, { method: 'POST', headers: { cookie } }));
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`${BASE}/login`);
    const cleared = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))!;
    expect(cleared).toMatch(/Max-Age=0/);
    expect(cleared.startsWith(`${SESSION_COOKIE}=;`)).toBe(true);

    expect(await Session.countDocuments({ user_id: user._id })).toBe(0);
    expect((await call(me.GET, 'GET', '/api/me')).status).toBe(401);
  });

  it('다른 세션(다른 기기)은 지우지 않는다', async () => {
    const before = await Session.countDocuments();
    const { cookie } = await createLogin('leaver');
    await logout.POST(new Request(`${BASE}/auth/logout`, { method: 'POST', headers: { cookie } }));
    expect(await Session.countDocuments()).toBe(before); // 기본 사용자(tester) 세션은 남는다
    expect((await call(me.GET, 'GET', '/api/me')).status).toBe(200);
  });
});

describe('마이그레이션: 기존 데이터에 user_id 지정', () => {
  async function legacyData() {
    // 로그인 도입 전 데이터: 컨텍스트 밖에서 만들어 user_id가 없다
    const g = await sys(() => YearGoal.create({ title: '예전 목표', year: 2026 }));
    const p = await sys(() => WeeklyPlan.create({ title: '예전 계획', weekStart: '2026-12-07', weekEnd: '2026-12-13', yearGoalId: g._id }));
    await sys(() => Task.create({ title: '예전 할 일', date: '2026-12-08', status: 'done', weeklyPlanId: p._id }));
    await sys(() => Task.collection.updateOne({ title: '예전 할 일' }, { $unset: { user_id: '' } })); // 필드 자체가 없는 경우
    return { g, p };
  }

  it('주인 없는 데이터를 지정한 사용자에게 넘기고, 그 사용자는 API로 볼 수 있다', async () => {
    await legacyData();
    expect((await call(tasks.GET, 'GET', '/api/tasks')).json).toEqual([]);

    const r = await assignOwnerToLegacyData('tester');
    expect(r).toEqual({ userId: String(testUser().id), tasks: 1, weeklyPlans: 1, yearGoals: 1 });

    const list = (await call(tasks.GET, 'GET', '/api/tasks')).json;
    expect(list.map((t: { title: string }) => t.title)).toEqual(['예전 할 일']);
    const planList = (await call(plans.GET, 'GET', '/api/weekly-plans')).json;
    expect(planList[0]).toMatchObject({ title: '예전 계획', progress: 100, yearGoal: { title: '예전 목표' } });
  });

  it('이미 주인이 있는 데이터는 건드리지 않고, 다시 실행해도 안전하다', async () => {
    await legacyData();
    const { user: bob } = await createLogin('bob');
    const bobTask = await runAsUser({ id: bob._id, username: 'bob', avatar_url: '' }, () =>
      Task.create({ title: 'B 할 일', date: '2026-12-08', weeklyPlanId: null }),
    );

    await assignOwnerToLegacyData('tester');
    const again = await assignOwnerToLegacyData('tester');
    expect(again).toMatchObject({ tasks: 0, weeklyPlans: 0, yearGoals: 0 });
    expect(String((await sys(() => Task.findById(bobTask._id).lean()))?.user_id)).toBe(String(bob._id));
    expect(await sys(() => Task.countDocuments({ user_id: null }))).toBe(0);
  });

  it('없는 사용자면 아무것도 바꾸지 않고 오류', async () => {
    await legacyData();
    await expect(assignOwnerToLegacyData('nobody')).rejects.toBeInstanceOf(OwnerNotFoundError);
    expect(await sys(() => Task.countDocuments({ user_id: null }))).toBe(1);
    expect(await sys(() => WeeklyPlan.countDocuments({ user_id: null }))).toBe(1);
    expect(await sys(() => YearGoal.countDocuments({ user_id: null }))).toBe(1);
  });

  it('user_id 인덱스가 만들어진다', async () => {
    await legacyData();
    await assignOwnerToLegacyData('tester');
    for (const M of [Task, WeeklyPlan, YearGoal]) {
      const indexes = await M.collection.indexes();
      expect(indexes.some((i) => 'user_id' in i.key)).toBe(true);
    }
  });
});
