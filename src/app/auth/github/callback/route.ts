import { createSession, readCookie } from '@/lib/auth';
import { connectDb } from '@/lib/db';
import {
  OAUTH_STATE_COOKIE,
  exchangeCode,
  expiredStateCookie,
  fetchProfile,
  githubConfig,
  GitHubError,
  stateMatches,
} from '@/lib/github';
import { redirectTo } from '@/lib/redirect';
import { User } from '@/models/User';

/**
 * GitHub가 돌려보낸 콜백: state 확인 → 코드를 토큰으로 교환 → 사용자 정보 조회
 * → User 저장(github_id 기준 upsert, username·avatar_url 갱신) → 세션 쿠키를 주고 / 로 보낸다.
 * 실패하면 로그인하지 않고 /login?error=… 로 보낸다. state 쿠키는 결과와 상관없이 지운다.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const clearState = expiredStateCookie(req);
  const fail = (reason: string) => redirectTo(req, `/login?error=${reason}`, [clearState]);

  const cfg = githubConfig(req);
  if (!cfg) return fail('config');
  if (url.searchParams.get('error')) return fail('denied'); // 사용자가 GitHub에서 거부
  if (!stateMatches(readCookie(req, OAUTH_STATE_COOKIE), url.searchParams.get('state'))) return fail('state');
  const code = url.searchParams.get('code');
  if (!code) return fail('state');

  try {
    const profile = await fetchProfile(await exchangeCode(cfg, code));
    await connectDb();
    const user = await User.findOneAndUpdate(
      { github_id: profile.id },
      { $set: { username: profile.login, avatar_url: profile.avatar_url } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
    const sessionCookie = await createSession(req, user._id);
    return redirectTo(req, '/', [clearState, sessionCookie]);
  } catch (err) {
    if (err instanceof GitHubError) {
      console.error(err.message);
      return fail('github');
    }
    console.error(err);
    return fail('server');
  }
}
