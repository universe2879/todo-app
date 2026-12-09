import { Suspense } from 'react';
import LoginError from '@/components/LoginError';

export default function LoginPage() {
  return (
    <section data-testid="login-page" className="mx-auto mt-16 max-w-sm rounded-md border border-hairline bg-canvas p-8 text-center shadow-float">
      <h1 className="text-[22px] font-semibold tracking-tight">할 일 관리</h1>
      <p className="mt-2 text-sm text-muted">GitHub 계정으로 로그인하면 내 할 일만 볼 수 있습니다.</p>
      <Suspense fallback={null}>
        <LoginError />
      </Suspense>
      {/* 서버 리다이렉트로 GitHub에 가야 하므로 <Link>가 아닌 <a>를 쓴다 (프리페치 방지) */}
      <a
        href="/auth/github"
        className="btn-primary mt-6 h-12 w-full text-base"
      >
        GitHub로 로그인
      </a>
    </section>
  );
}
