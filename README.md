# 할 일 관리 앱

할 일(일일) → 주간 계획 → 1년 목표를 연결하고, 칸반 보드에서 카드를 끌어 상태를 바꾸면 주간 진행률이 자동으로 반영되는 개인용 웹 앱입니다.

- 요구사항: [docs/PRD.md](docs/PRD.md)
- 구현 계획: [docs/PLAN.md](docs/PLAN.md)
- 실행·구조·설계 원칙: [docs/CLAUDE.md](docs/CLAUDE.md)
- GitHub 로그인 설정: [docs/GITHUB_OAUTH.md](docs/GITHUB_OAUTH.md)

## 빠른 시작

```bash
npm install
cp .env.example .env.local   # MONGODB_URI, GITHUB_CLIENT_ID/SECRET 설정
npm run db:memory    # 다른 터미널에서 계속 실행 (MongoDB가 이미 있으면 생략)
npm run dev          # http://localhost:3000 → GitHub로 로그인
npm run db:seed -- --owner <GitHub username>      # 예시 데이터 (선택, 로그인 후)
npm run db:migrate -- --owner <GitHub username>   # 로그인 도입 전 데이터를 내 것으로 (선택)
```

GitHub OAuth로 로그인하며, 사용자마다 자기 데이터만 보고 고칠 수 있습니다.
