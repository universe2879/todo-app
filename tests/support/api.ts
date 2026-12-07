import mongoose, { type Types } from 'mongoose';
import { afterAll, beforeEach } from 'vitest';
import { connectDb, disconnectDb } from '@/lib/db';
import type { RequestUser } from '@/lib/requestUser';
import { SESSION_COOKIE, hashSessionToken, newSessionToken } from '@/lib/sessionToken';
import { Session } from '@/models/Session';
import { User } from '@/models/User';

let sessionCookie: string | null = null;
let loggedIn: RequestUser | null = null;

/** setupCleanDb()가 로그인한 기본 사용자. 모델을 직접 써서 그 사용자의 데이터를 준비할 때 runAsUser와 함께 쓴다. */
export function testUser(): RequestUser {
  if (!loggedIn) throw new Error('setupCleanDb()가 먼저 실행되어야 합니다');
  return loggedIn;
}

/** 이후 call()이 보낼 세션 쿠키. null이면 로그인하지 않은 요청. */
export function useSession(cookie: string | null) {
  sessionCookie = cookie;
}

let nextGithubId = 1000;

/** 사용자에게 세션을 하나 만들고, 그 세션 쿠키(`이름=값`)를 돌려준다. */
export async function createSessionCookie(userId: Types.ObjectId) {
  const token = newSessionToken();
  await Session.create({
    token_hash: hashSessionToken(token),
    user_id: userId,
    expires_at: new Date(Date.now() + 60 * 60 * 1000),
  });
  return `${SESSION_COOKIE}=${token}`;
}

/** GitHub 사용자와 세션을 DB에 직접 만들고, 사용자와 세션 쿠키를 돌려준다. */
export async function createLogin(username: string) {
  const user = await User.create({ github_id: nextGithubId++, username, avatar_url: `https://avatars.test/${username}` });
  return { user, cookie: await createSessionCookie(user._id) };
}

/** API 테스트 공통: 매 테스트 전에 DB를 비우고 기본 사용자로 로그인한다. 끝나면 연결을 닫는다. */
export function setupCleanDb() {
  beforeEach(async () => {
    await connectDb();
    await mongoose.connection.db!.dropDatabase();
    const { user, cookie } = await createLogin('tester');
    loggedIn = { id: user._id, username: user.username, avatar_url: user.avatar_url };
    useSession(cookie);
  });
  afterAll(async () => {
    await disconnectDb();
  });
}

type Handler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
type CollectionHandler = (req: Request) => Promise<Response>;

const BASE = 'http://test.local';

function request(method: string, path: string, body?: unknown): Request {
  const headers = new Headers();
  if (body !== undefined) headers.set('content-type', 'application/json');
  if (sessionCookie) headers.set('cookie', sessionCookie);
  return new Request(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

export async function call(
  handler: CollectionHandler | Handler,
  method: string,
  path: string,
  body?: unknown,
  id?: string,
): Promise<{ status: number; json: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any -- 테스트에서 응답 JSON을 자유롭게 검사
  const res = await (handler as Handler)(request(method, path, body), {
    params: Promise.resolve({ id: id ?? '' }),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
