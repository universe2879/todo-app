# 할 일 관리 앱: 작업 안내

기준 문서: `docs/PRD.md`(요구사항), `docs/PLAN.md`(구현 계획). Next.js 16 App Router + TypeScript, API는 Route Handlers, DB는 MongoDB(Mongoose).

> 이 Next.js 버전은 이전 버전과 API가 다르다. 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다 (루트 `AGENTS.md` 참고).
> `cacheComponents`가 켜져 있다. 이전 페이지는 언마운트되지 않고 숨겨진 채(Activity) DOM에 남는다. E2E 선택자는 페이지 영역(`data-testid="*-page"`) 안으로 한정한다.

## 실행

```bash
npm install
cp .env.example .env.local          # MONGODB_URI, GITHUB_CLIENT_ID/SECRET 설정 (docs/GITHUB_OAUTH.md)
npm run db:memory                   # (MongoDB가 없을 때) 로컬 DB 실행. 데이터는 .mongo-data/에 남는다
npm run db:seed -- --owner <login>  # 예시 데이터 (할 일·계획·목표를 비우고 다시 넣는다. 사용자·세션은 남긴다)
npm run db:migrate -- --owner <login> # 주인 없는 기존 데이터에 user_id 지정
npm run dev                         # http://localhost:3000
```

Docker가 있다면 `docker run -d -p 27017:27017 mongo:7`로 실행해도 된다. DB에 연결할 수 없으면 API는 503과 안내 메시지를 반환한다.

## 검사 명령

| 명령 | 내용 |
|---|---|
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run test` | Vitest: 단위(`tests/unit`) + API 통합(`tests/api`). 메모리 MongoDB를 쓰고, 테스트 파일마다 DB가 따로다 |
| `npm run build` | 프로덕션 빌드 |
| `npm run test:e2e` | Playwright: 빌드 후 `scripts/e2e-server.ts`가 메모리 MongoDB(포트 27999)와 `next start -p 3100`을 띄운다. 테스트마다 DB를 비우고 사용자·세션을 DB에 직접 만들어 로그인 쿠키를 넣는다 |

테스트는 개발용 DB(`MONGODB_URI`)를 건드리지 않는다.

## 구조

- `src/lib/`: 순수 로직과 공용 코드. `date.ts`(날짜·주 계산), `progress.ts`, `linkRules.ts`, `schemas.ts`(zod, `TASK_STATUSES`), `http.ts`(API 오류 처리), `db.ts`(연결 캐시), `client.ts`(브라우저용 fetch·훅), `types.ts`(API 응답 타입)
- `src/models/`: Mongoose 모델 (YearGoal, WeeklyPlan, Task, User, Session). `ownedByUser.ts`는 사용자별 격리 플러그인
- `src/server/`: 비즈니스 로직 (라우트 핸들러가 호출)
- `src/app/api/`: Route Handlers. 모든 핸들러는 `handle(req, fn)`으로 감싼다 (로그인 필수, 없으면 401)
- `src/app/auth/`: GitHub OAuth(`/auth/github`, `/auth/github/callback`)와 로그아웃(`POST /auth/logout`). `src/proxy.ts`는 세션 쿠키가 없으면 화면을 `/login`으로 보낸다
- `src/components/`: 화면 (`kanban/`은 칸반 보드)

## 설계 원칙 (docs/PLAN.md §2)

1. **진행률은 저장하지 않고 조회할 때 계산한다.** 계산은 `calcProgress(done, total)` 하나에 있고, 집계는 aggregate 한 번으로 한다.
2. **날짜는 `YYYY-MM-DD` 문자열로 저장한다.** `new Date(문자열)` 파싱을 쓰지 않는다. 날짜 계산은 `src/lib/date.ts`만 사용한다. "오늘"은 사용자 기기의 로컬 날짜다(`useToday()`).
3. **상태는 `todo`/`doing`/`done` 3개뿐이다.** `TASK_STATUSES` 상수 하나를 TS 타입, zod, Mongoose enum이 함께 쓴다.
4. **상위 항목을 삭제하면 하위 항목의 연결만 끊는다.** 하위 문서를 먼저 `updateMany`로 연결 해제한 뒤 상위 문서를 지운다. 트랜잭션은 쓰지 않는다.
5. **id는 ObjectId 문자열이다.** 형식이 잘못되면 400, 없으면 404를 반환한다.
6. **주는 월요일~일요일로 고정하고 서버가 계산한다.** 클라이언트는 날짜 하나만 보내고 서버가 `weekOf(date)`로 정한다. 보낸 `weekStart`/`weekEnd`는 무시한다.
7. **날짜 정합성은 API가 강제한다.** 화면의 확인 대화상자는 안내일 뿐이다.
   - 할 일 날짜가 연결할 주간 계획 기간 밖이면 400
   - 주간 계획의 `weekStart` 연도가 1년 목표의 `year`와 다르면 400
   - 연결된 할 일의 날짜를 기간 밖으로 바꾸려면 같은 요청에 `weeklyPlanId: null`을 보내야 한다
   - 상위 기간 변경(주간 계획의 주, 1년 목표의 연도)으로 어긋나는 하위 항목이 생기면 409와 `mismatchedCount`를 반환한다. `?unlinkMismatched=true`로 다시 보내면 어긋난 것만 연결을 끊고 저장한다
8. **데이터는 사용자별로 격리한다.** Task·WeeklyPlan·YearGoal은 `user_id`를 가지고, `ownedByUser` 플러그인이 `handle()`의 사용자 컨텍스트(`runAsUser`) 안에서 조회·수정·삭제·집계에 `user_id` 조건을 붙이고 새 문서에 채운다. 그래서 `src/server`는 사용자를 몰라도 된다. 컨텍스트 밖(스크립트, 테스트 준비)에서는 조건이 붙지 않는다. 세션은 DB(`sessions`)에 토큰 해시로 저장한다 (docs/GITHUB_OAUTH.md)
