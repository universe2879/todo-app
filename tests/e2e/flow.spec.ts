import type { Page } from '@playwright/test';
import { addDays, answerDialog, card, column, dragCard, expect, seed, shortLabel, test, todayLocal, weekOf } from './helpers';

const today = todayLocal();
const thisWeek = weekOf(today);
const year = Number(thisWeek.weekStart.slice(0, 4));

const goalsPage = (page: Page) => page.getByTestId('goals-page');
const weeklyPage = (page: Page) => page.getByTestId('weekly-page');
const dailyPage = (page: Page) => page.getByTestId('daily-page');
const planItem = (page: Page, title: string) => weeklyPage(page).getByTestId('plan-item').filter({ hasText: title });
const taskItem = (page: Page, title: string) => dailyPage(page).getByTestId('task-item').filter({ hasText: title });

test('PRD §3 흐름 1~7: 목표 → 주간 계획 → 할 일 3개 → done으로 드래그 → 주간 33%', async ({ page }) => {
  // 1. 1년 목표 생성
  await page.goto('/goals');
  const goals = goalsPage(page);
  await expect(goals.getByLabel('연도')).toHaveValue(String(Number(today.slice(0, 4))));
  await goals.getByLabel('목표').fill('건강한 몸');
  await goals.getByLabel('연도').fill(String(year));
  await goals.getByRole('button', { name: '목표 추가' }).click();
  await expect(goals.getByTestId('goal-item').filter({ hasText: '건강한 몸' })).toBeVisible();

  // 2. 주간 계획 생성 → 1년 목표 연결
  await page.getByRole('link', { name: '주간 계획' }).click();
  const weekly = weeklyPage(page);
  await weekly.getByRole('button', { name: '주간 계획 추가' }).click();
  const planDialog = weekly.getByRole('dialog', { name: '주간 계획 추가' });
  await expect(planDialog.getByLabel('계획 이름')).toBeFocused();
  await expect(planDialog.getByTestId('week-range')).toHaveText(
    `${shortLabel(thisWeek.weekStart)}(월) ~ ${shortLabel(thisWeek.weekEnd)}(일)`,
  );
  await planDialog.getByLabel('계획 이름').fill('운동');
  await planDialog.getByLabel('1년 목표').selectOption({ label: `${year} 건강한 몸` });
  await planDialog.getByRole('button', { name: '추가', exact: true }).click();
  await expect(planDialog).toHaveCount(0);
  await expect(planItem(page, '운동')).toBeVisible();

  // 3. 일일 할 일 3개 생성 → 날짜가 속한 주의 주간 계획에 자동 연결
  await page.getByRole('link', { name: '할 일', exact: true }).click();
  const daily = dailyPage(page);
  const form = daily.getByRole('form', { name: '할 일 추가' });
  for (const title of ['달리기', '스쿼트', '스트레칭']) {
    await daily.getByRole('button', { name: '할 일 추가' }).click();
    await expect(form.getByLabel('마감일')).toHaveValue(today);
    await expect(form.getByLabel('주간 목표')).toHaveValue('운동');
    await form.getByLabel('제목').fill(title);
    await form.getByRole('button', { name: '추가', exact: true }).click();
    await expect(form).toHaveCount(0);
    await expect(taskItem(page, title)).toBeVisible();
  }

  // 4~6. 칸반 보드에서 확인하고 1개를 done으로 드래그
  await page.getByRole('link', { name: '대시보드' }).click();
  await expect(column(page, 'todo').getByTestId('task-card')).toHaveCount(3);
  await dragCard(page, card(page, '달리기'), column(page, 'done'));
  await expect(column(page, 'done').getByText('달리기')).toBeVisible();
  await expect(card(page, '달리기')).toHaveAttribute('aria-busy', 'false');

  // 7. 주간 화면에서 진행률과 연결된 1년 목표 확인
  await page.getByRole('link', { name: '주간 계획' }).click();
  await expect(planItem(page, '운동').getByTestId('progress-value')).toHaveText('33%');
  await expect(planItem(page, '운동').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');
  await expect(planItem(page, '운동').getByTestId('plan-goal')).toContainText('건강한 몸');
  await expect(planItem(page, '운동').getByTestId('plan-counts')).toHaveText('완료 1 / 전체 3');
});

test('할 일 삭제: 취소하면 남고, 확인하면 삭제되어 진행률이 다시 계산된다', async ({ page, request }) => {
  const plan = await seed.plan(request, '독서', thisWeek.weekStart);
  await seed.task(request, { title: '1장 읽기', date: thisWeek.weekStart, status: 'done', weeklyPlanId: plan.id });
  await seed.task(request, { title: '2장 읽기', date: thisWeek.weekStart, weeklyPlanId: plan.id });

  await page.goto('/weekly');
  await expect(planItem(page, '독서').getByTestId('progress-value')).toHaveText('50%');

  await page.goto('/daily');
  await dailyPage(page).getByLabel('조회 날짜').fill(thisWeek.weekStart);
  await taskItem(page, '2장 읽기').getByRole('button', { name: '삭제' }).click();
  await answerDialog(page, '취소');
  await expect(taskItem(page, '2장 읽기')).toBeVisible();

  await taskItem(page, '2장 읽기').getByRole('button', { name: '삭제' }).click();
  await answerDialog(page, '삭제');
  await expect(taskItem(page, '2장 읽기')).toHaveCount(0);

  await page.getByRole('link', { name: '주간 계획' }).click();
  await expect(planItem(page, '독서').getByTestId('progress-value')).toHaveText('100%');
});

test('주간 계획을 삭제하면 할 일은 남고 같은 주의 다른 주간 계획으로 옮겨진다', async ({ page, request }) => {
  const plan = await seed.plan(request, '사이드 프로젝트', today);
  await seed.plan(request, '공부', today);
  await seed.task(request, { title: 'API 설계', date: today, weeklyPlanId: plan.id });

  await page.goto('/daily');
  await expect(taskItem(page, 'API 설계')).toContainText('사이드 프로젝트');

  await page.goto('/weekly');
  await planItem(page, '사이드 프로젝트').getByRole('button', { name: '삭제', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toContainText('같은 주의 다른 주간 계획으로 옮겨집니다');
  await answerDialog(page, '삭제');
  await expect(planItem(page, '사이드 프로젝트')).toHaveCount(0);

  await page.goto('/daily');
  await expect(taskItem(page, 'API 설계')).toContainText('공부');
});

test('1년 목표를 삭제하면 주간 계획은 남고 연결만 해제된다', async ({ page, request }) => {
  const goal = await seed.goal(request, '개발 실력', year);
  await seed.plan(request, '알고리즘', thisWeek.weekStart, goal.id);

  await page.goto('/goals');
  await goalsPage(page).getByTestId('goal-item').filter({ hasText: '개발 실력' }).getByRole('button', { name: '삭제' }).click();
  await answerDialog(page, '삭제');
  await expect(goalsPage(page).getByTestId('goal-item')).toHaveCount(0);

  await page.goto('/weekly');
  await expect(planItem(page, '알고리즘')).toBeVisible();
  await expect(planItem(page, '알고리즘')).toContainText('연결된 1년 목표 없음');
});

test('할 일의 날짜를 다음 주로 바꾸면 다음 주의 주간 계획으로 옮겨지고 진행률이 바뀐다', async ({ page, request }) => {
  const plan = await seed.plan(request, '운동', thisWeek.weekStart);
  await seed.plan(request, '다음 주 계획B', addDays(thisWeek.weekStart, 7));
  await seed.task(request, { title: '달리기', date: thisWeek.weekStart, status: 'done', weeklyPlanId: plan.id });
  await seed.task(request, { title: '수영', date: thisWeek.weekStart, weeklyPlanId: plan.id });
  const nextWeekDay = addDays(thisWeek.weekStart, 7);

  await page.goto('/daily');
  await dailyPage(page).getByLabel('조회 날짜').fill(thisWeek.weekStart);
  await taskItem(page, '수영').getByRole('button', { name: '수정' }).click();
  const form = dailyPage(page).getByRole('form', { name: '할 일 수정' });
  await expect(form.getByLabel('주간 목표')).toHaveValue('운동');
  await form.getByLabel('마감일').fill(nextWeekDay);
  await expect(form.getByLabel('주간 목표')).toHaveValue('다음 주 계획B');
  await form.getByRole('button', { name: '저장' }).click();
  await expect(taskItem(page, '수영')).toHaveCount(0);

  await dailyPage(page).getByLabel('조회 날짜').fill(nextWeekDay);
  await expect(taskItem(page, '수영')).toContainText('다음 주 계획B');

  await page.goto('/weekly');
  await expect(planItem(page, '운동').getByTestId('progress-value')).toHaveText('100%');
  await expect(planItem(page, '운동').getByTestId('plan-counts')).toHaveText('완료 1 / 전체 1');
  await expect(planItem(page, '다음 주 계획B')).toHaveCount(0); // 다른 주의 계획은 보이지 않는다
  await weeklyPage(page).getByTestId('week-overview').getByRole('button', { name: '다음 주' }).click();
  await expect(planItem(page, '다음 주 계획B').getByTestId('plan-counts')).toHaveText('완료 0 / 전체 1');
});

test('주간 계획의 주를 바꾸면 확인을 받고, 맞지 않는 할 일은 원래 주의 계획으로 옮겨진다', async ({ page, request }) => {
  const plan = await seed.plan(request, '운동', thisWeek.weekStart);
  await seed.task(request, { title: '달리기', date: thisWeek.weekStart, weeklyPlanId: plan.id });
  const nextWeekStart = addDays(thisWeek.weekStart, 7);

  await page.goto('/weekly');
  await planItem(page, '운동').getByRole('button', { name: '계획 설정' }).click();
  const item = weeklyPage(page).getByRole('dialog', { name: '주간 계획 수정' });
  await expect(item.getByLabel('계획 이름')).toHaveValue('운동');
  await item.getByLabel('주 선택 (날짜 하나)').fill(addDays(nextWeekStart, 2));
  await expect(item.getByTestId('week-range')).toHaveText(
    `${shortLabel(nextWeekStart)}(월) ~ ${shortLabel(addDays(nextWeekStart, 6))}(일)`,
  );
  await item.getByRole('button', { name: '저장' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('1개의 할 일이 새 주에 속하지 않습니다');
  await answerDialog(page, '연결 해제하고 저장');

  await expect(planItem(page, '운동')).toContainText(`${shortLabel(nextWeekStart)}(월)`);
  await expect(planItem(page, '운동').getByTestId('plan-counts')).toHaveText('연결된 할 일이 없습니다');
  // 원래 주에는 기본 계획이 만들어져 할 일이 그리로 옮겨진다
  const defaultTitle = `${shortLabel(thisWeek.weekStart)}~${shortLabel(thisWeek.weekEnd)} 주간 계획`;
  await weeklyPage(page).getByTestId('week-overview').getByRole('button', { name: '이전 주' }).click();
  await expect(planItem(page, defaultTitle).getByTestId('plan-task')).toContainText('달리기');
});

test('할 일 추가 창: 주간 목표는 마감일이 속한 주의 계획을 따라가고, 1년 목표는 같은 연도만 보인다', async ({ page, request }) => {
  await seed.plan(request, '이번 주 계획', today);
  await seed.plan(request, '다음 주 계획', addDays(today, 7));
  await seed.goal(request, '올해 목표', year);
  await seed.goal(request, '내년 목표', year + 1);

  await page.goto('/daily');
  await dailyPage(page).getByRole('button', { name: '할 일 추가' }).click();
  const form = dailyPage(page).getByRole('form', { name: '할 일 추가' });
  await expect(form.getByLabel('주간 목표')).toHaveValue('이번 주 계획');
  await form.getByLabel('마감일').fill(addDays(today, 7));
  await expect(form.getByLabel('주간 목표')).toHaveValue('다음 주 계획');
  await form.getByLabel('마감일').fill(addDays(today, 14));
  const w = weekOf(addDays(today, 14));
  await expect(form.getByLabel('주간 목표')).toHaveValue(`${shortLabel(w.weekStart)}~${shortLabel(w.weekEnd)} 주간 계획`);
  await expect(form.getByTestId('plan-hint')).toContainText('새로 만들어집니다');
  // Esc로 닫힌다
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);

  await page.goto('/weekly');
  await weeklyPage(page).getByRole('button', { name: '주간 계획 추가' }).click();
  const goalOptions = weeklyPage(page).getByRole('dialog').getByLabel('1년 목표').locator('option');
  await expect(goalOptions).toHaveText(['연결 안 함', `${year} 올해 목표`]);
});

test('빈 상태: 할 일·주간 계획이 없을 때와 진행률 0%', async ({ page, request }) => {
  await page.goto('/');
  for (const s of ['todo', 'doing', 'done'] as const) {
    await expect(column(page, s)).toContainText('카드 없음');
  }
  await page.goto('/daily');
  await expect(dailyPage(page)).toContainText('이 날짜에는 할 일이 없습니다');
  await page.goto('/weekly');
  await expect(weeklyPage(page)).toContainText('아직 주간 계획이 없습니다');
  await page.goto('/goals');
  await expect(goalsPage(page)).toContainText('아직 1년 목표가 없습니다');

  await seed.plan(request, '빈 계획', today);
  await page.goto('/weekly');
  await expect(planItem(page, '빈 계획').getByTestId('progress-value')).toHaveText('0%');
  await expect(planItem(page, '빈 계획').getByTestId('plan-counts')).toHaveText('연결된 할 일이 없습니다');
});

test('1년 목표 수정', async ({ page, request }) => {
  await seed.goal(request, '독서', year);
  await page.goto('/goals');
  const item = goalsPage(page).getByTestId('goal-item');
  await item.getByRole('button', { name: '수정' }).click();
  await item.getByLabel('목표').fill('독서 30권');
  await item.getByRole('button', { name: '저장' }).click();
  await expect(item).toContainText('독서 30권');
});

test('일일 → 주간 연동: 새 할 일은 날짜가 속한 주의 주간 계획에 들어간다', async ({ page, request }) => {
  await seed.plan(request, '운동', today);

  await page.goto('/daily');
  await dailyPage(page).getByRole('button', { name: '할 일 추가' }).click();
  const form = dailyPage(page).getByRole('form', { name: '할 일 추가' });
  await expect(form.getByLabel('주간 목표')).toHaveValue('운동');
  await form.getByLabel('제목').fill('달리기');
  await form.getByRole('button', { name: '추가', exact: true }).click();
  await expect(taskItem(page, '달리기')).toContainText('운동');

  await page.getByRole('link', { name: '주간 계획' }).click();
  await expect(planItem(page, '운동').getByTestId('plan-counts')).toHaveText('완료 0 / 전체 1');
  await expect(planItem(page, '운동').getByTestId('plan-task')).toContainText('달리기');
});

test('주간 → 일일 연동: 주간 계획 카드에서 할 일을 추가·수정·삭제하면 일일 화면에 반영된다', async ({ page, request }) => {
  await seed.plan(request, '운동', today);

  await page.goto('/weekly');
  const item = planItem(page, '운동');
  await item.getByRole('button', { name: '할 일 추가' }).click();
  const add = weeklyPage(page).getByRole('dialog', { name: '할 일 추가' });
  await expect(add.getByLabel('주간 목표')).toHaveValue('운동');
  await add.getByLabel('제목').fill('스쿼트');
  await add.getByLabel('우선순위').selectOption({ label: '높음' });
  await add.getByRole('button', { name: '추가', exact: true }).click();
  await expect(item.getByTestId('plan-task')).toHaveCount(1);
  await expect(item.getByTestId('plan-task')).toContainText('높음');
  await expect(item.getByTestId('plan-counts')).toHaveText('완료 0 / 전체 1');
  await expect(item.getByRole('button', { name: /연결 끊기/ })).toHaveCount(0);

  // 카드에서 바로 수정
  await item.getByRole('button', { name: '스쿼트 할 일 수정' }).click();
  const edit = weeklyPage(page).getByRole('dialog', { name: '할 일 수정' });
  await expect(edit.getByLabel('제목')).toHaveValue('스쿼트');
  await edit.getByLabel('제목').fill('런지');
  await edit.getByLabel('상태').selectOption('done');
  await edit.getByRole('button', { name: '저장' }).click();
  await expect(item.getByTestId('plan-task')).toContainText('런지');
  await expect(item.getByTestId('plan-counts')).toHaveText('완료 1 / 전체 1');

  await page.getByRole('link', { name: '할 일', exact: true }).click();
  await expect(taskItem(page, '런지')).toContainText('운동');

  // 카드에서 바로 삭제
  await page.getByRole('link', { name: '주간 계획' }).click();
  await item.getByRole('button', { name: '런지 할 일 삭제' }).click();
  await answerDialog(page, '삭제');
  await expect(item.getByTestId('plan-task')).toHaveCount(0);
  await expect(item.getByTestId('plan-counts')).toHaveText('연결된 할 일이 없습니다');
});

test('주간 화면 "이번 주 할 일": 그 주 날짜의 할 일이 요일별로 보이고, 계획이 없던 주는 기본 계획에 들어간다', async ({ page, request }) => {
  await seed.task(request, { title: '하체 운동', date: thisWeek.weekStart });
  await seed.task(request, { title: '다음 주 일', date: addDays(thisWeek.weekStart, 7) });

  await page.goto('/weekly');
  const overview = weeklyPage(page).getByTestId('week-overview');
  await expect(overview.getByTestId('overview-task')).toHaveText([/하체 운동/]);
  await expect(overview.getByTestId('overview-counts')).toHaveText('완료 0 / 전체 1');
  const defaultTitle = `${shortLabel(thisWeek.weekStart)}~${shortLabel(thisWeek.weekEnd)} 주간 계획`;
  await expect(overview.getByTestId('overview-task')).toContainText([defaultTitle]);
  await expect(planItem(page, defaultTitle).getByTestId('plan-counts')).toHaveText('완료 0 / 전체 1');

  await overview.getByRole('button', { name: '다음 주' }).click();
  await expect(overview.getByTestId('overview-task')).toHaveText([/다음 주 일/]);
});

test('할 일 추가 창: 제목·설명·우선순위·상태·마감일·주간 목표를 입력해 저장하고, 수정 창에서 바꾼다', async ({ page, request }) => {
  await seed.plan(request, '운동', today);

  await page.goto('/daily');
  const daily = dailyPage(page);
  await daily.getByRole('button', { name: '할 일 추가' }).click();
  const dialog = daily.getByRole('dialog', { name: '할 일 추가' });
  await expect(dialog.getByLabel('제목')).toBeFocused();
  await dialog.getByLabel('제목').fill('하체 운동');
  await dialog.getByLabel('설명').fill('스쿼트 5세트');
  await expect(dialog.getByLabel('우선순위').locator('option')).toHaveText(['높음', '보통', '낮음']);
  await dialog.getByLabel('우선순위').selectOption({ label: '높음' });
  await dialog.getByLabel('상태').selectOption('doing');
  await expect(dialog.getByLabel('마감일')).toHaveAttribute('type', 'date');
  await dialog.getByLabel('주간 목표').fill('헬스');
  await expect(dialog.getByTestId('plan-hint')).toContainText('"헬스" 주간 목표가 새로 만들어집니다');
  await dialog.getByRole('button', { name: '추가', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  const item = taskItem(page, '하체 운동');
  await expect(item.getByTestId('task-priority')).toHaveText('높음');
  await expect(item.getByTestId('task-description')).toHaveText('스쿼트 5세트');
  await expect(item).toContainText('doing');
  await expect(item).toContainText('헬스');

  // 수정 창: 기존 값이 채워져 있고, 주간 목표를 기존 계획으로 바꿀 수 있다
  await item.getByRole('button', { name: '수정' }).click();
  const edit = daily.getByRole('dialog', { name: '할 일 수정' });
  await expect(edit.getByLabel('설명')).toHaveValue('스쿼트 5세트');
  await expect(edit.getByLabel('주간 목표')).toHaveValue('헬스');
  await edit.getByLabel('우선순위').selectOption({ label: '낮음' });
  await edit.getByLabel('주간 목표').fill('운동');
  await edit.getByRole('button', { name: '저장' }).click();
  await expect(item.getByTestId('task-priority')).toHaveText('낮음');
  await expect(item).toContainText('운동');

  await page.getByRole('link', { name: '주간 계획' }).click();
  await expect(planItem(page, '운동').getByTestId('plan-task')).toContainText('하체 운동');
});

test('주간 계획 화면은 고른 주의 계획만 보여준다 (다른 주의 계획은 숨김)', async ({ page, request }) => {
  const nextWeekStart = addDays(thisWeek.weekStart, 7);
  await seed.plan(request, '이번 주 운동', today);
  await seed.plan(request, '다음 주 공부', nextWeekStart);
  await seed.plan(request, '다다음 주 여행', addDays(nextWeekStart, 7));

  await page.goto('/weekly');
  const weekly = weeklyPage(page);
  const overview = weekly.getByTestId('week-overview');
  await expect(weekly.getByTestId('plan-item')).toHaveText([/이번 주 운동/]);

  await overview.getByRole('button', { name: '다음 주' }).click();
  await expect(weekly.getByTestId('plan-item')).toHaveText([/다음 주 공부/]);
  // 새 계획은 고른 주로 기본 설정된다
  await weekly.getByRole('button', { name: '주간 계획 추가' }).click();
  const planDialog = weekly.getByRole('dialog', { name: '주간 계획 추가' });
  await expect(planDialog.getByTestId('week-range')).toHaveText(
    `${shortLabel(nextWeekStart)}(월) ~ ${shortLabel(addDays(nextWeekStart, 6))}(일)`,
  );
  await planDialog.getByLabel('계획 이름').fill('다음 주 독서');
  await planDialog.getByRole('button', { name: '추가', exact: true }).click();
  await expect(weekly.getByTestId('plan-item')).toHaveText([/다음 주 공부/, /다음 주 독서/]);

  await overview.getByRole('button', { name: '다음 주' }).click();
  await expect(weekly.getByTestId('plan-item')).toHaveText([/다다음 주 여행/]);
  await overview.getByRole('button', { name: '다음 주' }).click();
  await expect(weekly).toContainText('이 주에는 아직 주간 계획이 없습니다');
});

test('주간 계획 카드의 "수정"은 그 계획의 할 일을 할 일 창으로 수정한다 (여러 개면 골라서)', async ({ page, request }) => {
  const plan = await seed.plan(request, '운동', thisWeek.weekStart);
  await seed.task(request, { title: '달리기', date: thisWeek.weekStart, weeklyPlanId: plan.id });
  await seed.task(request, { title: '수영', date: addDays(thisWeek.weekStart, 1), weeklyPlanId: plan.id });
  await seed.plan(request, '빈 계획', thisWeek.weekStart);

  await page.goto('/weekly');
  await planItem(page, '운동').getByRole('button', { name: '수정', exact: true }).click();
  const dialog = weeklyPage(page).getByRole('dialog', { name: '할 일 수정' });
  // 계획 이름이 아니라 할 일(제목·설명·상태 등)을 고치는 창이다
  await expect(dialog.getByLabel('계획 이름')).toHaveCount(0);
  await expect(dialog.getByLabel('제목')).toHaveValue('달리기');

  await dialog.getByLabel('수정할 할 일').selectOption({ label: `${shortLabel(addDays(thisWeek.weekStart, 1))} 수영` });
  await expect(dialog.getByLabel('제목')).toHaveValue('수영');
  await dialog.getByLabel('제목').fill('자유형 1km');
  await dialog.getByLabel('설명').fill('인터벌');
  await dialog.getByLabel('상태').selectOption('doing');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog).toHaveCount(0);

  const item = planItem(page, '운동');
  await expect(item.getByTestId('plan-task')).toHaveText([/달리기/, /자유형 1km/]);
  await expect(item.getByTestId('plan-task').filter({ hasText: '자유형 1km' })).toContainText('doing');
  await expect(item).toContainText('운동'); // 계획 이름은 그대로

  // 할 일이 없는 계획의 "수정"은 그 계획으로 할 일 추가 창을 연다
  await planItem(page, '빈 계획').getByRole('button', { name: '수정', exact: true }).click();
  const add = weeklyPage(page).getByRole('dialog', { name: '할 일 추가' });
  await expect(add.getByLabel('주간 목표')).toHaveValue('빈 계획');
});
