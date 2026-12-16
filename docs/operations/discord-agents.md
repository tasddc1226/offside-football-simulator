# 에이전트 팀 · 운영 알림 디스코드 (T-11-576 · T-11-578)

에이전트 네 역할(이운재 · 박지성 · 손흥민 · 안정환)과 운영 알림은 디스코드 서버 OFFSIDE Lab에서 돈다. 2026-10-29 슬랙(Offside-Lab)에서 옮기고 슬랙 쪽 코드 · 비밀값을 걷어냈다. 결정 배경은 [ADR-015](../adr/ADR-015-slack-agent-team.md)의 "디스코드 이전"을 본다.

## 구조

- **봇은 하나다.** 디스코드 앱 하나(봇 토큰 하나)가 채널마다 웹훅(`offside-agents`)을 만들고, 역할 이름을 웹훅 `username`으로 바꿔 쓴다. 역할마다 앱을 만들지 않는다.
- **받기는 게이트웨이.** 디스코드는 일반 글을 HTTP로 보내 주지 않는다. Durable Object `DiscordBridge`(객체 하나)가 게이트웨이 웹소켓을 붙잡고, 1분 알람과 5분 cron이 끊긴 연결을 다시 잇는다(RESUME).
- **에이전트 코드는 그대로다.** 코드는 슬랙 시절의 Web API 모양(`chat.postMessage` · `chat.update` · `reactions.add` · Block Kit 버튼)으로 부르고, `apps/agents/src/bridge.ts`가 디스코드로 옮긴다. 마크다운 표는 코드 블록으로, 2,000자가 넘는 답은 여러 글로 나눈다.
- **부르는 법**
  - 봇을 멘션하면(`@봇 …`) 주장(박지성)이 맡는다.
  - 특정 역할은 지금처럼 한글 이름으로 부른다(`@이운재 …`).
  - 스레드는 원글에서 열리고, 스레드 ID가 원글 ID와 같아서 `thread_ts` 자리에 그대로 들어간다.
- **버튼:** 승인 버튼은 Interactions Endpoint(`/discord/interactions`)로 온다. 운영자가 아니면 그 사람에게만 보이는 거절 답을 준다. 버튼 값은 `custom_id`(100자)에 다 들어가지 않아 브리지 저장소에 두고 열쇠만 보낸다.
- **알림 웹훅:** GitHub Actions(`slack-*.yml`)와 운영 API(결제 · 컵 · 리그 알림)는 디스코드 웹훅으로만 보낸다(글 하나, 멘션 끔). 워크플로 · 스크립트 · 비밀값 이름(`SLACK_*_WEBHOOK` · `BILLING_SLACK_WEBHOOK`)은 슬랙 시절 그대로다. 비밀값은 값을 읽을 수 없어 이름을 바꾸려면 웹훅을 다시 넣어야 한다.

## 1. 디스코드 서버와 앱 만들기 (운영자)

1. **서버를 만든다.** 디스코드 앱에서 새 서버를 만든다(예: `OFFSIDE Lab`).
2. **개발자 모드를 켠다.** 사용자 설정 → 고급 → 개발자 모드를 켠다. 서버 이름과 내 프로필을 우클릭해 **서버 ID**와 **내 사용자 ID**를 복사해 둔다.
3. **앱을 만든다.** [개발자 포털](https://discord.com/developers/applications)에서 New Application을 누른다(예: `OFFSIDE Agents`).
   - General Information의 **Application ID**와 **Public Key**를 복사한다.
   - Bot 탭에서 Reset Token으로 **봇 토큰**을 받는다. 토큰은 아래 4단계에서 터미널에 직접 넣고, 채팅이나 파일에 옮기지 않는다.
   - 같은 탭의 Privileged Gateway Intents에서 **Message Content Intent**를 켠다.
   - Public Bot은 끈다.
4. **봇을 서버에 초대한다.** 아래 주소에서 `<APP_ID>`를 바꿔 연다.

   ```
   https://discord.com/oauth2/authorize?client_id=<APP_ID>&scope=bot&permissions=309774601296
   ```

   초대 주소가 주는 권한은 다음과 같다.
   - 채널 보기 · 관리, 웹훅 관리
   - 메시지 보내기 · 기록 읽기, 링크 첨부
   - 반응 달기
   - 공개 스레드 만들기, 스레드에 메시지 보내기

## 2. Worker 값과 버튼 주소

1. `apps/agents/wrangler.jsonc` vars에 서버 · 앱 · 채널 값을 둔다. 모두 비밀값이 아니다.
   - `DISCORD_APP_ID` · `DISCORD_PUBLIC_KEY` · `DISCORD_GUILD_ID`
   - `OPERATOR_USER_ID`(서버 주인), `DESK_CHANNEL`, `APPROVAL_CHANNEL`, `ALERT_CHANNELS`
2. 에이전트 Worker를 배포한다(`pnpm --filter @offside/agents exec wrangler deploy`).
   운영 배포(Production Release)의 `agents-release` 잡이 배포 안 된 `apps/agents` 변경을 찾아 경고하고, 저장소 변수
   `AGENTS_AUTO_DEPLOY=1`이면 직접 올린다(T-11-824, [운영 배포 런북](production-release.md) 13번).
3. 개발자 포털 General Information의 **Interactions Endpoint URL**에 `https://agents.offside-lab.com/discord/interactions`를 넣고 저장한다. 디스코드가 서명한 확인 요청을 보내 통과해야 저장된다.

## 3. 채널 · 웹훅 · 비밀값 (운영자가 한 번 실행)

```bash
# 개발자 포털 Bot 탭에서 Reset Token으로 받은 토큰을 복사한 뒤
DISCORD_BOT_TOKEN=$(pbpaste) node apps/agents/scripts/discord-setup.mjs
pbcopy < /dev/null   # 클립보드 비우기
```

1. 봇 토큰은 `DISCORD_BOT_TOKEN`으로 받고, 없으면 숨김 입력으로 묻는다.
2. 채널 7개와 알림 채널 웹훅(`offside-notify`)을 만든다. 이미 있으면 그대로 쓴다.
   - 에이전트 채널: `agent-desk`, `agent-approvals`
   - 알림 채널: `offside-alerts`, `offside-daily`, `offside-purchases`, `offside-feedback`, `offside-releases`
3. 표준 입력으로 비밀값을 넣는다.
   - 에이전트 Worker: `DISCORD_BOT_TOKEN`
   - GitHub: `SLACK_*_WEBHOOK` 5개
   - 운영 API: `BILLING_SLACK_WEBHOOK`
   - 운영자 기기: `~/.config/offside-ops/hooks.json`(스토어 메일 알림)
4. 마지막 줄에 운영자 ID(서버 주인)와 채널 ID를 찍는다. 토큰과 웹훅 주소는 화면에 찍지 않는다.

Cloudflare 대시보드 알림(플랫폼 알림 5개 · 모니터 5개)은 저장소 밖이다. 대상 "OFFSIDE Discord infrastructure alerts"(종류 Discord)가 `#offside-alerts`의 `cloudflare` 웹훅으로 보낸다. 봇이 만든 `offside-notify`는 디스코드 화면에서 주소를 복사할 수 없어(앱이 만든 웹훅) 채널 설정 → 연동에서 따로 만들었다. Cloudflare 웹훅 대상은 주소를 고칠 수 없어서, 바꾸려면 새 대상을 만들고 알림마다 "대상 관리"에서 옮긴다.

## 4. 확인

`AGENTS_READ_TOKEN`이 있으면 연결 상태를 본다. 응답에 `socket: true`, `session: true`가 보이면 게이트웨이가 붙은 것이다.

```bash
curl -sS -X POST -H "Authorization: Bearer $AGENTS_READ_TOKEN" \
  'https://agents.offside-lab.com/internal/run?job=discord-status'
```

1. **역할 부르기:** `#agent-desk`에 `@이운재 …` · `@박지성 …` · `@손흥민 …` · `@안정환 …`를 쓴다. 스레드가 열리고 그 이름으로 답이 와야 한다(2026-10-29 네 역할 모두 확인).
2. **봇 부르기:** 봇을 멘션하면 박지성 이름으로 답이 와야 한다.
3. **멈춤:** 스레드에서 `@박지성 멈춰`를 쓰면 대기열이 비워져야 한다.
4. **승인 버튼:** 승인 카드의 버튼을 누르면 처리 결과 줄로 바뀌어야 한다.

## 다른 스레드의 작업 카드 닫기 (T-11-876)

`card_update`는 부른 스레드의 카드만 고친다. 디스코드로 옮기기 전 슬랙 스레드에 묶인 카드처럼 그 스레드에서 부를 수 없는 카드는 주장(박지성)의 `cards_list` · `cards_close` · `cards_reopen`으로 닫는다(`apps/agents/src/cardBulk.ts`).

- **누가:** 운영자가 박지성을 직접 부른 글에서만 쓸 수 있다. 유저 반응 · 문의 · 리뷰 정리와 에이전트끼리 넘긴 일에는 이 도구가 없다.
- **어떻게 고르나:** 장부의 키(`<채널>:<스레드>`)가 정확히 같은 카드만 닫는다. 제목으로 찾지 않는다. 한 번에 30개까지 닫고, 이미 닫힌 카드와 장부에 없는 키는 건너뛰고 답에 적는다.
- **옛 슬랙 스레드 카드:** 채널 ID가 디스코드 ID(숫자)가 아니면 옛 카드로 본다. 원래 스레드에 글을 올리지 않고 닫힘만 저장한다. 닫으면 아침 목록에서 빠지고, 결론은 `recall`로 찾을 수 있다. 장부에는 35일 남는다.
- **쓰는 법(`#agent-desk`에서)**
  1. `@박지성 옛 슬랙 스레드에 묶인 열린 카드 목록을 키와 함께 보여 줘`
  2. `@박지성 방금 목록의 옛 슬랙 카드를 전부 닫아 줘. 결론: 디스코드로 옮기기 전 카드라 정리` 또는 키를 적어서 `@박지성 카드 <채널>:<스레드>, <채널>:<스레드> 닫아 줘. 결론: …`
- **되돌리기:** 닫은 지 35일 안이면 `@박지성 닫힌 카드 목록 보여 줘`로 키를 확인하고 `@박지성 카드 <채널>:<스레드> 다시 열어 줘`라고 쓴다. 상태는 보류로 돌아오고(접수 · 조사 · 수정도 고를 수 있다) 아침 목록에 다시 나온다. 디스코드 스레드의 카드는 그 스레드에서 `@박지성 이 카드 다시 열어 줘`라고 해도 된다.

## 신고 알림 · 새 이름 점검 (T-11-616)

- **새 신고 알림(운영 API).** 5분 cron(`apps/api/src/cron/reportAlert.ts`)이 이름 · 채팅 · 게시판 댓글 · 팀 댓글 신고 중 마지막 알림 뒤에 들어온 것을 한 글로 묶어 알림 웹훅(`BILLING_SLACK_WEBHOOK`, 결제 · 컵 · 리그 경보와 같은 채널)에 보낸다. 신고 요청 안에서 보내지 않아 알림이 실패해도 신고는 저장되고, 보내지 못하면 다음 틱이 같은 구간을 다시 보낸다. "어디까지 알렸는지"는 `app_meta`의 `report-alert:cursor` 한 줄이다(신고가 없는 틱은 쓰지 않는다). 글에는 이름 · 대상 ID · 사유 코드만 있고 채팅 · 댓글 본문은 없다. 운영 환경에서만 돈다. 다시 신고하면 열린 이름 신고의 시각이 갱신되므로(`reportName`) 같은 사람이 같은 이름을 다시 신고하면 다음 틱에 다시 알릴 수 있다.
- **새 이름 점검(에이전트 Worker).** 매일 08:50 KST 정기 작업에서 `apps/agents/src/nameCheck.ts`가 운영 API `GET /v1/internal/agents/names`(`AGENTS_READ_TOKEN`)로 마지막 점검 뒤에 새로 정하거나 바뀐 닉네임 · 구단 이름 · 감독 이름을 읽어 Haiku로 분류하고, 의심되는 이름만 `#agent-desk`에 올린다. 가리거나 바꾸지 않는다(처리는 운영 도구). 새 이름이 없으면 모델을 부르지 않고, 한 번에 읽는 이름은 프로필 · 구단 행 200개(이름 최대 400개)까지이며 넘치면 다음 점검이 이어 본다. 이름 시각은 `profiles.nickname_set_at` · `owner_teams.name_changed_at`이고 이 기능 전 이름은 null이라 점검하지 않는다.
- **점검:** `POST /internal/run?job=name-check&dry=1`(`AGENTS_READ_TOKEN`)은 읽기만 하고 읽은 이름 수를 돌려준다(모델 · 글 · 커서 없음). `dry` 없이 부르면 실제로 점검하고 커서를 옮긴다.

## 바로 알릴 것을 외부 웹훅으로 보내기 (T-11-875)

운영자가 디스코드를 바로 보지 못할 때를 위해, 눌러야 하는 카드와 사건이 새로 생기면 에이전트 Worker가 외부 웹훅 하나를 부른다(`apps/agents/src/orcaWake.ts`). 받는 쪽은 Orca 봇의 웹훅 자동화다. 디스코드 글과 승인 절차는 그대로다.

- **켜기:** 비밀값 `ORCA_WEBHOOK_URL`에 웹훅 주소를 넣는다. 배포 없이 바로 적용된다. 주소가 곧 인증이라 채팅 · 파일 · PR에 옮기지 않는다.

  ```bash
  pnpm --filter @offside/agents exec wrangler secret put ORCA_WEBHOOK_URL
  ```

- **끄기:** 비밀값을 지운다. 값이 없으면 아무것도 부르지 않는다.

  ```bash
  pnpm --filter @offside/agents exec wrangler secret delete ORCA_WEBHOOK_URL
  ```

- **보내는 것**
  - 새 승인 카드(`kind: approval`): 머지(`merge`) · 운영 배포(`deploy`) · 작업 시작(`start`) · 스토어 리뷰 답글(`review_reply`) · 고객 문의 답장(`support_reply`).
  - 새 사건(`kind: incident`): 서버 상태 감시가 연 사건(`watch`, 6시간에 한 번)과 경보 첫 정리가 사건으로 판정한 것(`alert`, 첫 줄 `사건:`).
- **보내지 않는 것:** 버튼을 눌러 카드가 고쳐질 때, "승인 대기 N건" 묶음, 사건이 아닌 경보와 복구 안내(✅), 새 신고 알림, 아침 목록 · 주간 회고.
- **본문(JSON, POST)**

  ```json
  {
    "v": 1,
    "source": "offside-agents",
    "kind": "approval",
    "sub": "merge",
    "role": "dev",
    "title": "머지 승인 PR #1234",
    "url": "https://discord.com/channels/<서버>/<채널>/<메시지>",
    "id": "approval:<메시지 ID>",
    "at": "2026-12-03T01:00:00.000Z"
  }
  ```

  - `title`은 정해진 종류 이름에 PR 번호나 커밋 앞 7자만 붙인다. 작업 이름 · 리뷰 · 문의 · 경보 원문은 유저 글이 섞일 수 있어 넣지 않는다. 메일 주소 · 프로필 ID · 토큰도 없다.
  - `url`은 승인 카드 글이나 사건 스레드다. 서버 상태 감시 사건은 조사 글이 몇 분 뒤에 올라오므로 `#agent-desk` 채널 링크다.
  - `id`는 같은 건에 늘 같다(`approval:<카드 메시지 ID>` · `incident:<경보 스레드 ID>` · `incident:watch:<연 시각>`). 받는 쪽에서 중복을 거를 때 쓴다.

- **한 번만 · 상한:** 같은 `id`는 한 번만 보낸다. 한 시간에 사건 3건 · 전체 20건까지만 보내고 넘는 것은 버린다(디스코드에는 그대로 올라온다).
- **실패해도 그대로:** 디스코드 글을 올린 뒤에 부르고 3초 안에 답이 없으면 끊는다. 실패한 건은 다시 보내지 않는다(아침 요약이 다룬다). 로그에는 종류와 응답 코드만 남고 주소는 남지 않는다.

## 비용

브리지 객체는 웹소켓을 붙잡고 있어서 늘 깨어 있다(128MB 기준 한 달 약 33만 GB-초). 유료 플랜에 포함된 40만 GB-초 안이지만 다른 객체와 합쳐 넘으면 넘은 만큼 나온다. 디스코드 자체는 무료이고 메시지 보관 기한이 없다.

## 슬랙을 닫은 기록 (2026-10-29)

1. **Cloudflare 알림:** 플랫폼 알림 5개 · 모니터 5개를 디스코드 대상으로 옮겼다. 슬랙 대상 "OFFSIDE Slack infrastructure alerts"는 쓰는 알림이 없다.
2. **Worker 비밀값:** `SLACK_*_BOT_TOKEN` · `SLACK_*_SIGNING_SECRET` 8개를 지웠다.
3. **코드(T-11-578):** 슬랙 이벤트 · 버튼 주소(`/slack/*`), 슬랙 클라이언트 · 서명 확인, `CHAT_PLATFORM` · `AGENT_APP_IDS` · `AGENT_BOT_USERS`, 슬랙 앱 manifest(`tooling/slack-agents`)를 지웠다. 알림 웹훅은 슬랙 주소를 거절한다.
4. **저장소 밖에 남은 것:** 슬랙 워크스페이스 Offside-Lab과 슬랙 앱 4개. 지우는 일은 운영자가 슬랙에서 직접 한다(앱: api.slack.com/apps → 앱 → Delete App, 워크스페이스: 워크스페이스 설정 → 워크스페이스 삭제).

슬랙으로 되돌리려면 이 커밋들을 되돌리고 슬랙 앱 · 비밀값을 다시 만들어야 한다.
