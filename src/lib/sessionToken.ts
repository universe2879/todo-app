import { createHash, randomBytes } from 'node:crypto';

// 세션 토큰 생성·해시. 모델에 의존하지 않아 E2E 준비 코드(tests/e2e/helpers.ts)도 함께 쓴다.

export const SESSION_COOKIE = 'todo_session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30일

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
