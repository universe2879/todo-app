import { AsyncLocalStorage } from 'node:async_hooks';
import type { Types } from 'mongoose';

/** 요청을 보낸 로그인 사용자. API 핸들러(`handle()`)가 요청마다 정한다. */
export type RequestUser = { id: Types.ObjectId; username: string; avatar_url: string };

const SYSTEM = Symbol('system');
type Scope = RequestUser | typeof SYSTEM;

// 프로세스에 하나만 둔다. 개발 서버 핫리로드로 이 모듈이 다시 로드돼도, 캐시된 모델의 플러그인과
// 라우트가 같은 저장소를 보게 한다 (db.ts의 연결 캐시와 같은 방식).
const g = globalThis as typeof globalThis & { __requestUserStorage?: AsyncLocalStorage<Scope> };
const storage = (g.__requestUserStorage ??= new AsyncLocalStorage<Scope>());

/** fn 안에서 실행되는 모든 DB 작업은 이 사용자의 데이터로 한정된다 (models/ownedByUser.ts). */
// fn이 Mongoose 쿼리(thenable)를 돌려줘도 컨텍스트 안에서 실행되도록 안에서 await한다.
export function runAsUser<T>(user: RequestUser, fn: () => PromiseLike<T>): Promise<T> {
  return storage.run(user, async () => await fn());
}

/** 모든 사용자의 데이터를 다루는 작업(마이그레이션·시드·테스트 준비). 요청 처리에서는 쓰지 않는다. */
export function runAsSystem<T>(fn: () => PromiseLike<T>): Promise<T> {
  return storage.run(SYSTEM, async () => await fn());
}

export function currentUser(): RequestUser | undefined {
  const scope = storage.getStore();
  return scope === SYSTEM ? undefined : scope;
}

/** 지금 DB 작업의 범위. 'none'이면 어떤 컨텍스트도 없다 (ownedByUser는 거부한다). */
export function currentScope(): { kind: 'user'; user: RequestUser } | { kind: 'system' } | { kind: 'none' } {
  const scope = storage.getStore();
  if (scope === undefined) return { kind: 'none' };
  return scope === SYSTEM ? { kind: 'system' } : { kind: 'user', user: scope };
}
