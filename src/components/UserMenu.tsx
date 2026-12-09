'use client';

import { useEffect, useState } from 'react';

type Me = { username: string; avatar_url: string };

/** 로그인한 GitHub 사용자와 로그아웃 버튼. */
export default function UserMenu() {
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    let alive = true;
    // api()를 쓰지 않는다: 401이어도 여기서는 이동하지 않고 표시만 생략한다 (이동은 각 화면의 데이터 요청이 맡는다)
    fetch('/api/me', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<Me>) : null))
      .then((data) => alive && setMe(data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div data-testid="user-menu" className="ml-auto flex items-center gap-2 md:mt-auto md:ml-0 md:flex-col md:items-stretch md:gap-1 md:border-t md:border-hairline md:pt-3">
      {me && (
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink md:px-3 md:py-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- 외부(GitHub) 아바타라 next/image 도메인 설정 없이 표시 */}
          {me.avatar_url && <img src={me.avatar_url} alt="" width={24} height={24} className="h-6 w-6 rounded-full" />}
          <span data-testid="username" className="truncate">
            {me.username}
          </span>
        </span>
      )}
      {/* 폼 POST → 서버가 세션을 지우고 303으로 /login에 보낸다 (전체 새로고침이라 숨겨진 화면 상태도 사라진다).
          넓은 화면에서는 왼쪽 아래 Next 개발 표시(N)에 가리지 않도록 그 오른쪽에 둔다. */}
      <form action="/auth/logout" method="post" className="md:pl-10">
        <button type="submit" className="w-full rounded-sm px-3 py-2 text-left text-sm text-muted hover:bg-surface-soft hover:text-ink">
          로그아웃
        </button>
      </form>
    </div>
  );
}
