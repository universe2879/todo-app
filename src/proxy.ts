import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from './lib/sessionToken';

// 화면 접근 제어 (낙관적 검사): 세션 쿠키가 없으면 /login으로 보낸다.
// 세션이 실제로 유효한지는 API(handle())가 DB로 확인해 401을 주고, 화면은 401을 받으면 /login으로 간다.

export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
  // 화면 경로만. API(/api, 401로 응답), 로그인 흐름(/auth, /login), 정적 파일은 제외한다.
  matcher: ['/((?!api/|auth/|login$|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)'],
};
