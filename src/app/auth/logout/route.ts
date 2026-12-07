import { SESSION_COOKIE } from '@/lib/sessionToken';
import { deleteSessionOf, expiredCookieHeader } from '@/lib/auth';
import { connectDb } from '@/lib/db';
import { redirectTo } from '@/lib/redirect';

/**
 * 로그아웃: DB의 세션 문서를 지우고 세션 쿠키를 만료시킨 뒤 /login으로 보낸다.
 * 쿠키만 지우는 것이 아니라 서버 세션도 없애므로, 같은 토큰은 더 이상 쓸 수 없다.
 * DB에 연결할 수 없으면 세션을 지웠다고 할 수 없으므로 503을 돌려준다.
 */
export async function POST(req: Request) {
  try {
    await connectDb();
    await deleteSessionOf(req);
  } catch (err) {
    console.error(err);
    return Response.json({ error: '세션을 삭제하지 못했습니다. 잠시 후 다시 시도하세요.' }, { status: 503 });
  }
  return redirectTo(req, '/login', [expiredCookieHeader(req, SESSION_COOKIE)], 303);
}
