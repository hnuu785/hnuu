# hnuu

[공개 홈](https://hnuu.qksksk785.workers.dev/)은 Next.js App Router(앱 라우터)로 만든 개인 기록 공간입니다. Home(홈), Archive(글 모음), Paper Read(논문 읽기)로 구성됩니다. 아직 글이 없는 메뉴에는 안내 문구를 표시합니다.

## 로컬 실행

이 프로젝트의 루트에서 실행합니다. 의존성이 이미 설치돼 있으면 `npm run dev`만 실행하세요.

```sh
nvm use
npm ci
npm run dev
```

[로컬 홈](http://localhost:3000)에서 확인합니다. nvm을 사용하지 않으면 `.nvmrc`에 적힌 Node.js 22.22.3을 사용하면 됩니다.

## 어디를 고치면 되나요?

| 바꿀 내용 | 파일 또는 폴더 |
| --- | --- |
| 이름, 인사말, 한 줄 소개, 메뉴와 안내 문구 | [site.ts](apps/web/src/content/site.ts) |
| 홈 제목과 소개 배치 | [page.tsx](apps/web/src/app/page.tsx), [page.module.css](apps/web/src/app/page.module.css) |
| 글 목록 | [archive/page.tsx](apps/web/src/app/archive/page.tsx) |
| 논문 기록 | [paper-read/page.tsx](apps/web/src/app/paper-read/page.tsx) |
| 메뉴 연결과 현재 위치 표시 | [site-header.tsx](apps/web/src/components/site-header.tsx) |
| 가로 및 세로 화면용 배경 | [images](apps/web/public/images), [삽화 제작 기록](docs/illustrations.md) |
| Cloudflare 배포 대상과 주소 처리 | [wrangler.jsonc](wrangler.jsonc) |

[Turborepo의 저장소 구조](https://turborepo.dev/docs/crafting-your-repository/structuring-a-repository)를 참고해 npm workspaces(워크스페이스)로 앱과 공통 UI(사용자 인터페이스)를 분리합니다. 루트의 `package-lock.json` 하나로 의존성 버전을 관리합니다.

- `apps/web`은 경로, 콘텐츠, 페이지 구성과 Next.js 설정을 관리합니다.
- `packages/ui`는 탐색 메뉴와 빈 목록처럼 여러 페이지에서 쓰는 요소를 제공합니다. 앱의 문구나 경로를 직접 참조하지 않습니다. 앱에서는 `@hnuu/ui/navigation`처럼 패키지에서 공개한 경로로 가져옵니다.
- `tests`는 데스크톱과 모바일에서 이미지 로딩, 메뉴 전환, 새로고침과 가로 넘침을 검사합니다.

## 검사와 배포

| 명령 | 동작 |
| --- | --- |
| `npm run lint` | ESLint로 코드 규칙 검사 |
| `npm run typecheck` | 앱, 공통 UI, 테스트의 TypeScript 타입 검사 |
| `npm test` | 로컬 Chrome에서 Playwright 테스트 실행 |
| `npm run build` | `apps/web/out`에 정적 파일 생성 |
| `npm run preview` | 빌드한 결과를 Wrangler로 로컬에서 확인 |
| `npm run deploy` | 다시 빌드하고 Cloudflare에 공개 |

Chrome이 없는 환경에서는 `npx playwright install chromium`을 한 번 실행하고 `PLAYWRIGHT_CHANNEL=chromium npm test`를 사용합니다. 공개 사이트는 `BASE_URL=https://hnuu.qksksk785.workers.dev npm test`로 검사합니다.

[Next.js static export(정적 내보내기)](https://nextjs.org/docs/app/guides/static-exports)를 사용합니다. [Cloudflare Workers Static Assets(정적 파일 호스팅)](https://developers.cloudflare.com/workers/static-assets/get-started/)에 `apps/web/out`만 업로드합니다. 파일을 수정해도 `npm run deploy`를 실행하기 전까지 공개 사이트는 그대로 유지됩니다.

새 환경에서 처음 배포할 때는 `npx wrangler login`으로 로그인하고 `npx wrangler whoami`로 계정을 확인하세요. 배포 대상은 `hnuu`입니다.
