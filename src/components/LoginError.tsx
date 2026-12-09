'use client';

import { useSearchParams } from 'next/navigation';

const MESSAGES: Record<string, string> = {
  config: 'GitHub 로그인이 설정되지 않았습니다. GITHUB_CLIENT_ID와 GITHUB_CLIENT_SECRET을 확인하세요.',
  state: '로그인 요청이 만료되었거나 올바르지 않습니다. 다시 시도하세요.',
  denied: 'GitHub에서 로그인을 취소했습니다.',
  github: 'GitHub와 통신하지 못했습니다. 잠시 후 다시 시도하세요.',
  server: '로그인 처리 중 서버 오류가 발생했습니다. 데이터베이스 연결을 확인하세요.',
};

/** /login?error=… 의 사유를 보여준다. */
export default function LoginError() {
  const code = useSearchParams().get('error');
  if (!code) return null;
  return (
    <p role="alert" className="mt-4 rounded-sm border border-hairline bg-surface-soft px-4 py-3 text-left text-sm text-error">
      {MESSAGES[code] ?? '로그인하지 못했습니다. 다시 시도하세요.'}
    </p>
  );
}
