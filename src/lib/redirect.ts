import { appOrigin } from './auth';

/**
 * 리다이렉트 응답. location이 '/'로 시작하면 앱 주소 기준으로 바꾼다.
 * Response.redirect()는 헤더를 바꿀 수 없어 Set-Cookie를 붙이려고 직접 만든다.
 * 303: POST(로그아웃) 뒤에도 브라우저가 GET으로 이동한다.
 */
export function redirectTo(req: Request, location: string, cookies: string[] = [], status = 302): Response {
  const headers = new Headers({
    location: location.startsWith('/') ? appOrigin(req) + location : location,
    'cache-control': 'no-store',
  });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status, headers });
}
