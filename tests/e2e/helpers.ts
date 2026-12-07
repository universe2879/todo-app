import { expect, test as base, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import mongoose from 'mongoose';
import { SESSION_COOKIE, hashSessionToken, newSessionToken } from '../../src/lib/sessionToken';

export { expect };
export { addDays, todayLocal, weekOf, shortLabel } from '../../src/lib/date';

const E2E_DB = `mongodb://127.0.0.1:${process.env.E2E_MONGO_PORT ?? 27999}/todo_e2e`;

export const E2E_USER = { github_id: 4242, username: 'e2e-user', avatar_url: '' };

/** E2E 전용 DB에 잠깐 연결해 fn을 실행한다. */
export async function withDb<T>(fn: (db: mongoose.Connection) => Promise<T>): Promise<T> {
  const conn = await mongoose.createConnection(E2E_DB).asPromise();
  try {
    return await fn(conn);
  } finally {
    await conn.close();
  }
}

/**
 * 매 테스트 전에 E2E 전용 DB를 비우고, GitHub 로그인을 거친 것처럼 사용자·세션을 DB에 직접 만들어
 * 브라우저에 세션 쿠키를 넣는다 (실제 GitHub는 호출하지 않는다).
 * request는 브라우저와 쿠키를 함께 쓰도록 page의 컨텍스트 것을 쓴다.
 * 로그인하지 않은 상태가 필요하면 context.clearCookies()를 부른다.
 */
export const test = base.extend<{ cleanDb: void }>({
  cleanDb: [
    async ({ context, baseURL }, use) => {
      const token = newSessionToken();
      await withDb(async (db) => {
        await db.dropDatabase();
        const { insertedId } = await db.collection('users').insertOne({ ...E2E_USER, createdAt: new Date(), updatedAt: new Date() });
        await db.collection('sessions').insertOne({
          token_hash: hashSessionToken(token),
          user_id: insertedId,
          expires_at: new Date(Date.now() + 60 * 60 * 1000),
        });
      });
      await context.addCookies([{ name: SESSION_COOKIE, value: token, url: baseURL!, httpOnly: true, sameSite: 'Lax' }]);
      await use();
    },
    { auto: true },
  ],
  request: async ({ context }, provide) => {
    await provide(context.request);
  },
});

type Json = Record<string, unknown>;

async function post(request: APIRequestContext, path: string, data: Json) {
  const res = await request.post(path, { data });
  expect(res.status(), `${path} ${await res.text()}`).toBe(201);
  return res.json();
}

export const seed = {
  goal: (request: APIRequestContext, title: string, year: number) => post(request, '/api/year-goals', { title, year }),
  plan: (request: APIRequestContext, title: string, date: string, yearGoalId: string | null = null) =>
    post(request, '/api/weekly-plans', { title, date, yearGoalId }),
  task: (request: APIRequestContext, data: Json) => post(request, '/api/tasks', data),
};

export function column(page: Page, status: 'todo' | 'doing' | 'done'): Locator {
  return page.getByTestId(`column-${status}`);
}

export function card(page: Page, title: string): Locator {
  return page.getByTestId('task-card').filter({ hasText: title });
}

/** dnd-kit 포인터 센서가 반응하도록 마우스를 여러 단계로 움직여 끌어다 놓는다. */
export async function dragCard(page: Page, cardLocator: Locator, target: Locator) {
  const from = await cardLocator.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error('드래그 대상의 위치를 찾지 못했습니다');
  const sx = from.x + from.width / 2;
  const sy = from.y + from.height / 2;
  const tx = to.x + to.width / 2;
  const ty = to.y + Math.min(to.height / 2, 120);
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 10, sy + 10, { steps: 5 });
  await page.mouse.move(tx, ty, { steps: 15 });
  await page.mouse.up();
}

/** 확인 대화상자의 버튼을 누른다. */
export async function answerDialog(page: Page, button: string | RegExp) {
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: button }).click();
  await expect(dialog).toBeHidden();
}
