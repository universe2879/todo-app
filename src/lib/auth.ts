import type { Types } from 'mongoose';
import { Session } from '../models/Session';
import { User } from '../models/User';
import type { RequestUser } from './requestUser';
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, hashSessionToken, newSessionToken } from './sessionToken';

// 서버 전용: 세션 만들기·찾기·지우기와 쿠키 헤더 만들기. 연결(connectDb)은 호출하는 쪽에서 한다.

/** Cookie 요청 헤더에서 이름이 name인 값. 없으면 null. */
export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** 앱의 공개 주소. APP_URL이 있으면 그것(프록시 뒤 배포), 없으면 요청 주소의 origin. */
export function appOrigin(req: Request): string {
  return (process.env.APP_URL ?? new URL(req.url).origin).replace(/\/+$/, '');
}

type CookieOptions = { maxAge: number; path?: string };

/** HTTPS로 서비스하는지: APP_URL, 요청 주소, 또는 TLS를 끝내는 프록시의 x-forwarded-proto로 판단한다. */
function servedOverHttps(req: Request): boolean {
  return (
    appOrigin(req).startsWith('https:') ||
    new URL(req.url).protocol === 'https:' ||
    req.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https'
  );
}

/** httpOnly·SameSite=Lax 쿠키. HTTPS로 서비스할 때는 Secure를 붙인다. */
export function cookieHeader(req: Request, name: string, value: string, { maxAge, path = '/' }: CookieOptions) {
  const secure = servedOverHttps(req) ? '; Secure' : '';
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

export function expiredCookieHeader(req: Request, name: string, path = '/') {
  return cookieHeader(req, name, '', { maxAge: 0, path });
}

/** 새 세션을 DB에 만들고, 브라우저에 줄 Set-Cookie 값을 돌려준다. */
export async function createSession(req: Request, userId: Types.ObjectId): Promise<string> {
  const token = newSessionToken();
  await Session.create({
    token_hash: hashSessionToken(token),
    user_id: userId,
    expires_at: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000),
  });
  return cookieHeader(req, SESSION_COOKIE, token, { maxAge: SESSION_MAX_AGE_SECONDS });
}

/** 요청의 세션 쿠키로 로그인 사용자를 찾는다. 쿠키가 없거나, 세션이 없거나 만료됐으면 null. */
export async function userFromRequest(req: Request): Promise<RequestUser | null> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const session = await Session.findOne({ token_hash: hashSessionToken(token), expires_at: { $gt: new Date() } });
  if (!session) return null;
  const user = await User.findById(session.user_id);
  if (!user) return null;
  return { id: user._id, username: user.username, avatar_url: user.avatar_url ?? '' };
}

/** 요청의 세션을 DB에서 지운다 (로그아웃). 지운 세션이 있었는지 돌려준다. */
export async function deleteSessionOf(req: Request): Promise<boolean> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return false;
  const res = await Session.deleteOne({ token_hash: hashSessionToken(token) });
  return res.deletedCount > 0;
}
