import { timingSafeEqual } from 'node:crypto';
import { appOrigin, cookieHeader, expiredCookieHeader } from './auth';

// GitHub OAuth App 연동 (docs/GITHUB_OAUTH.md). CLIENT_ID/SECRET은 환경 변수에서만 읽는다.

export const OAUTH_STATE_COOKIE = 'gh_oauth_state';
const STATE_COOKIE_PATH = '/auth/github';
const STATE_MAX_AGE_SECONDS = 10 * 60;

export type GitHubConfig = { clientId: string; clientSecret: string; redirectUri: string };

/** 환경 변수가 없으면 null (로그인 화면에 설정 안내를 띄운다). */
export function githubConfig(req: Request): GitHubConfig | null {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri: `${appOrigin(req)}/auth/github/callback` };
}

export function authorizeUrl(cfg: GitHubConfig, state: string): string {
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', cfg.redirectUri);
  url.searchParams.set('scope', 'read:user');
  url.searchParams.set('state', state);
  return url.toString();
}

export const stateCookie = (req: Request, state: string) =>
  cookieHeader(req, OAUTH_STATE_COOKIE, state, { maxAge: STATE_MAX_AGE_SECONDS, path: STATE_COOKIE_PATH });
export const expiredStateCookie = (req: Request) => expiredCookieHeader(req, OAUTH_STATE_COOKIE, STATE_COOKIE_PATH);

/** 콜백의 state가 로그인 시작 때 쿠키에 넣은 값과 같은지 (CSRF 방지). */
export function stateMatches(expected: string | null, actual: string | null): boolean {
  if (!expected || !actual) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}

export class GitHubError extends Error {}

/** 인가 코드를 액세스 토큰으로 바꾼다. */
export async function exchangeCode(cfg: GitHubConfig, code: string): Promise<string> {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code,
      redirect_uri: cfg.redirectUri,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!res.ok || !data.access_token) {
    throw new GitHubError(`토큰 교환 실패: ${data.error ?? res.status}`);
  }
  return data.access_token;
}

export type GitHubProfile = { id: number; login: string; avatar_url: string };

export async function fetchProfile(accessToken: string): Promise<GitHubProfile> {
  const res = await fetch('https://api.github.com/user', {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${accessToken}`,
      'user-agent': 'todo-app',
      'x-github-api-version': '2022-11-28',
    },
  });
  if (!res.ok) throw new GitHubError(`사용자 정보 조회 실패: ${res.status}`);
  const data = (await res.json()) as Partial<GitHubProfile>;
  if (typeof data.id !== 'number' || typeof data.login !== 'string') {
    throw new GitHubError('사용자 정보 형식이 올바르지 않습니다');
  }
  return { id: data.id, login: data.login, avatar_url: data.avatar_url ?? '' };
}
