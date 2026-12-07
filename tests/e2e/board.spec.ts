import { addDays, card, column, dragCard, expect, seed, shortLabel, test, todayLocal, weekOf } from './helpers';

const thisWeek = weekOf(todayLocal());

test.describe('칸반 보드 (PRD §4.3)', () => {
  test('이번 주 기간을 표시하고 컬럼 3개를 보여준다', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('board-period')).toHaveText(
      `${shortLabel(thisWeek.weekStart)} ~ ${shortLabel(thisWeek.weekEnd)}`,
    );
    for (const s of ['todo', 'doing', 'done'] as const) await expect(column(page, s)).toBeVisible();
  });

  test('다른 컬럼에 놓으면 상태가 저장되고, 새로고침해도 유지된다', async ({ page, request }) => {
    await seed.task(request, { title: '드래그 대상', date: thisWeek.weekStart });
    await page.goto('/');
    await expect(column(page, 'todo').getByText('드래그 대상')).toBeVisible();

    const patched = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/api/tasks/'));
    await dragCard(page, card(page, '드래그 대상'), column(page, 'doing'));
    expect((await patched).status()).toBe(200);
    await expect(column(page, 'doing').getByText('드래그 대상')).toBeVisible();

    await page.reload();
    await expect(column(page, 'doing').getByText('드래그 대상')).toBeVisible();
    await expect(column(page, 'todo').getByText('드래그 대상')).toHaveCount(0);
  });

  test('같은 컬럼 안에 놓으면 저장 요청을 보내지 않는다', async ({ page, request }) => {
    await seed.task(request, { title: '제자리', date: thisWeek.weekStart });
    await seed.task(request, { title: '옆 카드', date: thisWeek.weekStart });
    await page.goto('/');
    await expect(card(page, '제자리')).toBeVisible();

    let patchCount = 0;
    page.on('request', (r) => {
      if (r.method() === 'PATCH') patchCount++;
    });
    await dragCard(page, card(page, '제자리'), column(page, 'todo'));
    await page.waitForTimeout(500);
    expect(patchCount).toBe(0);
    await expect(column(page, 'todo').getByText('제자리')).toBeVisible();
  });

  test('저장에 실패하면 카드를 원래 컬럼으로 되돌리고 오류를 안내한다', async ({ page, request }) => {
    await seed.task(request, { title: '실패할 카드', date: thisWeek.weekStart });
    await page.route('**/api/tasks/*', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"서버 오류"}' })
        : route.continue(),
    );
    await page.goto('/');
    await expect(column(page, 'todo').getByText('실패할 카드')).toBeVisible();

    await dragCard(page, card(page, '실패할 카드'), column(page, 'done'));
    await expect(page.getByTestId('board-page').getByRole('alert')).toContainText('원래대로 되돌렸습니다');
    await expect(column(page, 'todo').getByText('실패할 카드')).toBeVisible();
    await expect(column(page, 'done').getByText('실패할 카드')).toHaveCount(0);
  });

  test('저장 중인 카드는 다시 끌 수 없다', async ({ page, request }) => {
    await seed.task(request, { title: '느린 저장', date: thisWeek.weekStart });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let patchCount = 0;
    await page.route('**/api/tasks/*', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      patchCount++;
      await gate;
      await route.continue();
    });
    await page.goto('/');
    await dragCard(page, card(page, '느린 저장'), column(page, 'doing'));
    await expect(card(page, '느린 저장')).toHaveAttribute('aria-busy', 'true');
    await dragCard(page, card(page, '느린 저장'), column(page, 'done'));
    release();
    await expect(card(page, '느린 저장')).toHaveAttribute('aria-busy', 'false');
    await expect(column(page, 'doing').getByText('느린 저장')).toBeVisible();
    expect(patchCount).toBe(1);
  });

  test('그 주의 todo/doing/done만 보이고, 지난 주의 미완료 카드는 이번 주에 끌려오지 않는다', async ({ page, request }) => {
    const lastWeekDay = addDays(thisWeek.weekStart, -3);
    await seed.task(request, { title: '지난주 할 일', date: lastWeekDay, status: 'todo' });
    await seed.task(request, { title: '지난주 진행중', date: addDays(thisWeek.weekStart, -10), status: 'doing' });
    await seed.task(request, { title: '이번주 진행중', date: thisWeek.weekStart, status: 'doing' });
    await seed.task(request, { title: '이번주 완료', date: thisWeek.weekStart, status: 'done' });
    await seed.task(request, { title: '오늘 할 일', date: todayLocal(), status: 'todo' });
    await page.goto('/');

    await expect(column(page, 'todo').getByText('오늘 할 일')).toBeVisible();
    await expect(column(page, 'doing').getByText('이번주 진행중')).toBeVisible();
    await expect(column(page, 'done').getByText('이번주 완료')).toBeVisible();
    await expect(card(page, '지난주 할 일')).toHaveCount(0);
    await expect(card(page, '지난주 진행중')).toHaveCount(0);

    // 지난 주로 가면 그 주의 미완료 카드가 "밀림"으로 보인다
    await page.getByRole('button', { name: '이전 주' }).click();
    await expect(card(page, '지난주 할 일').getByTestId('overdue-badge')).toHaveText('밀림');
    await expect(card(page, '오늘 할 일')).toHaveCount(0);
  });

  test('컬럼 안 정렬은 날짜 오름차순, 같은 날짜면 생성 순', async ({ page, request }) => {
    await seed.task(request, { title: 'C 수요일', date: addDays(thisWeek.weekStart, 2) });
    await seed.task(request, { title: 'A 월요일 첫째', date: thisWeek.weekStart });
    await seed.task(request, { title: 'B 월요일 둘째', date: thisWeek.weekStart });
    await page.goto('/');
    await expect(column(page, 'todo').getByTestId('task-card')).toHaveText([/A 월요일 첫째/, /B 월요일 둘째/, /C 수요일/]);
  });

  test('이전/다음 주 버튼으로 기간과 카드가 바뀐다', async ({ page, request }) => {
    const nextWeekStart = addDays(thisWeek.weekStart, 7);
    await seed.task(request, { title: '이번 주 카드', date: todayLocal() });
    await seed.task(request, { title: '다음 주 카드', date: nextWeekStart });
    await page.goto('/');
    await expect(card(page, '이번 주 카드')).toBeVisible();
    await expect(card(page, '다음 주 카드')).toHaveCount(0);

    await page.getByRole('button', { name: '다음 주' }).click();
    await expect(page.getByTestId('board-period')).toHaveText(
      `${shortLabel(nextWeekStart)} ~ ${shortLabel(addDays(nextWeekStart, 6))}`,
    );
    await expect(card(page, '다음 주 카드')).toBeVisible();
    // 다음 주에는 이번 주 카드가 보이지 않는다
    await expect(card(page, '이번 주 카드')).toHaveCount(0);

    await page.getByRole('button', { name: '이전 주' }).click();
    await page.getByRole('button', { name: '이전 주' }).click();
    const prevWeekStart = addDays(thisWeek.weekStart, -7);
    await expect(page.getByTestId('board-period')).toHaveText(
      `${shortLabel(prevWeekStart)} ~ ${shortLabel(addDays(prevWeekStart, 6))}`,
    );
    await expect(card(page, '이번 주 카드')).toHaveCount(0);
    await expect(card(page, '다음 주 카드')).toHaveCount(0);
  });

  test('연결된 할 일을 done으로 옮기면 주간 화면의 진행률이 올라간다', async ({ page, request }) => {
    const plan = await seed.plan(request, '운동', thisWeek.weekStart);
    await seed.task(request, { title: '달리기', date: thisWeek.weekStart, weeklyPlanId: plan.id });
    await seed.task(request, { title: '스쿼트', date: thisWeek.weekStart, weeklyPlanId: plan.id });

    await page.goto('/weekly');
    const item = page.getByTestId('plan-item').filter({ hasText: '운동' });
    await expect(item.getByTestId('progress-value')).toHaveText('0%');

    await page.getByRole('link', { name: '대시보드' }).click();
    await expect(card(page, '달리기').getByTestId('card-plan')).toContainText('운동');
    await dragCard(page, card(page, '달리기'), column(page, 'done'));
    await expect(column(page, 'done').getByText('달리기')).toBeVisible();
    await expect(card(page, '달리기')).toHaveAttribute('aria-busy', 'false');

    await page.getByRole('link', { name: '주간 계획' }).click();
    await expect(page.getByTestId('weekly-page').getByTestId('plan-item').filter({ hasText: '운동' }).getByTestId('progress-value')).toHaveText('50%');
  });
});

test('왼쪽 메뉴: 대시보드·할 일·주간 계획·1년 목표로 이동하고, 대시보드에 요약이 보인다', async ({ page, request }) => {
  const year = Number(thisWeek.weekStart.slice(0, 4));
  await seed.goal(request, '건강한 몸', year);
  await seed.task(request, { title: '오늘 운동', date: todayLocal(), status: 'done' });
  await seed.task(request, { title: '오늘 독서', date: todayLocal() });

  await page.goto('/');
  const menu = page.getByRole('navigation', { name: '주 메뉴' });
  await expect(menu.getByRole('link')).toHaveText([/대시보드$/, /할 일$/, /주간 계획$/, /1년 목표$/]);
  await expect(menu.getByRole('link', { name: '대시보드' })).toHaveAttribute('aria-current', 'page');

  const summary = page.getByTestId('dashboard-summary');
  await expect(summary.getByTestId('summary-week')).toHaveText('50%');
  await expect(summary.getByTestId('summary-today')).toHaveText('1 / 2');
  await expect(summary.getByTestId('summary-goals')).toHaveText('1개');

  await menu.getByRole('link', { name: '할 일', exact: true }).click();
  await expect(page.getByTestId('daily-page')).toBeVisible();
  await menu.getByRole('link', { name: '주간 계획' }).click();
  await expect(page.getByTestId('weekly-page')).toBeVisible();
  await menu.getByRole('link', { name: '1년 목표' }).click();
  await expect(page.getByTestId('goals-page')).toBeVisible();
  await expect(menu.getByRole('link', { name: '1년 목표' })).toHaveAttribute('aria-current', 'page');
});

test('대시보드 오른쪽 위에 오늘 날짜와 요일이 보인다', async ({ page }) => {
  const today = todayLocal();
  const [y, m, d] = today.split('-').map(Number);
  const weekday = '일월화수목금토'[new Date(y, m - 1, d).getDay()];
  await page.goto('/');
  await expect(page.getByTestId('today-label')).toHaveText(`${y}년 ${m}월 ${d}일 (${weekday})`);
});

test('done으로 끌어 놓은 카드의 제목에는 가운데 줄이 그어지고, 다시 빼면 지워진다', async ({ page, request }) => {
  await seed.task(request, { title: '빨래하기', date: todayLocal() });
  await page.goto('/');
  const title = card(page, '빨래하기').getByTestId('card-title');
  await expect(title).toHaveCSS('text-decoration-line', 'none');

  await dragCard(page, card(page, '빨래하기'), column(page, 'done'));
  await expect(column(page, 'done').getByText('빨래하기')).toBeVisible();
  await expect(title).toHaveCSS('text-decoration-line', 'line-through');

  await dragCard(page, card(page, '빨래하기'), column(page, 'todo'));
  await expect(column(page, 'todo').getByText('빨래하기')).toBeVisible();
  await expect(title).toHaveCSS('text-decoration-line', 'none');

  // 할 일 화면에서도 done이면 줄이 그어진다
  await seed.task(request, { title: '설거지', date: todayLocal(), status: 'done' });
  await page.goto('/daily');
  await expect(
    page.getByTestId('daily-page').getByTestId('task-item').filter({ hasText: '설거지' }).getByTestId('task-title'),
  ).toHaveCSS('text-decoration-line', 'line-through');
});
