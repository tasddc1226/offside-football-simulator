# 운영 배포 런북 — Production Release workflow

풀타임(Phase 9) 이후 버전. `apps/web`은 localStorage에 세이브하는 클라이언트 게임(Svelte 5 SPA)이고,
`apps/api`는 프로필·로그인, 커리어·시즌 요약, 명예의 전당, 게시판, 구단명 커스텀, 서버 밸런스 설정,
운영 도구를 다룬다. migration `0015`가 원작 게임 테이블을 드롭했고, `0016`부터 풀타임용 테이블을
다시 쌓았다. 배포가 기대하는 운영 D1 테이블 목록의 정본은 `tooling/scripts/production-release.mjs`의
`EXPECTED_TABLES`다(2026-09-25 기준 11개: profiles, sessions, auth_attempts, audit_log, idempotency,
careers, career_seasons, club_customs, board_posts, board_comments, balance_versions). 새 테이블을 만드는
migration은 이 목록도 함께 고친다. 목록은 그 뒤로 계속 늘었으니 개수는 파일에서 센다.

2026-09-06~09-23의 시즌 1 승격 절차(ruleset/content pack 버전 전환, `set-season-end` 모드 등)는
`0015`로 무의미해졌다. 과거 기록이 필요하면 git 이력에서 이 파일의 이전 버전을 참고한다.

## 실행 대상: `.github/workflows/deploy-production.yml` ("Production Release")

- 트리거: `workflow_dispatch`만. `mode`는 `preflight`(읽기 전용) · `deploy` · `rollback`(T-11-824, 아래 "되돌리기").
- `main` ref만 허용하고, `expected_sha`가 checkout한 HEAD·원격 `main` 양쪽과 정확히 같아야 한다.
- `deploy`는 `confirmation` 입력이 정확히 `DEPLOY_PRODUCTION`이어야 통과한다.
- `concurrency: cloudflare-production`으로 직렬 실행한다(취소 없음).
- 두 모드 모두 D1 Time Travel bookmark, 현재 스키마, 주요 테이블의 집계 건수를 확인·기록한다.
  스키마가 `EXPECTED_TABLES`와 다르면 요약에 남지만 preflight 자체를 실패시키지 않는다 — 새 테이블을
  만드는 migration이 아직 적용되기 전이면 당연히 불일치이기 때문이다. migration 적용 뒤에는 정확히
  일치해야 하며, 다르면 배포를 실패시킨다.

### `preflight`

읽기 전용. D1 bookmark·스키마·집계 건수만 확인하고 아무것도 쓰지 않는다. 배포 전 검토용이다.

### `deploy`

1. `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`이 둘 다 있거나 둘 다 없는지 검증한다(하나만 있으면 실패).
2. `VITE_API_BASE_URL=https://api.offside-lab.com`로 웹을 빌드하고 `check:bundle`을 통과한다.
3. D1 bookmark·스키마·집계 건수(migration 전)를 기록한다.
4. `pnpm --filter @offside/api db:migrate:production` — 등록된 migration을 순서대로 적용한다.
   **이 단계는 되돌릴 수 없다** — 되돌려야 하면 D1 Time Travel bookmark로 복원한다.
5. migration 후 집계 건수와 스키마를 다시 확인한다. 스키마가 `EXPECTED_TABLES`와 다르면 실패한다.
6. `pnpm --filter @offside/api deploy:production`.
7. Google secret이 설정돼 있으면 `wrangler secret bulk`로 API worker에 동기화한다. `ADMIN_EMAILS`
   secret(운영 도구·게시판 관리자)도 있으면 같은 방식으로 옮긴다.
8. `pnpm --filter @offside/web deploy:production`.
9. `tooling/scripts/web-readiness.mjs`로 배포된 웹이 이번에 빌드한 자산(모듈 entry·CSS의
   SHA-256)을 실제로 서빙하는지 확인한다(2회 연속 일치, 요청당 10초·전체 180초 한도, redirect 거부).
10. read-back: `GET $PRODUCTION_API_URL/v1/health` 200, 잘못된 토큰으로 `GET $PRODUCTION_API_URL/v1/profile`이
    401(인증 없는 프로필 GET은 프로필을 만들므로 부르지 않는다), `GET $PRODUCTION_WEB_URL/`가 200이며 본문에 `오프사이드`를 포함.
11. **릴리즈 태그** (`release-tag` 잡, 위 단계가 모두 성공했을 때만): `.github/scripts/release-tag.mjs`가
    기존 `v*` 태그를 보고 `vYYYY.MM.DD.N`(KST 날짜 + 그날 순번)을 정하고, `gh release create`로 배포한
    SHA에 태그와 GitHub 릴리즈를 만든다. 노트는 배포 실행 링크 + 직전 릴리즈 이후 머지된 PR 목록
    (`--generate-notes`). 같은 SHA를 다시 배포하면 새 태그를 만들지 않는다. 이 잡만 `contents: write`
    권한을 갖는다.
12. **앱 OTA** (`app-update` 잡, T-11-010, 위 배포가 성공했을 때만 게시. T-11-824부터 웹 · API 배포와 나란히 설치 · 지문 확인을 하고 게시 직전 `wait-job.mjs`로 그 배포의 성공을 기다린다): 같은 커밋의 앱 JS 번들을
    `eas update --channel production --environment production --platform ios`와 같은 명령의
    `--platform android`로 EAS Update에 올린다. Svelte 웹은 별도로 배포하므로 Expo의 웹 SSR을
    함께 내보내지 않는다. 게시 단계는 명시적 `shell: bash`의 `pipefail`로 내보내기·업로드 실패를
    감지하고, 실패하면 사용자 릴리즈 노트 게시를 막는다. 스토어 앱은 다음
    실행 때 받거나, 앱으로 돌아올 때 받아 두고 '다시 시작' 배너로 바로 적용한다.
    - 직전 production OTA 커밋 이후 `apps/mobile`·`packages`·루트 `package.json`·`pnpm-lock.yaml`이 그대로면
      게시하지 않는다(웹·API만 바뀐 배포에 새 버전 배너가 뜨지 않게).
      판단 전에 `pnpm install`을 한다(eas가 `app.json` 플러그인을 풀어야 조회가 된다).
    - `runtimeVersion`은 `fingerprint` 정책이다. 네이티브(모듈 추가·SDK·`app.json` 네이티브 설정)가 바뀐 커밋은
      런타임이 달라 기존 스토어 앱에 내려가지 않는다 — 그때는 새 스토어 빌드(`eas build`)와 심사가 필요하다.
    - 게시 전에 플랫폼별 `eas fingerprint:generate` 해시를 완료된 production 빌드의
      `runtime.version`과 대조해(`build:list --runtime-version`), 맞는 빌드가 없으면 실패한다. current는 검증된1.1.3 플랫폼별 지문과도 정확히 일치해야 한다.
      preflight도 실제 production 환경으로 이 검사를 수행하지만 OTA를 게시하지 않는다.
      네이티브 변경이 아닌데 이 검사가 실패하면 `eas.json`·`app.json` 수정을 먼저 의심한다.
    - **`apps/mobile/eas.json`은 수정만 해도 런타임이 바뀐다**(fingerprint source `easBuild`). 2026-09-30
      `submit.production.ios.ascAppId` 한 줄 추가(#393)로 iOS `9e9ebda2`→`9243e6d7`, Android
      `965907c7`→`e9d03a9d`가 되어 그날 OTA가 설치된 어느 앱에도 가지 않았다(T-11-013에서 되돌림).
      `ascAppId` 같은 submit 전용 설정도 다음 네이티브(스토어) 빌드 때 함께 넣는다. `.fingerprintignore`로
      `eas.json`을 빼는 것도 그 자체로 해시를 바꾸므로 새 스토어 빌드와 같이 할 때만 한다.
    - GitHub `production` 환경 secret `EXPO_TOKEN`(expo.dev → Access tokens)이 없으면 호환성 검증을 할 수 없어 실패한다.
    - 되돌리기: `cd apps/mobile && npx eas-cli@latest update:rollback` 또는 이전 커밋으로 다시 `eas update`.
    - 앱 OTA가 아직 안 간(또는 옛 런타임) 앱도 한동안 남으므로 API는 하위 호환을 유지한다.

13. **에이전트 Worker** (`agents-release` 잡, T-11-824): `offside-agents`는 웹 · API와 따로 배포된다(11-02~11-17에 머지된
    변경이 배포되지 않아 KPI 원천 5개가 비었다). `agents-drift.mjs`가 마지막 Worker 배포 시각 뒤에 main에 들어온
    `apps/agents` 커밋을 찾는다. 저장소 변수 `AGENTS_AUTO_DEPLOY=1`이면 `wrangler deploy`로 올리고, 아니면 경고만 남긴다.
    이 Worker는 `workers_dev: false` + 커스텀 도메인이라 존 권한 없는 지금의 배포 토큰으로는 실패할 수 있다 — 토큰에
    Zone · Workers Routes 읽기를 더한 뒤 변수를 켠다. 그 전에는 경고가 뜨면 `apps/agents`에서 `wrangler deploy`를 직접 한다.
14. **배포 뒤 확인** (`release-watch` 잡, T-11-824): 새 API가 트래픽을 받은 지 10분이 지나면 `release-watch.mjs`가
    - `/v1/status` 5분 칸으로 배포 뒤 오류율 · 느린 요청을 배포 전 1시간과 비교한다(오류율은 1%와 배포 전 2배 중 큰 값,
      느린 요청은 5%와 2배 중 큰 값을 넘으면 문제, 배포 뒤 요청이 200건 밑이면 비율로는 판정하지 않는다).
    - 운영 지표 DB `client_errors`에서 배포 전 사흘 안에 없던 앱 오류 지문을 센다(20건 이상이면 문제). 메시지 원문은 옮기지 않는다.
    - API 상태 · 서버 상태 화면 · 웹 첫 화면을 부른다.
      결과(OTA · 에이전트 Worker 상태 포함)를 디스코드 운영 배포 채널로 보내고 문제가 있으면 잡을 실패시킨다. 자동으로 되돌리지 않는다.

실패한 단계 이후의 단계는 실행되지 않는다(예: web-readiness 실패 시 read-back을 하지 않음). 자동 롤백은 없다 —
배포 뒤 확인이 문제를 알리면 사람이 판단해서 수정 배포하거나 아래 "되돌리기"를 실행한다. DB까지 되돌려야 하면
`wrangler d1 time-travel restore`(그 시점 이후의 사용자 데이터는 사라진다).

## 되돌리기 (`mode=rollback`, T-11-824)

웹 · API에 문제가 났는데 고친 배포가 바로 나가기 어려울 때 쓴다. `confirmation`은 `ROLLBACK_PRODUCTION`, `expected_sha`는
현재 main SHA를 넣는다(값은 검사하지 않는다).

- `offside-api` · `offside-web` · `offside-og` Worker를 지난 배포의 버전으로 돌린다. 운영 배포는 API에 버전을 셋 만든다
  (코드 배포 뒤 Google · 관리자 비밀값 동기화가 하나씩 더 만든다). 그래서 "바로 전 버전"이 아니라 마지막 코드 배포 바로 앞의
  버전(지난 배포의 코드와 비밀값)을 `rollback-target.mjs`가 고른다. 한 번에 한 배포만큼 가고, 다시 실행하면 한 칸 더 간다.
- **D1은 되돌리지 않는다.** 확장 → 전환 → 정리 규칙을 지킨 배포(옛 코드가 새 스키마에서 도는 배포)만 안전하다. 마이그레이션이
  옛 코드를 깨는 배포였다면 되돌리기 대신 수정 배포를 낸다.
- **앱 OTA는 따로 되돌린다:** `cd apps/mobile && npx eas-cli@latest update:republish --group <직전 그룹 ID>`(플랫폼별).
- 에이전트 Worker와 운영 지표 대시보드는 건드리지 않는다.
- 끝나면 health · 웹 첫 화면을 다시 읽고, 디스코드 운영 배포 채널에 "운영 되돌리기 실행 결과"가 온다. 원인을 고친 커밋을
  main에 넣고 평소처럼 `mode=deploy`를 실행하면 다시 앞으로 간다.

## 앱 버전 규칙 (2026-10-02)

`apps/mobile/app.json`의 `version`은 `1.<시즌>.<빌드>`로 쓴다.

| 자리       | 의미                                                         | 올리는 때                                        |
| ---------- | ------------------------------------------------------------ | ------------------------------------------------ |
| 메이저 `1` | 고정                                                         | 앱을 갈아엎는 수준의 변화가 아니면 올리지 않는다 |
| 가운데     | 시즌 번호 — `1.0.x` 프리시즌, `1.1.x` 시즌 1, `1.N.x` 시즌 N | 그 시즌에 처음 내는 스토어 빌드                  |
| 끝자리     | 같은 시즌 안의 스토어 빌드                                   | 네이티브 변경으로 새 스토어 빌드가 필요할 때     |
| 빌드 번호  | EAS가 관리(`appVersionSource: remote`, `autoIncrement`)      | 빌드마다 자동                                    |

- JS만 바뀐 수정은 OTA로 내보내고 버전을 올리지 않는다. 시즌 중 업데이트는 대부분 이쪽이다.
- `version`도 fingerprint에 들어가므로 **버전을 올린 빌드부터 OTA 런타임이 바뀐다**. 새 시즌 빌드(`1.N.0`)를
  낸 뒤의 OTA는 옛 시즌 빌드에 가지 않으니, 시즌 경계마다 스토어 업데이트를 안내한다(T-11-042).
- 버전은 "그 시즌에 처음 낸 빌드" 기준이다. 심사가 늦어 새 시즌이 옛 버전 앱으로 잠깐 시작해도 게임은 그대로 돈다.
- 서버의 시즌 룰셋·콘텐츠 팩 버전과는 별개 체계다. 앱 버전과 맞추지 않는다.
- 시즌 1 개막 빌드는 `1.1.0`이다(GA4, PR #414와 함께). 원래 `1.0.1`로 준비하던 빌드다.

### 스토어 업데이트 안내 (T-11-042)

- `GET /v1/app/version`이 플랫폼별 최소 버전(`min`) · 최신 버전(`latest`)과 스토어 주소를 준다
  (`apps/api/src/routes/appVersion.ts`의 `APP_VERSIONS`). 앱은 켤 때·앱으로 돌아올 때 확인해 OS 팝업으로 묻는다(T-11-464).
  - 이 앱 버전이 `latest`보다 낮으면 '나중에' · '업데이트' 팝업. '나중에'(또는 스토어에 갔다 그냥 돌아옴) 뒤에는 같은
    `latest`로 사흘 동안 다시 묻지 않는다.
  - `min`보다 낮으면 '업데이트'만 있는 팝업. 닫을 수 없고 앱으로 돌아올 때마다 다시 뜬다.
- **스토어 빌드가 출시되면 그 플랫폼의 `latest`를 올린다.** 시즌 빌드처럼 옛 버전을 더 받지 않을 때만 `min`도 올린다.
- **`latest` · `min`은 그 빌드가 그 플랫폼 스토어에 실제로 올라간 뒤에 올린다.** 먼저 올리면 받을 수 없는 업데이트를
  안내한다. Play 공개 전에는 테스터가 받는 비공개 테스트 트랙이 그 스토어다. iOS·안드로이드 심사 시점이 다르면 따로 올린다. 응답은 5분 캐시라 반영까지 최대 10분(서버 캐시 5분 + 앱 메모 5분) 걸린다.
- 이 안내 자체가 옛 빌드에 OTA로 들어가 있어야 하므로, 새 시즌 버전으로 올리기 전의 빌드 런타임에 먼저 배포한다
  (`1.0.0`에는 `1.1.0` 빌드 전에 운영 배포로 들어간다).

## `tooling/scripts/production-release.mjs`

read-only 보고 유틸리티. 시즌/manifest 관련 커맨드(`seasons`, `plan`, `plan-end`, `proposal`,
`expect-version`)는 대응하는 테이블이 사라져 전부 제거했다. 남은 커맨드:

- `bookmark <wrangler-json>` — Time Travel 응답에서 bookmark 문자열을 찾아 `$GITHUB_STEP_SUMMARY`에 남긴다.
- `schema <wrangler-json>` — 테이블 목록을 `EXPECTED_TABLES`(profiles/sessions/auth_attempts/
  audit_log/idempotency)와 비교해 `true`/`false`를 stdout에 쓰고 요약에 남긴다. 실패시키지 않는다
  — 워크플로가 migration 전/후 어느 시점인지에 따라 이 값을 어떻게 쓸지 결정한다.
- `counts <wrangler-json>` — 집계 count 쿼리 결과를 정리해 요약에 남긴다.

테스트는 `tooling/scripts/production-release.test.mjs` (`pnpm --filter @offside/scripts test`).

## 사전 확인

1. 배포할 main SHA가 CI(`ci.yml`)의 최근 성공한 main push와 같은 계보인지 확인한다.
2. 운영 Worker/D1 이름·ID를 확인한다 — `offside-api`/`offside-web`, D1 `offside-production`
   (`2cfe462c-204e-4842-805c-5840fc9b1758`). 원격 DB는 스키마·집계 건수만 읽고 개별 프로필/세션
   내용은 출력하지 않는다.
3. migration 적용 전 Time Travel bookmark를 확보한다. 계정별 보존 기간을 확인하며 무기한 백업으로
   오인하지 않는다. 일일 백업 · 복원 검증은 `d1-backup-verify.yml`(T-11-777)이 따로 돈다.

## 최초 cutover (완료)

풀타임 전환의 첫 `deploy`가 `0015`로 원작 게임 테이블을 드롭했다(2026-09-24). 당시 절차는
[fulltime-cutover.md](fulltime-cutover.md)에 기록으로 남아 있다.

## 운영 DB 마이그레이션 (2026-11-08)

배경: T-11-663(#1099)이 `careers` 인덱스 14개를 한 마이그레이션(0159)에서 지우고 다시 만들었다. 01:16 KST에 마이그레이션이
30초 동안 DB를 붙잡다가 `D1 DB storage operation exceeded timeout which caused object to be reset`(7429)로 끊겼고,
01:15~01:20 5분 칸에 요청 2,906건 중 느린 요청 1,748건 · 오류 390건(평균 44초)이 났다. 마이그레이션은 실제로는 적용돼
`d1_migrations`에 기록이 남았지만 배포는 실패로 멈춰 Worker는 옛 코드 그대로였다. 옛 코드의 명예의 전당 쿼리가 조건이 바뀐 부분
인덱스를 `INDEXED BY`로 찾다가 실패해 `/v1/hof`가 전부 503이 됐고, 같은 SHA로 배포를 다시 돌려 01:22쯤 회복했다.

### 배포 전

- 마이그레이션이 건드리는 표의 운영 행 수를 확인한다(`SELECT COUNT(*)`는 피크 밖에서, 큰 표는 `sqlite_stat1`이나 최근 집계로).
- 수십만 행 이상인 표에 인덱스를 만들거나 다시 만드는 문장은 한 마이그레이션에 2개까지만 넣는다. 테이블을 다시 쓰는 변경(열
  타입 변경 · 테이블 재생성 · 대량 UPDATE)도 같은 무게로 본다.
- 이런 배포는 KST 19시부터 24시를 피하고 새벽 3시부터 7시에 낸다. PR 본문에 표 · 행 수 · 인덱스 수를 적는다.
- 확장 → 전환 → 정리로 나눈다. 인덱스의 열 · 조건을 바꿀 때는 새 이름으로 추가(1차 배포) → 새 이름을 쓰는 코드(같은
  배포 또는 2차) → 옛 인덱스 삭제(그다음 배포). 같은 이름 DROP + CREATE는 옛 코드가 바로 깨진다.

PR 검사 `Migration weight guard`(T-11-667, `.github/scripts/migration-guard.mjs`)가 위 두 규칙(큰 표 작업 2개 상한, 같은 이름
DROP + CREATE 금지)을 막는다. 큰 표 목록은 2026-11-08 운영 `max(rowid)` 5만 이상인 13개다. 계획한 예외는 마이그레이션 파일에
`-- migration-guard: allow <이유>`를 넣으면 경고만 남긴다.

### 마이그레이션 단계가 실패하면

1. 진행 중인 배포 run이 있는지 본다(`gh run list --workflow deploy-production.yml`). 다른 세션이 이미 다시 돌리고 있으면
   기다린다.
2. 운영 D1에서 실제 상태를 읽는다.
   - `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 3`
   - `SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='<표>'`
3. 적용됐으면 같은 SHA로 `mode=deploy`를 다시 돌린다(또는 실패한 잡만 다시 실행). 적용된 마이그레이션은 건너뛰고 Worker
   코드까지 올라간다.
4. 적용되지 않았으면 원인(무게 · 잠금 · SQL)을 고친 마이그레이션을 새 PR로 낸다. 같은 마이그레이션을 그대로 다시 돌리지 않는다.
5. `/v1/status` 5분 칸과 마이그레이션이 건드린 표를 쓰는 API(이번엔 `/v1/hof`)를 직접 불러 회복을 확인한다.

## 실패 시 점검 순서

- `expected_sha` 불일치: 최신 main SHA로 다시 실행한다. 다른 브랜치/오래된 SHA를 강제로 배포하지 않는다.
- Google secret 절반만 설정: 워크플로가 그 단계에서 멈춘다. 두 secret을 모두 채우거나 모두 비운다.
- migration 후 스키마 불일치: 배포를 중단하고 원인을 조사한다. 강제로 다음 단계를 진행하지 않는다.
- migration 단계 실패(타임아웃 · 7429 리셋 등): 실패로 믿지 말고 위 "마이그레이션 단계가 실패하면" 순서대로 실제 적용 여부부터 본다.
- web-readiness 실패(자산 전파 지연): 몇 분 뒤 워크플로를 다시 실행하거나, Cloudflare 대시보드에서
  실제 배포된 Worker 버전을 확인한다. 이 gate를 끄거나 이전 해시를 허용해 진행하지 않는다.
- release-tag 실패: 운영 배포 자체는 끝난 상태다. 워크플로를 다시 돌리지 말고(같은 SHA면 앱은 그대로
  재배포된다) 원인을 고친 뒤 실패한 잡만 다시 실행한다(Re-run failed jobs).
- read-back 실패: API/web 로그와 CORS·health 응답을 직접 확인한다. 필요하면 `preflight`를 다시
  돌려 현재 상태를 읽기 전용으로 점검한다.

## 이전 시즌 승격 이력 (마이그레이션 0015로 무의미해짐)

이 파일의 이전 버전에는 시즌 1의 ruleset/content pack 승격(1.1.0/0.3.0 → … → 2.0.0/0.7.0) 각각의
실행 절차와 배포 기록이 있었다. `service_seasons` 테이블 자체가 드롭됐으므로 그 절차는 더 이상
실행할 수 없다. 과거 배포 시각·Worker 버전·검증 기록이 필요하면 git 이력에서 이 파일을 찾는다.

## 새 네이티브 버전 심사 중의 OTA

`STORE_BUILDS`(`.github/scripts/ota-store-runtime.mjs`)는 플랫폼별 실제 출시 버전·네이티브 기준 커밋·런타임을 기록한다.
새 스토어 빌드가 심사 중이면 이 값을 먼저 올리지 않는다. `current`와 옛 버전 경로(`targets`)의 OTA 잡은 깨끗한 일회용 체크아웃에서
해당 기준의 `app.json`·`app.config.js`·`eas.json`·플러그인·로컬 네이티브 모듈만 복원한 뒤 현재 JS를 번들링한다.
새 Game Center/Play Games 모듈이 없는 기존 앱은 해당 UI를 숨기며, 현재 게임·저장·API 코드는 유지한다.
복원 후에도 계산한 지문과 완료된 스토어 빌드의 지문을 검증한다. 지문을 덮어써 호환 검사를 우회하지 않는다.
npm 네이티브 모듈(`package.json` 의존성)은 복원 대상이 아니므로 `prepare-ota-legacy.mjs`의 `NATIVE_ADDED`에 처음 실린 스토어 버전과 함께 적는다.
그 버전보다 옛 스토어 빌드 경로(`current` 포함)는 그 모듈을 빼고 잠금 파일을 그 자리에서 맞춘다. 앱 JS는 모듈이 없으면 그 기능을 끈다(T-11-738 1.1.10 `expo-audio`).
네이티브 코드를 고치는 pnpm 패치(`pnpm-workspace.yaml`의 `patchedDependencies`, `patches/`)도 지문에 들어가므로 `NATIVE_PATCHED`에 처음 실린 스토어 버전과 함께 적는다.
그 버전보다 옛 스토어 빌드 경로는 패치 없이 설치한다(T-11-750 1.1.11 Reanimated ANR 패치).

### 네이티브 지문 검사 (PR, T-11-824)

PR 검사 `Native fingerprint guard`(`.github/scripts/native-guard.mjs`, 앱이 영향받는 PR만)가 운영 배포 전에 막는다.

- `apps/mobile/package.json`에 새로 더한 네이티브 모듈이 `NATIVE_ADDED`에 없으면 실패한다(11-17 효과음 OTA 크래시).
- `pnpm-workspace.yaml`에 새로 더한 네이티브 패키지 패치가 `NATIVE_PATCHED`에 없으면 실패한다.
- 지문에 들어가는 설정(`NATIVE_PATHS` · `.fingerprintignore`)을 바꾸면 실패한다(11-04 plugins 주석 한 줄). 다음 스토어 빌드와
  함께 내는 의도한 변경이면 PR에 `native-change` 라벨을 붙이고 검사를 다시 돌린다(라벨은 실행할 때 읽는다).

### OTA 경로 정리 (T-11-824)

경로(플랫폼 × 스토어 버전)마다 OTA 잡이 하나씩 돌고, 경로마다 `prepare-ota-legacy.mjs`에 예외가 붙는다. 한 달에 한 번쯤
`node .github/scripts/ota-lane-usage.mjs`(Cloudflare 읽기 자격 필요, 운영 피크 밖)로 최근 7일 알림 기기 기준 경로별 비율을 본다.
2% 밑인 옛 경로가 정리 후보다(알림을 켠 기기만 잡혀 안드로이드는 표본이 작다). 정리는 운영자가 정한다:
그 버전보다 높게 `APP_VERSIONS.min`을 올려 닫을 수 없는 업데이트 팝업을 띄우고, 다음 배포에서 matrix · `targets`를 뺀다.

스토어에서 새 버전이 실제 제공되면 그 플랫폼의 `STORE_BUILDS`와 `APP_VERSIONS.latest`를 함께 갱신한다.
기준 커밋은 CI의 전체 이력에서 조회할 수 있는 main 커밋을 사용한다. iOS와 Android의 승인 시점이 다르면 각각 반영한다.
반영 전까지 새 버전 앱은 OTA를 받지 못하므로, 출시(Android는 단계적 출시 100%)를 확인한 날 바로 올린다. 밀려난 버전은 `targets`와 matrix에 경로로 옮긴다.
