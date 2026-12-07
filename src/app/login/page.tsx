import { Suspense } from 'react';
import LoginError from '@/components/LoginError';

export default function LoginPage() {
  return (
    <section data-testid="login-page" className="mx-auto mt-16 max-w-sm rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
      <h1 className="text-xl font-bold">할 일 관리</h1>
      <p className="mt-2 text-sm text-slate-600">GitHub 계정으로 로그인하면 내 할 일만 볼 수 있습니다.</p>
      <Suspense fallback={null}>
        <LoginError />
      </Suspense>
      {/* 서버 리다이렉트로 GitHub에 가야 하므로 <Link>가 아닌 <a>를 쓴다 (프리페치 방지) */}
      <a
        href="/auth/github"
        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
      >
        GitHub로 로그인
      </a>
    </section>
  );
}
