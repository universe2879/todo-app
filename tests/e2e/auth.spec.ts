import { E2E_USER, expect, seed, test, todayLocal, withDb } from './helpers';

test('로그인하지 않으면 화면은 /login으로 보내고, API는 401', async ({ page, context }) => {
  await context.clearCookies();
  for (const path of ['/', '/daily', '/weekly', '/goals']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  const login = page.getByTestId('login-page');
  await expect(login.getByRole('link', { name: 'GitHub로 로그인' })).toHaveAttribute('href', '/auth/github');
  // 로그인 화면에서는 메뉴·로그아웃을 보여주지 않는다
  await expect(page.getByRole('link', { name: '주간 계획' })).toHaveCount(0);
  await expect(page.getByTestId('user-menu')).toHaveCount(0);

  const res = await context.request.get('/api/tasks');
  expect(res.status()).toBe(401);
});

test('로그인 오류 사유를 보여준다', async ({ page, context }) => {
  await context.clearCookies();
  await page.goto('/login?error=state');
  await expect(page.getByTestId('login-page').getByRole('alert')).toContainText('다시 시도하세요');
});

test('세션 쿠키가 유효하지 않으면 데이터 요청이 401을 받아 /login으로 이동한다', async ({ page, context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: 'todo_session', value: 'forged', url: baseURL! }]);
  await page.goto('/daily');
  await expect(page).toHaveURL(/\/login$/);
});

test('로그인하면 GitHub 사용자 이름이 보이고, 본인 할 일만 보인다', async ({ page, request }) => {
  await seed.task(request, { title: '내 할 일', date: todayLocal() });
  // 다른 사용자의 할 일 (DB에 직접)
  await withDb(async (db) => {
    const other = await db.collection('users').insertOne({ github_id: 1, username: 'someone-else', avatar_url: '' });
    await db.collection('tasks').insertOne({
      title: '남의 할 일',
      description: '',
      priority: 'medium',
      date: todayLocal(),
      status: 'todo',
      weeklyPlanId: null,
      user_id: other.insertedId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  await page.goto('/daily');
  await expect(page.getByTestId('user-menu').getByTestId('username')).toHaveText(E2E_USER.username);
  const daily = page.getByTestId('daily-page');
  await expect(daily.getByTestId('task-item').filter({ hasText: '내 할 일' })).toBeVisible();
  await expect(daily.getByTestId('task-item').filter({ hasText: '남의 할 일' })).toHaveCount(0);
});

test('로그아웃하면 서버 세션이 지워지고 /login으로 가며, 다시 들어갈 수 없다', async ({ page, context }) => {
  await page.goto('/');
  await page.getByTestId('user-menu').getByRole('button', { name: '로그아웃' }).click();
  await expect(page).toHaveURL(/\/login$/);

  expect(await withDb((db) => db.collection('sessions').countDocuments())).toBe(0);
  expect((await context.cookies()).some((c) => c.name === 'todo_session')).toBe(false);

  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.request.get('/api/tasks')).status()).toBe(401);
});
