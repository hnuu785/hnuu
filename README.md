# hnuu

[공개 홈](https://hnuu.qksksk785.workers.dev/)은 Next.js App Router(앱 라우터)로 만든 개인 기록 공간입니다. Home(홈)과 Paper Read(논문 읽기)로 구성됩니다.

## 로컬 실행

이 프로젝트의 루트에서 실행합니다. 의존성이 이미 설치돼 있으면 `npm run dev`만 실행하세요.

```sh
nvm use
npm ci
npm run dev
```

[로컬 홈](http://127.0.0.1:3000)에서 확인합니다. nvm을 사용하지 않으면 `.nvmrc`에 적힌 Node.js 22.22.3을 사용하면 됩니다. 처음 실행할 때 [Mozilla PDF.js](https://mozilla.github.io/pdf.js/getting_started/) 뷰어를 내려받아 SHA-256으로 검증하므로 인터넷 연결이 필요합니다. Next.js는 3000번, 로컬 Wrangler는 8787번 포트를 씁니다.

## Paper Read(논문 읽기)

[배포된 서재](https://hnuu.qksksk785.workers.dev/paper-read/)와 [로컬 개발용 서재](http://127.0.0.1:3000/paper-read/)는 저장 공간이 분리되어 있습니다. 여러 기기에서 같은 논문을 읽으려면 배포된 서재를 사용하세요.

폴더와 논문은 모두 공개됩니다. 방문자는 비밀번호 없이 폴더를 탐색하고 서버에 마지막으로 저장된 PDF를 열어 문장을 선택하거나 검색할 수 있습니다. 형광펜에 마우스를 올리거나 터치하면 연결된 메모가 표시됩니다. 다른 기기에서 수정했다면 논문을 닫았다가 다시 열어 최신 내용을 확인하세요.

공개 PDF는 복사될 수 있으며 PDF의 증분 저장 방식에 따라 이전 주석의 내용이 파일에 남을 수 있습니다. 공개해도 되는 문서와 메모만 올리세요.

### 편집자 사용법

1. 편집자 로그인을 선택한 뒤 비밀번호를 입력하고 서재 열기를 누릅니다. 로컬 초기 비밀번호는 최초 실행 시 루트의 `.dev.vars` 파일에 생성됩니다. `PAPER_PASSWORD=` 뒤의 값만 사용합니다.
2. PDF 추가를 누르거나 파일을 서재에 끌어다 놓습니다. 원본과 주석을 포함한 최종 PDF는 각각 최대 100 MiB(104,857,600바이트)까지 서버에 저장할 수 있습니다. 이 크기를 넘긴 수정본은 이 기기에만 저장되며 주석 포함 PDF로 내려받을 수 있습니다. 같은 원본을 다시 올리면 기존 논문을 엽니다.
3. 문장을 드래그해 선택하거나 복사합니다. 형광펜을 켜고 드래그하면 강조됩니다. 강조 영역의 말풍선을 눌러 주석을 작성하고 주석 창의 저장 버튼을 누릅니다. 이미지로만 된 스캔본에는 OCR(광학 문자 인식)을 적용하지 않습니다.
4. 편집을 마치면 자동 저장됩니다. 상단의 저장 버튼으로 즉시 저장할 수도 있습니다. 이 기기와 서버에 저장됨 표시를 확인한 후 닫으세요. 서재에서 원본을, 읽기 화면에서 주석 포함 PDF를 내려받을 수 있습니다.
5. 읽는 도중 연결이 끊기면 브라우저의 IndexedDB(로컬 저장소)에 수정본이 남습니다. 문서를 열어 둔 채 다시 연결하거나, 같은 브라우저에서 저장 대기 중인 논문을 다시 열어 동기화하세요. 로그인과 최초 접속에는 연결이 필요합니다. 브라우저 데이터를 지우면 미전송 수정본을 잃을 수 있습니다.
6. 다른 기기의 수정과 충돌하면 서버 사본을 덮어쓰지 않습니다. 이 기기의 주석 포함 PDF를 내려받고 서재에서 기기 사본 지우기를 선택해 서버 버전을 가져오세요.

공용 기기에서는 편집을 마친 뒤 로그아웃을 누르세요. 로그인 세션은 최대 7일간 유지됩니다. 편집자의 브라우저에는 문서와 주석을 암호화해 저장합니다. 방문자용 화면은 편집자의 로컬 저장소에 접근하지 않습니다.

### 정렬과 상단 고정

- 최신순과 과거순은 논문을 처음 업로드한 순서를 따릅니다. 주석을 수정하거나 폴더를 옮겨도 순서는 유지됩니다. 기본은 최신순이며 브라우저마다 마지막 선택을 기억합니다.
- 편집자로 로그인한 뒤 제목 왼쪽의 핀을 누르면 해당 폴더 맨 위에 고정됩니다. 같은 핀을 다시 누르면 해제됩니다. 고정한 논문은 방문자에게도 먼저 표시되며, 여러 편이면 그 안에서도 선택한 정렬 방향을 따릅니다.
- 처음 업로드한 날짜가 남아 있지 않은 기존 논문은 서버에 등록된 순서로 정렬하고 마지막 저장일 앞에 ‘수정’을 표시합니다.

### 폴더 정리

기존 논문은 서재 최상위에 있습니다. 편집자로 로그인해 온라인 상태에서 폴더를 정리하세요.

- 원하는 위치에서 새 폴더를 누릅니다. 폴더 안에서 PDF를 추가하면 그 폴더에 저장됩니다. 이미 등록된 원본을 다시 올리면 기존 위치에서 열립니다.
- 폴더를 누르면 안으로 들어갑니다. 위쪽 화살표로 한 단계 올라가거나 경로에서 서재를 눌러 최상위로 돌아갈 수 있습니다. 현재 주소를 공유하면 같은 폴더가 열립니다.
- 논문이나 폴더 오른쪽의 이동 버튼을 누르고 목적지를 선택합니다. 데스크톱에서는 항목을 폴더나 위쪽 경로로 끌어 놓아도 됩니다. 이동해도 형광펜과 주석은 유지됩니다.
- 연필 버튼으로 폴더 이름을 변경합니다. 같은 위치에서는 폴더 이름을 중복해서 쓸 수 없습니다.
- 휴지통 버튼을 누르면 삭제할 하위 폴더와 논문 수가 표시됩니다. 모두 삭제를 누르면 폴더 전체와 안에 있는 PDF, 형광펜, 주석이 삭제됩니다. 보관할 자료는 먼저 밖으로 옮기세요. 확인 중 내용이 바뀌면 삭제가 중단됩니다.

## 어디를 고치면 되나요?

| 바꿀 내용 | 파일 또는 폴더 |
| --- | --- |
| 이름, 인사말, 한 줄 소개, 메뉴 | [site.ts](apps/web/src/content/site.ts) |
| 홈 제목과 소개 배치 | [page.tsx](apps/web/src/app/page.tsx), [page.module.css](apps/web/src/app/page.module.css) |
| 서재와 뷰어, 기기 저장 및 동기화 | [papers](apps/web/src/features/papers) |
| 비밀번호 인증, 파일과 주석 저장 | [worker](apps/worker/src) |
| 메뉴 연결과 현재 위치 표시 | [site-header.tsx](apps/web/src/components/site-header.tsx) |
| 가로 및 세로 화면용 배경 | [images](apps/web/public/images), [삽화 제작 기록](docs/illustrations.md) |
| Cloudflare 배포 대상과 주소 처리 | [wrangler.jsonc](wrangler.jsonc) |

[Turborepo의 저장소 구조](https://turborepo.dev/docs/crafting-your-repository/structuring-a-repository)를 참고해 npm workspaces(워크스페이스)로 앱과 공통 UI(사용자 인터페이스)를 분리합니다. 루트의 `package-lock.json` 하나로 의존성 버전을 관리합니다.

- `apps/web`은 경로, 콘텐츠, 페이지 구성과 Next.js 설정을 관리합니다.
- `apps/worker`는 `GET /api/public/library`와 `GET /api/public/papers/:id`에서 폴더 구조, 논문 목록 및 주석이 반영된 PDF를 제공합니다. 원본과 변경분을 따로 가져오거나 추가, 수정, 삭제하려면 인증이 필요합니다. Cloudflare Durable Object(영속 객체)의 SQLite에 폴더 위치, 원본과 주석 변경분을 분리해 보관합니다.
- `packages/ui`는 탐색 메뉴와 404 화면에 쓰는 공통 요소를 제공합니다. 앱의 문구나 경로를 직접 참조하지 않습니다. 앱에서는 `@hnuu/ui/navigation`처럼 패키지에서 공개한 경로로 가져옵니다.
- `tests`는 반응형 화면과 메뉴, 로그인 전 접근 제한을 검사합니다. 로컬 데스크톱에서는 테스트 논문을 만들어 텍스트 선택, 주석 저장, 연결 복구, 다운로드와 다른 브라우저에서의 복원도 확인합니다.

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

[Next.js static export(정적 내보내기)](https://nextjs.org/docs/app/guides/static-exports) 결과인 `apps/web/out`과 Worker 코드를 함께 배포합니다. GitHub에 올린 변경 사항은 `npm run deploy`를 실행하면 사이트에 반영됩니다.

새 환경에서 처음 배포할 때는 `npx wrangler login`으로 로그인하고 `npx wrangler whoami`로 계정을 확인하세요. 배포 대상은 `hnuu`입니다.

기존 서비스에 `npm run deploy`를 실행하면 Cloudflare에 설정한 비밀번호를 유지합니다. 새 Worker를 처음 설정할 때만 `npx wrangler secret put PAPER_PASSWORD`로 강한 비밀번호를 등록합니다. 비밀번호를 바꾸면 기존 로그인과 이전 로컬 사본의 암호화 키가 무효화됩니다. 먼저 대기 중인 변경을 동기화하거나 파일로 내려받으세요. `.dev.vars`, `.wrangler`, 논문 파일은 Git에 올리지 마세요.
