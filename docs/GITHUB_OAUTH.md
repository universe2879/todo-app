# GitHub OAuth 로그인 설정

이 앱은 GitHub 계정으로 로그인합니다. 로그인한 사용자는 자기 할 일·주간 계획·1년 목표만 보고 고칠 수 있습니다.

## 1. GitHub OAuth App 등록

1. GitHub → Settings → Developer settings → **OAuth Apps** → **New OAuth App** (https://github.com/settings/applications/new)
2. 값을 입력합니다.

   | 항목 | 로컬 개발 | 배포 |
   |---|---|---|
   | Application name | 할 일 관리 (dev) | 할 일 관리 |
   | Homepage URL | `http://localhost:3000` | `https://<도메인>` |
   | Authorization callback URL | `http://localhost:3000/auth/github/callback` | `https://<도메인>/auth/github/callback` |

   콜백 URL은 `APP_URL` + `/auth/github/callback`과 정확히 같아야 합니다. 개발용과 배포용 앱은 따로 등록하세요.
3. **Register application**을 누르고, **Client ID**를 복사합니다.
4. **Generate a new client secret**을 눌러 secret을 복사합니다. 이 화면을 벗어나면 다시 볼 수 없습니다.

## 2. 환경 변수

`.env.example`을 `.env.local`로 복사하고 값을 채웁니다. `.env.local`은 `.gitignore`에 포함되어 git에 올라가지 않습니다.

```bash
GITHUB_CLIENT_ID=Iv1.xxxxxxxxxxxxxxxx
GITHUB_CLIENT_SECRET=<복사한 secret>
APP_URL=http://localhost:3000
```

- secret은 코드나 커밋에 넣지 않습니다. 배포 환경에서는 호스팅 서비스의 환경 변수(시크릿) 설정에 넣습니다.
- `APP_URL`이 `https://`로 시작하면 세션 쿠키에 `Secure`가 붙습니다.
- 값이 비어 있으면 로그인 화면에 "GitHub 로그인이 설정되지 않았습니다"가 표시됩니다.

## 3. 동작

| 경로 | 설명 |
|---|---|
| `GET /auth/github` | 임의의 `state`를 쿠키에 넣고 GitHub 인가 화면으로 보냅니다 (scope: `read:user`) |
| `GET /auth/github/callback` | `state`를 확인하고, 코드를 액세스 토큰으로 바꿔 GitHub 사용자 정보를 가져옵니다. `github_id` 기준으로 사용자를 저장(`username`, `avatar_url` 갱신)하고 세션 쿠키를 준 뒤 `/`로 보냅니다. 실패하면 `/login?error=…` |
| `POST /auth/logout` | DB의 세션을 지우고 세션 쿠키를 만료시킨 뒤 `/login`으로 보냅니다 |
| `GET /api/me` | 로그인 사용자 (`username`, `avatar_url`) |

- 세션은 MongoDB `sessions` 컬렉션에 저장되고 30일 뒤 만료됩니다. 쿠키에는 임의 토큰을, DB에는 그 SHA-256 해시만 저장합니다. 쿠키는 `HttpOnly`, `SameSite=Lax`입니다.
- GitHub 액세스 토큰은 사용자 정보를 가져오는 데만 쓰고 저장하지 않습니다.
- 로그인하지 않으면 `/api/*`는 401을 돌려주고, 화면(`/`, `/daily`, `/weekly`, `/goals`)은 `/login`으로 이동합니다.

## 4. 기존 데이터 옮기기 (마이그레이션)

로그인 도입 전에 만든 데이터에는 주인(`user_id`)이 없어 아무에게도 보이지 않습니다. 그 데이터를 가질 GitHub 계정으로 **한 번 로그인한 뒤** 실행합니다.

```bash
npm run db:migrate -- --owner <GitHub username>
```

주인 없는 할 일·주간 계획·1년 목표에 그 사용자의 `user_id`를 넣고 개수를 출력합니다. 이미 주인이 있는 데이터는 바꾸지 않으므로 여러 번 실행해도 안전합니다. 사용자를 찾지 못하면 아무것도 바꾸지 않고 오류로 끝납니다.

예시 데이터도 같은 방식입니다: `npm run db:seed -- --owner <GitHub username>`.
