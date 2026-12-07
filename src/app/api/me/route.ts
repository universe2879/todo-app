import { handle } from '@/lib/http';
import { currentUser } from '@/lib/requestUser';

/** 로그인한 사용자 (화면 상단 표시용). 로그인하지 않았으면 401. */
export async function GET(req: Request) {
  return handle(req, async () => {
    const user = currentUser()!; // handle()이 로그인 사용자 컨텍스트에서만 실행한다
    return { id: String(user.id), username: user.username, avatar_url: user.avatar_url };
  });
}
