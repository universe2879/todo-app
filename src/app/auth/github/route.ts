import { randomBytes } from 'node:crypto';
import { authorizeUrl, githubConfig, stateCookie } from '@/lib/github';
import { redirectTo } from '@/lib/redirect';

/** 로그인 시작: state를 쿠키에 넣고 GitHub 인가 화면으로 보낸다. */
export async function GET(req: Request) {
  // APP_URL이 있으면 req.url을 읽지 않으므로, 빌드 때 정적으로 굳지 않게 요청 시점 실행을 보장한다
  void req.signal;
  const cfg = githubConfig(req);
  if (!cfg) return redirectTo(req, '/login?error=config');
  const state = randomBytes(16).toString('base64url');
  return redirectTo(req, authorizeUrl(cfg, state), [stateCookie(req, state)]);
}
