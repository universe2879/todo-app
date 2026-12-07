'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { todayLocal } from './date';
import type { ApiError } from './types';

/** API가 2xx가 아닌 응답을 주면 던지는 오류. status와 본문을 그대로 담는다. */
export class ApiFailure extends Error {
  constructor(
    public status: number,
    public body: ApiError,
  ) {
    super(body.error);
  }
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init?.method ?? 'GET',
      headers: init?.body === undefined ? undefined : { 'content-type': 'application/json' },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiFailure(0, { error: '서버에 연결할 수 없습니다' });
  }
  // 세션이 없거나 만료됨: 로그인 화면으로 보낸다 (화면 접근은 proxy가 쿠키만 보고 허용하므로).
  // 전체 새로고침으로 이동해 숨겨진 채 남아 있는 이전 화면(Activity)의 데이터도 함께 버린다.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 위 이유로 라우터 이동이 아닌 전체 이동
  if (res.status === 401) window.location.href = '/login';
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({ error: `요청 실패 (${res.status})` }));
  if (!res.ok) throw new ApiFailure(res.status, data as ApiError);
  return data as T;
}

/**
 * PATCH를 보내고, 상위 기간 변경으로 하위 항목의 연결이 깨진다는 409를 받으면
 * 확인을 받은 뒤 ?unlinkMismatched=true로 다시 보낸다. 취소하면 오류를 던진다 (PLAN 가정 2).
 */
export async function patchConfirmingUnlink(
  path: string,
  body: unknown,
  confirm: (message: string, confirmLabel?: string) => Promise<boolean>,
  describe: (mismatchedCount: number) => string,
): Promise<void> {
  try {
    await api(path, { method: 'PATCH', body });
  } catch (e) {
    if (!(e instanceof ApiFailure && e.status === 409)) throw e;
    const ok = await confirm(describe(e.body.mismatchedCount ?? 0), '연결 해제하고 저장');
    if (!ok) throw new Error('저장을 취소했습니다');
    await api(`${path}?unlinkMismatched=true`, { method: 'PATCH', body });
  }
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다';
}

const noop = () => () => {};

/**
 * 사용자 기기의 로컬 날짜 (PRD §5.1). 서버 렌더링·프리렌더 중에는 null이라
 * 빌드 시점 날짜가 화면에 박히지 않는다.
 */
export function useToday(): string | null {
  return useSyncExternalStore(noop, todayLocal, () => null);
}

/**
 * GET 데이터를 불러오고, reload()로 다시 불러온다.
 * 페이지가 다시 보일 때(Activity) effect가 다시 실행되어 최신 값을 가져온다.
 */
export function useApiData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    api<T>(path)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, reload, setData };
}
