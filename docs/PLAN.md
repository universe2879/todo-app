# 할 일 관리 앱 구현 계획

- 상태: **pending approval** (승인 전에는 구현하지 않음)
- 근거 문서: `docs/PRD.md`
- 작성일: 2026-12-07

## 1. 요구사항 요약

할 일(일일) → 주간 계획 → 1년 목표를 N:1로 연결하고, 칸반 보드(todo/doing/done)에서 드래그 앤 드롭으로 상태를 바꾸면 주간 진행률이 자동으로 반영되는 개인용 웹 앱 (PRD §1, §3).

- 범위: **P0 전체** (PRD §4.1~4.7)와 제약 및 범위 (PRD §5). P1(PRD §4 P1)은 마일스톤 M6으로 분리하고, 별도 승인 후 진행
- 사용자: 1인 사용자. 로그인/인증 없음. 로컬·개인 환경에서만 실행하고 외부 공개 배포는 하지 않음 (PRD §5.1)
- MVP 제외: 로그인·다중 사용자, 알림, 내보내기·가져오기, 외부 공개 배포 (PRD §5.2)

## 2. 기술 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| 프레임워크 | Next.js (App Router) + TypeScript (strict) | 사용자 지정 |
| 백엔드 | Next.js API Routes. App Router에서는 Route Handlers(`src/app/api/**/route.ts`) 형태 | 사용자 지정. 프론트와 같은 프로젝트에 있고, 드래그 저장 실패·롤백을 HTTP 상태 코드로 검증 가능 |
| DB | MongoDB | 사용자 지정. 접속 주소는 `MONGODB_URI` 환경변수로 받음 (로컬 Docker나 Atlas 모두 가능) |
| ODM | Mongoose | 스키마 정의, enum 검증, 인덱스를 지원하고 Next.js와 함께 가장 흔히 쓰임 |
| 입력 검증 | zod | 서버·클라이언트에서 스키마 공유 |
| 드래그 앤 드롭 | @dnd-kit/core | React 19 호환, 접근성(키보드 드래그) 지원 |
| 스타일 | Tailwind CSS | 기본 템플릿 포함 |
| 테스트 | Vitest(단위·API) + mongodb-memory-server + Playwright(E2E) | API 테스트가 실제 DB를 건드리지 않고 메모리 안의 MongoDB에서 돌아감 |

### 설계 원칙
1. **진행률은 저장하지 않고 조회할 때 계산한다.** PRD §4.6의 "생성/삭제/상태 변경/연결 변경 시 다시 계산"을 만족하면서, 저장된 값과 실제 할 일 수가 어긋날 일이 없다. 계산은 순수 함수 `calcProgress(done, total)` 하나에 둔다.
2. **날짜는 `YYYY-MM-DD` 문자열로 저장한다.** 시간대 때문에 하루씩 밀리는 버그를 막는다. "오늘"은 브라우저의 로컬 날짜로 정한다.
3. **상태는 3개 값만 허용한다.** `TASK_STATUSES = ['todo','doing','done'] as const` 상수 하나를 TypeScript 타입, zod 스키마, Mongoose enum이 함께 사용한다 (PRD §4.2).
4. **상위 항목을 삭제하면 하위 항목의 연결만 끊는다** (PRD §4.5). MongoDB는 외래 키가 없으므로 삭제 API가 직접 처리한다. 먼저 하위 문서들을 `updateMany(..., { $set: { parentId: null } })`로 연결 해제하고, 그다음 상위 문서를 지운다. 이 순서라면 중간에 실패해도 존재하지 않는 상위 항목을 가리키는 연결은 생기지 않는다. 트랜잭션은 복제 셋(replica set)이 있어야 하므로 쓰지 않는다.
5. **id는 ObjectId 문자열이다.** API는 형식이 잘못된 id를 받으면 400, 없는 id면 404를 반환한다.
6. **주는 월요일~일요일로 고정하고 서버가 계산한다** (PRD §4.4). 클라이언트는 날짜 하나만 보내고, 서버가 `weekOf(date)`로 `weekStart`(월)·`weekEnd`(일)를 정한다. 클라이언트가 보낸 `weekEnd`는 받지 않는다.
7. **날짜 정합성은 API가 강제한다** (PRD §4.5). 화면의 확인 대화상자는 안내일 뿐이고, 규칙을 어긴 요청은 API가 거부한다.
   - 할 일 날짜가 연결할 주간 계획의 `weekStart~weekEnd` 밖이면 400
   - 주간 계획의 `weekStart` 연도가 연결할 1년 목표의 `year`와 다르면 400
   - 연결된 할 일의 날짜를 기간 밖으로 바꾸려면 같은 요청에 `weeklyPlanId: null`을 함께 보내야 한다. 연결을 유지한 채 날짜만 바꾸면 400. 화면은 "연결이 해제됩니다"를 확인받은 뒤 두 값을 함께 보낸다

### 가정 (PRD에 명시되지 않음)
- 진행률은 정수(%)로 반올림해 표시한다. 예: 1/3 → 33%
- 상위 항목의 기간이 바뀌는 경우(주간 계획의 주 변경, 1년 목표의 연도 변경)도 할 일 날짜 수정과 같은 규칙을 적용한다. 새 기간과 맞지 않는 하위 항목이 있으면 API는 409와 해당 개수를 반환한다. 화면에서 "N개의 연결이 해제됩니다"를 확인받으면 `?unlinkMismatched=true`로 다시 요청하고, API가 맞지 않는 하위 항목의 연결을 끊은 뒤 저장한다
- 칸반 보드에서 다른 주로 이동해도 같은 규칙을 적용한다: 보고 있는 주의 할 일 + 그 주 시작일 이전 날짜의 미완료 할 일

## 3. 데이터 모델 (PRD §4.7)

`src/models/*.ts` (Mongoose). API 응답에서는 `_id`를 `id` 문자열로 바꿔 내보낸다 (toJSON transform).

```ts
// YearGoal
{ title: { type: String, required: true, trim: true },
  year:  { type: Number, required: true } }

// WeeklyPlan
{ title:      { type: String, required: true, trim: true },
  weekStart:  { type: String, required: true, index: true },   // YYYY-MM-DD, 항상 월요일
  weekEnd:    { type: String, required: true },                // weekStart + 6일 (일요일), 서버가 계산
  yearGoalId: { type: ObjectId, ref: 'YearGoal', default: null, index: true } }

// Task  ({ timestamps: true } → createdAt / updatedAt 자동)
{ title:        { type: String, required: true, trim: true },
  date:         { type: String, required: true, index: true },  // YYYY-MM-DD
  status:       { type: String, enum: TASK_STATUSES, default: 'todo', required: true },
  weeklyPlanId: { type: ObjectId, ref: 'WeeklyPlan', default: null, index: true } }
```

주간 진행률은 aggregate 한 번으로 구한다:

```ts
Task.aggregate([
  { $match: { weeklyPlanId: { $ne: null } } },
  { $group: { _id: '$weeklyPlanId',
              total: { $sum: 1 },
              done:  { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } } } },
])
```

## 4. 디렉터리 구조 (예정)

```
todo/
├─ .env.local              # MONGODB_URI (커밋하지 않음), .env.example은 커밋
├─ scripts/seed.ts
├─ src/
│  ├─ models/YearGoal.ts, WeeklyPlan.ts, Task.ts
│  ├─ lib/
│  │  ├─ db.ts              # Mongoose 연결 캐시 (개발 서버 핫리로드 때 연결이 중복되지 않도록 globalThis에 보관)
│  │  ├─ schemas.ts         # zod 스키마 + TASK_STATUSES
│  │  ├─ progress.ts        # calcProgress (순수 함수) + 주간 진행률 aggregate
│  │  ├─ http.ts            # ObjectId 검증, 400/404/503 응답 도우미
│  │  ├─ date.ts            # todayLocal(), addDays(), weekOf(date) → { weekStart(월), weekEnd(일) }, isInRange()
│  │  └─ linkRules.ts       # 날짜 정합성 검사 (할 일↔주간 계획, 주간 계획↔1년 목표)
│  ├─ app/
│  │  ├─ api/
│  │  │  ├─ tasks/route.ts, tasks/[id]/route.ts, tasks/board/route.ts
│  │  │  ├─ weekly-plans/route.ts, weekly-plans/[id]/route.ts
│  │  │  └─ year-goals/route.ts, year-goals/[id]/route.ts
│  │  ├─ page.tsx           # 칸반 보드 (/)
│  │  ├─ daily/page.tsx     # 일일 목록 (/daily?date=)
│  │  ├─ weekly/page.tsx    # 주간 계획 + 진행률
│  │  └─ goals/page.tsx     # 1년 목표
│  └─ components/
│     ├─ kanban/Board.tsx, Column.tsx, TaskCard.tsx
│     ├─ TaskForm.tsx, WeeklyPlanForm.tsx, YearGoalForm.tsx
│     ├─ ProgressBar.tsx
│     └─ ConfirmDialog.tsx
└─ tests/
   ├─ unit/  (progress, schemas, date, linkRules)
   ├─ api/   (route handler 통합 테스트, mongodb-memory-server)
   └─ e2e/   (Playwright)
```

## 5. 구현 단계 (마일스톤)

### M0. 프로젝트 셋업
- `create-next-app` (TS, App Router, Tailwind, ESLint, `src/`), mongoose, zod, dnd-kit, Vitest, mongodb-memory-server, Playwright 설치
- `.env.example`에 `MONGODB_URI=mongodb://localhost:27017/todo` 추가. 로컬 MongoDB 실행 방법(`docker run -d -p 27017:27017 mongo:7`)을 문서에 기록
- `package.json` 스크립트: `dev`, `build`, `lint`, `typecheck`, `test`, `test:e2e`, `db:seed`
- `docs/CLAUDE.md`에 실행 명령과 위 설계 원칙 기록
- **완료 기준:** `npm run build`, `npm run lint`, `npm run typecheck`가 모두 통과

### M1. 데이터 계층 + 도메인 로직
- 3장의 Mongoose 모델과 `db.ts`(연결 캐시)를 작성
- `progress.ts`: `calcProgress(done, total)`는 `total === 0`이면 0을 반환하고, 그 외에는 `Math.round(done / total * 100)`
- `schemas.ts`: 생성/수정 스키마. 제목은 trim 후 1자 이상, 날짜는 `YYYY-MM-DD` 형식의 실제 날짜, status는 enum
- `date.ts`: `weekOf(date)`는 로컬 날짜 문자열만으로 그 주의 월요일·일요일을 계산 (`Date` 객체의 UTC 변환을 거치지 않음)
- `linkRules.ts`: `canLinkTaskToPlan(taskDate, plan)`, `canLinkPlanToGoal(plan, goal)` 순수 함수
- **완료 기준:**
  - `calcProgress` 단위 테스트 통과 (0/0→0, 0/3→0, 1/3→33, 2/3→67, 3/3→100)
  - 잘못된 status·빈 제목·`2026-02-30`은 zod가 거부하고, 잘못된 status는 Mongoose도 거부함
  - `weekOf`: 월요일→같은 날, 일요일→6일 전 월요일, 연말(`2026-12-31`→`2026-12-28~2027-01-03`), 월말·윤년 경계가 맞음
  - `linkRules`: 기간의 첫날·마지막 날은 허용, 하루 전·하루 뒤는 거부. 연도 불일치는 거부

### M2. CRUD API (PRD §4.1, §4.4, §4.5)
- 3개 엔터티 모두 `GET/POST` (목록·생성)와 `GET/PATCH/DELETE` (단건)
- `GET /api/tasks?date=&status=&from=&to=`
- `GET /api/tasks/board?weekStart=`: 칸반 표시 범위(PRD §4.3) 조회. `date`가 그 주 안인 할 일 + `date < weekStart`이고 status가 done이 아닌 할 일. 정렬은 `date` 오름차순 → `createdAt` 오름차순. `weekStart`를 생략하면 이번 주
- 주간 계획 `POST/PATCH`는 `date` 하나를 받아 `weekOf`로 `weekStart/weekEnd`를 저장 (설계 원칙 6)
- 날짜 정합성 규칙(설계 원칙 7)과 상위 기간 변경 규칙(가정 2번째 항목)을 `linkRules.ts`로 검사
- `GET /api/weekly-plans`는 각 계획에 `progress`, `doneCount`, `totalCount`, `yearGoal`을 담아 반환 (aggregate 1회 + `populate('yearGoalId')`)
- 검증 실패는 400, ObjectId 형식이 아니면 400, 없는 id는 404, DB 연결 실패는 503
- 존재하지 않는 `weeklyPlanId`/`yearGoalId`로 연결하려 하면 400. MongoDB는 참조 무결성을 보장하지 않으므로 연결 전에 상위 문서가 있는지 직접 확인
- 삭제는 설계 원칙 4의 순서(하위 연결 해제 → 상위 삭제)를 따름
- **완료 기준 (API 통합 테스트):**
  - 할 일을 생성하면 status가 `todo`이고, date를 생략하면 오늘 날짜가 들어간다
  - 주간 계획을 삭제하면 연결된 할 일은 남아 있고 `weeklyPlanId`가 null이 된다
  - 1년 목표를 삭제하면 연결된 주간 계획은 남아 있고 `yearGoalId`가 null이 된다
  - 없는 `weeklyPlanId`로 할 일을 생성하면 400을 반환하고 문서는 만들어지지 않는다
  - 주간 계획을 수요일 날짜로 만들면 `weekStart`는 그 주 월요일, `weekEnd`는 일요일로 저장된다
  - 할 일 날짜가 주간 계획 기간 밖이면 생성·연결이 400. 연결된 할 일의 날짜만 기간 밖으로 바꾸면 400, `weeklyPlanId: null`을 함께 보내면 200이고 연결이 해제된다
  - 연도가 다른 1년 목표에 주간 계획을 연결하면 400
  - 연결된 할 일이 있는 주간 계획의 주를 바꾸면 409와 개수를 반환하고, `?unlinkMismatched=true`로 다시 보내면 맞지 않는 할 일만 연결이 해제된다
  - `/api/tasks/board`: 지난 주의 미완료 할 일은 포함, 지난 주의 done 할 일은 제외, 정렬 순서가 맞다
  - 진행률은 할 일의 생성·삭제·상태 변경·연결 변경 각각의 직후에 조회한 값이 맞다 (4가지 시나리오)

### M3. 화면: 목표 / 주간 / 일일 (PRD §3 흐름 1~3, 7)
- `/goals`: 1년 목표 CRUD. 연도는 기본값으로 올해
- `/weekly`: 주간 계획 CRUD. 날짜 하나를 고르면 그 주의 월~일이 자동 표시됨(직접 수정 불가). 1년 목표 선택 목록에는 같은 연도의 목표만 표시(없음 포함). 각 행에 `ProgressBar`(% 숫자 + 막대)와 연결된 1년 목표 제목 표시. 주를 바꿔 409를 받으면 "N개의 연결이 해제됩니다" 확인 후 다시 저장
- `/daily`: 날짜 선택기와 그 날짜의 할 일 목록. `TaskForm`의 필드는 제목, 날짜(기본 오늘), 주간 계획(선택), 상태(수정할 때만)
  - 주간 계획 선택 목록에는 선택한 날짜를 포함하는 계획만 표시
  - 연결된 할 일의 날짜를 기간 밖으로 바꾸면 저장 전에 "연결이 해제됩니다" 확인 (PRD §4.5)
- 모든 삭제는 `ConfirmDialog`로 확인을 받은 뒤 실행 (PRD §4.1)
- **완료 기준:** PRD §3의 흐름 1→2→3→7을 브라우저에서 끝까지 수행할 수 있음 (E2E로 M5에서 자동화)

### M4. 칸반 보드 + 드래그 앤 드롭 (PRD §4.3, §3 흐름 4~6)
- `/`: 컬럼 3개(todo/doing/done). `GET /api/tasks/board`로 표시 범위를 불러옴 (PRD §4.3)
  - 기본: 이번 주(월~일) 할 일 + 이번 주 이전 날짜의 미완료 할 일. 지난 주 이전의 done 할 일은 숨김
  - 보드 상단에 표시 중인 기간(예: `12/7 ~ 12/13`)과 이전/다음 주 이동 버튼
  - 이전 날짜의 미완료 카드에는 "밀림" 표시
  - 컬럼 안 정렬: 날짜 오름차순 → 같은 날짜면 생성 순
- 다른 컬럼에 놓으면 화면을 먼저 바꾸고(낙관적 업데이트) `PATCH /api/tasks/:id {status}`를 호출. 실패(네트워크 오류 또는 2xx가 아닌 응답)하면 카드를 원래 컬럼으로 되돌리고 오류 토스트를 표시
- 같은 컬럼에 놓으면 API를 호출하지 않음
- 카드에 연결된 주간 계획 이름 표시. 저장에 성공하면 주간 진행률 데이터도 다시 불러옴 (`router.refresh()`)
- **완료 기준:**
  - 같은 컬럼에 드롭하면 네트워크 요청이 0건
  - Playwright에서 `PATCH` 응답을 500으로 가로채면 카드가 원래 컬럼에 있고 오류 메시지가 보임
  - done 컬럼으로 옮긴 뒤 `/weekly`에서 진행률이 늘어난 값으로 보임
  - 지난 주 날짜의 todo 카드는 보이고, 지난 주 날짜의 done 카드는 보이지 않음
  - 이전/다음 주 버튼을 누르면 표시 기간과 카드 목록이 바뀜

### M5. E2E 검증 + 마무리
- Playwright 시나리오: PRD §3 흐름 1~7 전체 (목표 생성 → 주간 연결 → 할 일 3개 생성 → 1개를 done으로 드래그 → `/weekly`에 33% 표시)
- 삭제 시나리오: 할 일 삭제 확인 → 진행률 다시 계산 / 상위 항목 삭제 → 하위 항목의 연결 해제 확인
- 날짜 정합성 시나리오: 연결된 할 일의 날짜를 다음 주로 수정 → 확인 대화상자 → 확인 후 연결 해제와 진행률 변경 확인 / 취소하면 아무것도 바뀌지 않음
- 빈 상태 UI: 할 일 0개, 주간 계획 0개, 진행률 0%
- **완료 기준:** `npm run test`, `npm run test:e2e`, `npm run build`가 모두 통과

### M6. P1 기능 (별도 승인 후)
작은 것부터 진행: 1년 목표 진행률(주간 진행률의 평균) → 날짜에 맞는 주간 계획 제안(M3의 "날짜를 포함하는 계획만 표시"에 기본 선택 추가) → 칸반 필터(M4의 기본 표시 범위 위에 추가) → 미완료 할 일 다음 날로 넘기기 → 메모·마감 시간 → 같은 컬럼 내 순서 변경(Task에 `position` 필드 추가 필요)

## 6. 위험과 대응

| 위험 | 대응 |
|---|---|
| 시간대 때문에 날짜가 하루 밀림 (UTC 변환) | 날짜를 문자열로 저장하고 `new Date(string)` 파싱 금지. `date.ts` 유틸만 사용하고 단위 테스트로 확인 |
| MongoDB에 외래 키가 없어 끊긴 연결(없는 상위 항목을 가리키는 id)이 남음 | 연결하기 전에 상위 문서가 있는지 확인하고, 삭제는 "하위 연결 해제 → 상위 삭제" 순서로 처리. API 테스트로 검증 |
| 낙관적 업데이트 롤백 누락이나 연속 드래그로 상태가 꼬임 | 드래그 직전 상태를 카드별로 저장. 요청 중인 카드는 다시 드래그하지 못하게 함. 롤백은 E2E로 검증 |
| 개발 서버 핫리로드 때 Mongoose 연결이 계속 늘어남 | `db.ts`에서 연결 Promise를 `globalThis`에 캐시 |
| 테스트가 개발용 DB 데이터를 지움 | 단위·API 테스트는 mongodb-memory-server를 사용. E2E는 `MONGODB_URI`를 `todo_e2e` DB로 지정하고 실행 전에 비움 |
| MongoDB가 실행 중이 아니라 앱이 시작되지 않음 | `.env.example`과 `docs/CLAUDE.md`에 Docker 실행 명령을 기록. 연결 실패 시 API가 503과 안내 메시지를 반환 |
| dnd-kit이 SSR/하이드레이션 경고를 냄 | 보드는 클라이언트 컴포넌트로 만들고 `DndContext`의 id를 고정 |
| 진행률을 매번 계산해서 느려짐 | 1인 사용자 규모라 문제없음. 계획당 쿼리가 아니라 aggregate 한 번으로 집계하고 `weeklyPlanId`에 인덱스를 둠 |
| 주 경계 계산 오류 (일요일 처리, 연말·윤년, 시간대) | `weekOf`를 문자열 날짜 기반 순수 함수로 두고 경계 사례를 단위 테스트로 고정. 주 계산은 서버의 `weekOf` 한 곳에서만 함 |
| 클라이언트 확인 없이 정합성이 깨진 데이터가 저장됨 | 확인 대화상자와 별개로 API가 규칙을 강제(설계 원칙 7). API 테스트로 검증 |
| 칸반 범위 쿼리가 할 일이 쌓일수록 느려짐 | `date` 인덱스 사용. 1인 사용자 규모라 MVP에서는 추가 최적화 없음 |
| 진행률 반올림 기준이 PRD와 다를 수 있음 | 정수 반올림으로 가정했다고 문서에 명시. 바꿀 곳은 `calcProgress` 한 곳뿐 |

## 7. 검증 절차
1. `npm run typecheck && npm run lint`: 오류 0
2. `npm run test`: 단위 테스트(progress, schemas, date)와 API 통합 테스트(M2 완료 기준) 통과
3. `npm run test:e2e`: M4와 M5 시나리오 통과 (롤백 시나리오 포함)
4. `npm run build`: 성공
5. 직접 확인: MongoDB를 실행하고 `npm run db:seed` 후 `npm run dev`를 실행해 PRD §3 흐름 1~7을 손으로 한 번 수행

## 8. PRD 대응표

| PRD | 마일스톤 |
|---|---|
| §4.1 할 일 CRUD | M2, M3 |
| §4.2 상태 관리 | M1, M4 |
| §4.3 드래그 앤 드롭, 칸반 표시 범위·정렬 | M2 (`/api/tasks/board`), M4 |
| §4.4 기간 구조 (월~일 고정 주) | M1 (`weekOf`), M2, M3 |
| §4.5 구조 연결, 날짜 정합성 | M1 (`linkRules`), M2 (삭제 시 연결 해제, 정합성 검사), M3 (확인 대화상자) |
| §4.6 진행률 | M1, M2, M3 |
| §4.7 데이터 모델 | M1 |
| §5 제약 및 범위 | 1장 (범위), 2장 (기술 결정) |
| P1 | M6 |

## 변경 이력
- 2026-12-07: 수정된 PRD(§4.3 칸반 표시 범위, §4.4 월~일 주, §4.5 날짜 정합성, §5 제약 및 범위)에 맞춰 갱신. "기간 밖 날짜 허용", "weekEnd 수정 가능" 가정을 삭제하고 설계 원칙 6·7, `/api/tasks/board`, `date.weekOf`, `linkRules.ts`와 관련 테스트를 추가
- 2026-12-07: 백엔드를 Next.js API Routes(Route Handlers)로, 저장소를 SQLite + Prisma에서 MongoDB + Mongoose로 변경 (사용자 요청). 상위 항목 삭제 시 연결 해제를 DB 기능 대신 API에서 직접 처리하도록 바꾸고, 테스트 DB를 mongodb-memory-server로 변경
