'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import UserMenu from './UserMenu';

const LINKS = [
  { href: '/', label: '대시보드', icon: '▦' },
  { href: '/daily', label: '할 일', icon: '☑' },
  { href: '/weekly', label: '주간 계획', icon: '▤' },
  { href: '/goals', label: '1년 목표', icon: '◎' },
] as const;

/** 왼쪽 사이드바 메뉴. 좁은 화면에서는 위쪽 가로 메뉴로 바뀐다. */
export default function Nav() {
  const pathname = usePathname();
  const loginPage = pathname === '/login';
  return (
    <aside className="border-b border-hairline bg-canvas md:sticky md:top-0 md:h-screen md:w-56 md:shrink-0 md:border-r md:border-b-0">
      <nav aria-label="주 메뉴" className="flex items-center gap-1 px-4 py-3 md:h-full md:flex-col md:items-stretch md:px-3 md:py-5">
        <span className="mr-4 font-bold tracking-tight text-primary md:mr-0 md:mb-6 md:px-3 md:text-xl">할 일 관리</span>
        {!loginPage && LINKS.map((l) => {
          const active = pathname === l.href;
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-2 rounded-sm px-3 py-2.5 text-sm ${
                active ? 'bg-surface-strong font-semibold text-ink' : 'font-medium text-muted hover:bg-surface-soft hover:text-ink'
              }`}
            >
              <span aria-hidden className="hidden w-4 text-center md:inline">
                {l.icon}
              </span>
              {l.label}
            </Link>
          );
        })}
        {!loginPage && <UserMenu />}
      </nav>
    </aside>
  );
}
