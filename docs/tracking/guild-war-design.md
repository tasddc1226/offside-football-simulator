# 길드 대항전 설계 (기획 6장 구체화)

2026-12-12 · 상태: **설계 승인, 코드 없음**(T-11-930) · 정본 기획: [`guild-community-plan.md`](guild-community-plan.md) 6장 · 11장 결정 14~16(17은 그대로)

> **결정(2026-12-12)**: 오너가 8장의 추천안 10개를 모두 승인했다. 화면 이름은 "길드 대항전", 이벤트형 대항전은 버리고 단일 조
> 시범 기로 시작, 시범 기는 자격 길드 4개 · 승강은 14개(각 2주 연속), 자격 길드는 대표 자격 길드원 5명 이상 + 활동 길드원 5명 이상,
> 성과 보조 점수는 주간 미션 진행 ÷ 활동 길드원 기준 목표, 명단은 계산 시각까지 변경 가능 + 실제 선발 + 비공개 시드, 기 시작 때 팀 시즌
> 고정, 알림은 대표 + 길드장 · 부길드장에게 주제 `league`로, 0단계 자격 카드는 5명 이상 길드에만, 0단계는 바로 · 본 구현은 자격 길드가
> 3개 보일 때 시작한다.

코드 근거는 2026-12-12 main에서 다시 확인했다. 줄 번호는 금방 어긋나므로 저장소 기준 파일 경로와 함수 · 상수 이름으로 적는다.
테스트 · 시뮬레이션은 돌리지 않았다(7.2에서 구현 때 돌릴 것을 정한다).

## 1. 한 줄 요약

**길드 대항전은 대표 5명의 구단 경기 5판(기존 `simulateMatch`, 비공개 시드)에 주간 미션 진행률 비교 1점을 더해 주 2라운드로 겨루는
5주 주기 리그다.** 밸런스 키 `guildWarOpen`(0 없음 · 1 자격 카드만 · 2 신청 · 탭 · cron)으로 꺼진 채 만든다. 자격 길드 4개가 2주
이어지면 단일 조 시범 기를, 14개면 승강을 연다. 설계 시점(2026-12-12)에는 길드 14개 · 길드원 58명이고 5명 이상 길드가 3곳이라 시범 기
조건에도 못 미친다. 그래서 자격 진행 카드와 운영 지표(0단계)부터 낸다.

## 2. 결정 사항

| #   | 결정                                                                                                                                                                   | 이유                                                                                                                                                                                                                                                                                                                                                                                           | 버린 대안                                                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| D1  | 화면 이름은 **길드 대항전**, 단계는 "대항전 1부 · 2부". 코드 · 표 · 키는 `guildWar*` · `guild_war_*`, API 경로는 `/v1/guild-war/*`                                     | "리그"는 구단주 리그가 쓰고 있다. `/v1/guilds/war`는 `/v1/guilds/:id`(`apps/api/src/routes/guilds.ts`) · `EDGE.guild(id)`(`apps/api/src/edgeKeys.ts`)와 경로 · 캐시 키가 겹친다                                                                                                                                                                                                                | "길드 리그", `/v1/guilds/war`                                                                                  |
| D2  | 대표전은 `lineupsOf` + `simulateMatch`를 쓰되 **`neutral: true`, 체력 · `homeAdv` 없이** 부른다                                                                        | 함수 쌍은 구단주 리그와 같지만 리그는 `neutral: false` + 체력(`withFatigue`) + `homeAdv`다(`apps/api/src/team/league.ts`의 라운드 계산). 길드 간 홈 이점 · 연속 출전 체력은 뜻이 없다                                                                                                                                                                                                          | 대항전 전용 엔진, 홈 · 원정 두 번                                                                              |
| D3  | 결과는 새 표 `guild_war_matches`에만 쓴다. `team_matches` · `owner_teams` 전적 · 레이팅은 건드리지 않는다                                                              | `team_matches`는 큰 표다(`.github/scripts/migration-guard.mjs`의 `BIG_TABLES`). 기획 6.4도 랭크 기록 · RP 영향 없음으로 정했다                                                                                                                                                                                                                                                                 | 친선전처럼 기존 경기 표에 기록                                                                                 |
| D4  | 잠그는 것 없이 **계산 시각(04:00 KST)의 대표 명단과 실제 선발**을 읽고, 대신 **시드를 계산 시각에 만든 비공개 값**으로 쓴다                                            | 구단주 리그는 실제 선발을 읽되 1시간 전 잠금이 있다(`apps/api/src/team/competitionLineup.ts`의 `checkCupLineup` → `leagueLineupLocked`, `packages/contracts/src/cup.ts`의 `CUP_LOCK_MIN = 60`). 대항전은 잠금과 선발 사본 저장을 두지 않으므로, 공개된 경기 id를 시드로 쓰면 결과를 미리 계산해 명단을 고를 수 있다. 비공개 시드가 그 길을 막는다                                              | 기획 6.8의 라운드 시작 잠금 + 라인업 스냅샷(대표 1명당 카드 11장 사본), 경기 id 시드                           |
| D5  | 대표 5명의 맞대결 순서는 **서버가 같은 비공개 시드로 섞는다**                                                                                                          | 순서로 이기는 길을 막고 길드장이 매 라운드 할 일이 없다. 시드 난수는 `rngFrom`(`apps/api/src/team/cupRules.ts`)                                                                                                                                                                                                                                                                                | 길드장이 순서를 숨겨서 내기(3단계 뒤 검토)                                                                     |
| D6  | 성과 보조 점수는 새 집계 없이 **주간 미션 진행 ÷ 활동 길드원 기준 3단계 목표**를 비교한다                                                                              | 진행 합계는 길드 방 DO에 이미 있다. 분모를 `member_count`로 두면 유령 길드원이 많은 길드가 구조적으로 지고 길드장이 미접속자를 내보낼 유인이 생긴다(`packages/contracts/src/guild.ts`의 `guildMissionTargets`는 인원에 비례한다). 분모를 그 주 미션 기여가 인정되는 길드원 중 최근 7일 활동 길드원(최소 5)으로 다시 계산하면 그 유인이 없고, 기 도중 새 길드원을 받아도 불리해지지 않는다(3.3) | 기획 6.2 A안의 별도 성과 점수(상위 10명 평균 · 인원 계수, 새 카운터 필요), 길드가 보는 미션 목표를 그대로 쓰기 |
| D7  | 대표 명단과 출전 횟수는 **길드 방 Durable Object**에 둔다                                                                                                              | 미션 집계가 이미 길드 방 DO SQLite에 있다(`apps/api/src/chat/guildMission.ts`의 `initMissionTables`). 명단 저장이 요청 경로의 D1 쓰기 0건이 된다                                                                                                                                                                                                                                               | D1 `guild_war_rosters` 표                                                                                      |
| D8  | 주기는 **4주 8라운드 칸 + 결산 1주 = 5주**, 경계는 월 · 목 04:00 KST                                                                                                   | 월요일 경계가 길드 주(`packages/contracts/src/guild.ts`의 `guildWeekOf`)와 같다                                                                                                                                                                                                                                                                                                                | 주 1라운드                                                                                                     |
| D9  | 한 기는 시작할 때의 **팀 시즌을 고정**하고, 참가 길드의 길드원은 서비스 시즌이 바뀐 뒤에도 그 팀을 고칠 수 있게 `activeCompetitionSeasonsQuery`에 대항전 가지를 더한다 | 서비스 시즌 마감은 5주 앞을 알 수 없다. 지금 코드는 지난 시즌 팀을 컵 · 진행 중 리그 참가일 때만 고치게 한다(`apps/api/src/team/saveOwnerTeam.ts`의 `checkEditableSeason`, `apps/api/src/team/cup.ts`의 `activeCompetitionSeasonsQuery`)                                                                                                                                                       | 기획 6.4 "서비스 시즌을 넘지 않는다", 시즌 전환 때 조기 결산                                                   |
| D10 | 조는 4~8길드, 대진 함수는 새로 쓴다(`guildWarFixtures`)                                                                                                                | `leagueFixtures`는 8칸 고정이다(`packages/contracts/src/league.ts`, `LEAGUE_SIZE`까지 빈 자리를 채운다)                                                                                                                                                                                                                                                                                        | `leagueFixtures` 일반화                                                                                        |
| D11 | 여는 조건은 **시범 4개 · 승강 14개**(각각 2주 연속)                                                                                                                    | `leaguePyramid(14)`는 1부 7 + 2부 7(조 하나씩)을 낸다(`packages/contracts/src/league.ts`)                                                                                                                                                                                                                                                                                                      | 기획 6.5의 16개 한 가지 기준                                                                                   |
| D12 | 채팅 결과 줄은 **방어 코드를 먼저 내고** 다음 배포에서 켠다                                                                                                            | 옛 클라이언트는 모르는 `system.kind`를 은퇴 문장으로 그린다(`packages/app-core/src/guildView.ts`의 `guildSystemText`)                                                                                                                                                                                                                                                                          | 첫 배포부터 `kind: 'war'` 줄                                                                                   |
| D13 | 지난 기는 **직전 기까지만** 보여 주고 중계는 없다. 우승은 `guilds.war_stars`로 남긴다                                                                                  | "리그 중계 · 지난 시즌 기록은 하지 않기" 결정                                                                                                                                                                                                                                                                                                                                                  | 기별 기록 열람, 실시간 중계                                                                                    |
| D14 | 결과는 **계산 즉시 공개**하고 12:00은 알림 시각일 뿐이다                                                                                                               | 구단주 리그도 즉시 공개다. 공개 조건 열 · 캐시 삭제 시점을 따로 둘 필요가 없다                                                                                                                                                                                                                                                                                                                 | 12:00까지 스코어 숨김                                                                                          |
| D15 | 경기 상세에는 **이름을 얼려 두지 않는다**. `detail_json`에는 팀 id · 길드원 키 · 수치만 두고, 읽을 때 `owner_teams` · `guilds`에서 이름을 붙인다                       | 계정 삭제 · 길드 이름 가림이 바로 반영된다. `profiles`를 조회하지 않는다                                                                                                                                                                                                                                                                                                                       | 이름 사본 + 1일 캐시                                                                                           |

## 3. 규칙 · 엣지 케이스

### 3.1 자격과 여는 조건

- **대표 자격 길드원**: 로그인 구단주, `joined_at`이 기 시작 전, 가입 14일 이상(새 상수 `GUILD_WAR_MIN_TENURE_MS`), 고정 팀 시즌의 팀이 있고
  저장된 `filled`가 8 이상.
- **자격 길드**: 생성 14일 이상, 대표 자격 길드원 5명 이상, 최근 7일 활동 길드원 5명 이상(`packages/contracts/src/guild.ts`의
  `GUILD_ACTIVE_MS`). 기획 6.5의 "길드원 8명 이상"을 낮춘 것이다(8장 4번에서 승인).
- **설계 시점 수치(2026-12-12)**: 5명 이상 길드는 18명 · 11명 · 7명 세 곳이고 나머지 11곳은 1명에서 3명이다. 팀 보유 · 가입일을 넣은 실제
  자격 길드 수는 운영 D1을 조회하지 않아 **추측**이며 2개나 3개로 본다. 길드가 12-08에 열려 가입 14일은 12-22부터 채워진다.

| 단계            | `guildWarOpen`        | 여는 조건                                   | 형식                                                                 |
| --------------- | --------------------- | ------------------------------------------- | -------------------------------------------------------------------- |
| 0               | 1                     | 지금                                        | 자격 진행 카드, 운영 도구의 자격 길드 수                             |
| 1 시범 기       | 2                     | 자격 길드 4개 이상 2주 연속 + 신청 4개 이상 | 단일 조(4~8), 승강 없음, 명예만                                      |
| 2 정규(단일 부) | 2                     | 시범 기 1회 완료 + 신청 6개 이상            | 단일 조, 아이템 보상 켬                                              |
| 3 승강          | 2 + `guildWarTiers` 1 | 자격 길드 14개 이상 2주 연속                | 14길드면 1부 7 + 2부 7, 늘면 1부 1조 · 2부 2조 · 3부 4조 순으로 채움 |

- 2단계의 "신청 6개 이상"은 운영자가 아이템 보상을 켤 때 `guildWarMinGuilds`를 6으로 올려 강제한다(6장 켜는 순서 5번). 따로 검사하는
  코드는 없다.
- "2주 연속"은 주간 마감 cron이 `app_meta`에 남기는 `guild-war-eligible:<week>` 값(자격 길드 수) 두 주로 판정한다(4.3).

### 3.2 일정 (KST)

- 기 시작은 월요일 04:00. 라운드 칸은 `월 04:00→목 04:00`, `목 04:00→월 04:00`이 4주 동안 8개다.

| 조 크기 | 방식                           | 라운드 |
| ------- | ------------------------------ | ------ |
| 4       | 두 번씩                        | 6      |
| 5       | 한 번씩, 라운드마다 한 길드 쉼 | 5      |
| 6       | 한 번씩                        | 5      |
| 7       | 한 번씩, 한 길드 쉼            | 7      |
| 8       | 한 번씩                        | 7      |

- **기 행을 만드는 주체**: 첫 기는 운영자가 `POST /v1/admin/guild-war/seasons { startsAt }`로 만든다. 다음 기 행은 결산 단계가 결산과
  같은 batch에서 만든다(`starts_at`은 5주차 다음 월요일 04:00). 기 행을 만들 때는 `season` · `starts_at`만 정한다.
- **배치 때 정하는 것**: `team_season`(배치 시각의 서비스 시즌)과 `rounds_json`(조 크기로 정해지는 라운드 계산 시각)은 배치 단계가
  `drawn_at`과 함께 쓴다. 기 행을 서비스 시즌 전환 전에 만들어 둬도 팀 시즌은 기 시작 시각의 시즌이 된다.
- 신청은 배치(`drawn_at`) 전까지만 받고 취소도 그때까지만 된다. 배치 뒤 취소는 409다.
- 승강을 켜기 전에는 한 기에 16길드까지 배치한다. 신청이 17개 이상이면 `applied_at`이 빠른 16개만 배치하고 나머지는 `status`를
  `dropped`로 둔다(그 기에는 뛰지 않고 다음 기에 다시 신청한다). 승강을 켠 뒤 `leaguePyramid`가 내는 `dropped`도 같은 값으로 둔다.
- 신청이 9개 이상이면 조를 둘로 나눈다. 기준은 각 길드의 대표 자격자 팀 OVR 상위 5명 합이고, 높은 순으로 뱀 배치(1 → A, 2 → B,
  3 → B, 4 → A …)한다. 승강을 연 뒤에는 직전 기 결과가 먼저다.
- 신청이 `guildWarMinGuilds` 미만이면 그 기는 열지 않고 한 주 뒤에 다시 본다. 배치 단계가 기 행을 지우지 않고 `starts_at`만 다음
  월요일 04:00으로 고친다(D1 쓰기 1건). 신청은 그대로 남는다.
- 계산은 칸이 끝나는 04:00이고 결과는 그때 바로 공개된다. 알림은 12:00이다. 5주차는 결산(월 04:00) · 보상 받기 · 다음 기 신청 · 휴식이다.
- 다음 기는 5주차 다음 월요일에 시작한다. 그 시각의 서비스 시즌이 개막 7일 미만이면 한 주씩 미룬다. 미루는 방법은 신청 미달과
  같다(배치 단계가 `starts_at`만 다음 월요일로 고친다).
- 운영자가 다음 기를 쉬게 하려면 `guildWarOpen`을 2 미만으로 내린다. 기 행은 남고, 다시 2로 올린 뒤 첫 월요일 창에서 배치 단계가
  `starts_at`이 지난 행을 그 월요일로 맞춰 이어 간다.
- 화면은 기기 시간대로 시각을 그린다(`packages/app-core/src/guildView.ts`의 `guildDateTime`).

### 3.3 한 라운드의 점수

- **시드**: 계산 시각에 `crypto.randomUUID()`로 만든다(구단주 리그 추첨과 같은 방식, `apps/api/src/team/league.ts`).
  `guild_war_matches.seed`에 결과와 같은 batch로 쓰고 공개 응답에는 싣지 않는다. 맞대결 순서는 `<seed>:order`로 만든 `rngFrom` 난수로
  섞고, 판 시드는 `<seed>:<board>`다.
- **대표전 5판**: `simulateMatch('<seed>:<board>', home, away, teamSeason, { neutral: true, coaches })`. 판 승 1점, 무 · 패 0점.
- **성과 1점**(`guildWarPerfPoint` 1일 때):
  - 진행률 = `min(1, progress ÷ target3)`. `progress`는 DO의 그 주 `mission_people` 합, `target3`은
    `guildMissionTargets(mission, active)[2]`이다. `active`는 **그 주 미션 기여가 인정되는 길드원** 가운데 계산 시각에
    `seen_at`이 7일 안인 사람 수다(최소 5, `guildMissionTargets`가 5 아래를 5로 본다).
  - 기여가 인정되는 길드원은 진행을 읽는 주의 시작 전에 가입했고 계산 시각에 가입 3일이 지난 사람이다
    (`packages/contracts/src/guild.ts`의 `GUILD_MISSION_MIN_TENURE_MS`, `apps/api/src/routes/guildMission.ts`의 `missionCounts`
    기본 규칙). 새 길드원의 활동은 `progress`에 들어가지 않으므로 분모에서도 뺀다. 기 도중 새 길드원을 받아도 진행률이 떨어지지
    않는다. 판정에 쓰는 `joined_at` · `seen_at`은 경기 계산이 이미 읽는 `guild_members` 행에 있다(4.3).
  - 목요일 라운드는 이번 주 누적, 월요일 라운드는 **지난주 값을 DO에서** 읽는다. DO는 지난주 행을 다음 주 내내 남긴다
    (`apps/api/src/chat/guildMission.ts`의 `weekOf`가 두 주 전 것부터 지운다). `guild_weeks`(D1)는 목표가 없고 마감에 실패한 길드는
    행이 없어 쓰지 않으며, `guild-week:<week>` 마감 표시도 기다리지 않는다.
  - 점수 조건은 둘 다 맞아야 한다: 진행률 차이 ≥ `guildWarPerfMargin`%p, 그리고 차이 > `1 ÷ min(두 길드 target3)`(활동 한 건
    차이로는 점수가 갈리지 않는다). `legend` · `positions` 주의 5명에서 8명 길드는 3단계 목표가 4에서 6이라 한 건이 17~25%p다.
  - 둘 다 0이거나 둘 다 1(3단계 달성)이면 아무도 받지 않는다. 주 전반 활동이 목 · 월 두 라운드에 들어가지만 1점짜리 보조라 받아들인다.
  - 계산에 쓴 `progress` · `target3` · `active`를 `detail_json.perf`에 남긴다.
- **라운드 승패**: 합(0~6)이 큰 쪽이 이기고 같으면 비긴다. 승점은 승 3 · 무 1 · 패 0.
- **순위**: 승점 → 판 득실 → 골 득실 → 성과 승 수 → 맞대결 → 배치 때 뽑아 둔 추첨 번호(`guild_war_entries.lot`).
- **이변 표시**: 판마다 `matchOdds`(`apps/api/src/team/sim.ts`)로 예상 승률을 구하고, 예상 승률 합이 낮은 길드가 이기면 `upset`을 남긴다.

### 3.4 대표 명단

- 길드장 · 부길드장이 대표 5명을 고른다. 계산 시각(04:00)까지 언제든 바꿀 수 있다.
- 명단이 없거나 자격을 잃은 사람이 있으면 **자동 명단**으로 채운다: 지난 라운드 대표 → 최근 7일 접속 → 이번 기 출전이 적은 순 → 팀 OVR
  순. 미접속자는 모자랄 때만 넣는다.
- **유망주 자리**: 5번 자리는 팀 OVR이 길드 대표 자격자 중앙값 이하이거나 가입 30일 이하인 사람만 선다. 해당자가 없으면 일반 자리로 쓴다.
- **출전 순환**: 한 사람은 한 기에 `ceil(라운드 수 × guildWarMaxAppsPct ÷ 100)`라운드까지 선다(기본 70 → 5라운드 조 4, 6라운드 조 5,
  7라운드 조 5). 대표 자격자가 7명 이하인 길드에는 적용하지 않는다. 상한 때문에 판이 비게 되면 자동 명단은 상한을 넘겨 채운다(빈 판보다
  출전이 먼저다).
- **OVR 합 상한**: 2부 이하에만 적용한다(`guildWarOvrCap`, 기본 0 = 없음). 3단계에서 구현한다.

### 3.5 보상 대상

- 결산 때 `guild_war_rewards` 행을 받는 사람은 **세 조건을 모두** 채운 길드원이다.
  1. `joined_at`이 기 시작 전이다.
  2. 결산 시각에도 그 길드원이다(기 도중 탈퇴 · 추방자는 받지 않는다).
  3. 그 기에 대표로 1회 이상 섰거나, 기 기간 4주 중 그 길드에서 주간 미션 기여가 1 이상이다.
- 미션 기여는 두 곳에서 읽는다. 결산(5주차 월 04:00)은 4주차 주간 마감과 같은 시각에 시작하고 마감은 길드를 40개씩 나눠 굳히므로
  (`apps/api/src/cron/guildWeeks.ts`의 `GUILD_CLOSE_BATCH`), 결산 시각에는 4주차 `guild_week_members` 행이 없을 수 있다.
  - 1주차부터 3주차: `guild_week_members`의 `week IN (3주) AND guild_id`. 결산 때는 이미 굳은 주다.
  - 4주차: 결산이 길드마다 부르는 DO `warApps` 응답에 지난주 `mission_people` 기여자(`n > 0`)를 얹어 읽는다. DO는 지난주 행을 다음 주
    내내 남기고 마감(`closeWeek`)도 지우지 않는다. 결산은 주간 마감 표시(`guild-week:<week>`)를 기다리지 않고 마감에 실패한 길드도
    빠지지 않는다.
  - 1주차부터 3주차에 마감이 실패해 행이 없는 길드(월 10:00에 포기, `CLOSE_GIVE_UP_MS`)는 그 주 기여를 읽을 수 없다. 그 주 미션 보상도
    같이 없는 경우라 따로 메우지 않는다.
- 미션 기여 경로를 두는 이유는 명단을 쥔 길드장 · 부길드장이 보상 대상을 고르지 못하게 하기 위해서다.
- 지급량은 부 · 결과별 표(`packages/contracts/src/guild-war.ts`)를 `guildWarRewardReroll` · `guildWarRewardScout` 상한으로 자른다.
  둘 다 0이면 행을 만들지 않는다.
- 보상은 결산 뒤 35일(한 기 주기, 새 상수 `GUILD_WAR_REWARD_CLAIM_MS`) 동안 받는다. `reward.until`은 `settled_at`에 이 값을 더한
  시각이고 지나면 받기 요청은 409다. 주간 미션 보상의 기한 상수(`GUILD_REWARD_CLAIM_MS`)와 같은 방식이다.
- **우승 별**: 1부의 각 조 1위가 `champion`이고 `war_stars` +1을 받는다. 승강 전(단일 부)에 신청이 9개 이상이라 조가 둘이면 두 조의
  1위가 모두 받는다(조 사이 결정전은 없다). 승강을 켠 뒤에는 1부가 한 조라 한 길드다.

### 3.6 작은 길드 · 해외 시간대 · 미접속

- 인원이 달라도 판 수는 5로 같다. 성과 점수는 그 주 미션 기여가 인정되는 활동 길드원 기준이라 인원 수도, 유령 길드원 수도, 기 도중 받은 새 길드원 수도 유불리가
  되지 않는다(3.3).
- 기 도중 대표 자격자가 5명 아래로 줄면 빈 판만 0:3 부전패이고 나머지 판은 치른다. 라운드 전체 기권은 없다.
- 모든 계산이 정해진 시각의 비동기다. 대표가 접속하지 않아도 그 팀이 뛰고 개인에게 벌 · 차감은 없다.
- 길드장이 14일 넘게 들어오지 않으면 기존 자동 위임이 처리한다(`apps/api/src/db/repos/guilds.ts`의 `handoverIfIdle`,
  `GET /v1/guilds/me`에서 부른다).

### 3.7 엣지 케이스

| 상황                                    | 처리                                                                                                                                                                  |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 기 도중 가입                            | 그 기 대표 · 보상 대상 아님, 보기만                                                                                                                                   |
| 기 도중 탈퇴 · 추방                     | 다음 라운드부터 명단에서 빠짐. 지난 결과는 그대로, 보상 없음                                                                                                          |
| 기 도중 길드 해산                       | 남은 경기는 상대 5:0 부전승, 성과 점수 없음, 결과 `withdrawn`                                                                                                         |
| 서비스 시즌 전환                        | 고정 팀 시즌의 팀으로 계속. 참가 길드의 길드원은 그 팀을 계속 고칠 수 있다(4.5). 그 밖의 사람은 지금처럼 `SEASON_CLOSED` 409                                          |
| 대표의 팀이 지워짐 · 실제 선발 8칸 미만 | 그 판 0:3 부전패(`LEAGUE_FORFEIT_GOALS`와 같은 스코어)                                                                                                                |
| 길드 이름이 신고로 가려짐               | "이름 검토 중인 길드"로 표시(`packages/app-core/src/i18n/ko/guild.ts`의 `hiddenName`, `packages/app-core/src/guildView.ts`의 `guildName`). 읽을 때 붙이므로 바로 반영 |
| 대표가 계정 삭제                        | 팀 행이 지워져 상세에 "떠난 구단주"로 표시, 보상 행은 FK로 삭제                                                                                                       |
| 그 주 DO에 미션 행이 없음               | 진행 0으로 본다. 읽기 전용 RPC라 목표를 굳히는 부작용이 없다(4.1)                                                                                                     |
| 탱킹                                    | 부가 높을수록 보상이 크고, 강등 뒤 다음 기 보상을 한 단계 낮춘다(기획 6.8)                                                                                            |

## 4. 서버

### 4.1 스키마 (운영 메인 D1, 작은 표 4개 + `guilds` 열 1개)

```sql
CREATE TABLE guild_war_seasons (
  season INTEGER PRIMARY KEY,        -- 기
  team_season INTEGER,               -- 고정 팀 시즌. 배치 때 정한다(그 전에는 NULL)
  starts_at TEXT NOT NULL,           -- 신청 미달 · 개막 7일 미만이면 배치 단계가 7일씩 민다
  rounds_json TEXT,                  -- 라운드별 계산 시각. 배치 때 정한다
  drawn_at TEXT, settled_at TEXT, done_at TEXT
);
CREATE TABLE guild_war_entries (
  season INTEGER NOT NULL, guild_id TEXT NOT NULL,
  status TEXT NOT NULL,              -- applied | active | withdrawn | dropped(자리가 차서 배치 안 됨)
  tier INTEGER, group_no INTEGER, lot INTEGER,
  points INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0,
  boards_for INTEGER NOT NULL DEFAULT 0, boards_against INTEGER NOT NULL DEFAULT 0,
  goals_for INTEGER NOT NULL DEFAULT 0, goals_against INTEGER NOT NULL DEFAULT 0,
  perf_wins INTEGER NOT NULL DEFAULT 0,
  rank INTEGER, outcome TEXT,        -- champion | promoted | stay | relegated | withdrawn
  applied_at TEXT NOT NULL,
  PRIMARY KEY (season, guild_id)
);
CREATE INDEX guild_war_entries_group_idx ON guild_war_entries (season, tier, group_no);
CREATE INDEX guild_war_entries_guild_idx ON guild_war_entries (guild_id, status);  -- 팀 저장 경로(4.5)
CREATE TABLE guild_war_matches (
  id TEXT PRIMARY KEY,               -- gwm_<uuid>
  season INTEGER NOT NULL, tier INTEGER NOT NULL, group_no INTEGER NOT NULL,
  round INTEGER NOT NULL, slot INTEGER NOT NULL,
  home_guild_id TEXT NOT NULL, away_guild_id TEXT NOT NULL,
  at TEXT NOT NULL, played_at TEXT, notified_at TEXT,
  seed TEXT,                         -- 계산 때 만든 비공개 시드, 응답에 싣지 않는다
  home_score INTEGER, away_score INTEGER,   -- 0~6
  perf INTEGER,                             -- 1 홈 · -1 원정 · 0 없음
  detail_json TEXT
);
CREATE UNIQUE INDEX guild_war_matches_slot_unique ON guild_war_matches (season, tier, group_no, round, slot);
CREATE INDEX guild_war_matches_due_idx ON guild_war_matches (season, at);
CREATE TABLE guild_war_rewards (
  season INTEGER NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL, tier INTEGER NOT NULL, outcome TEXT NOT NULL,
  apps INTEGER NOT NULL, claimed_at TEXT,
  PRIMARY KEY (season, profile_id)
);
ALTER TABLE guilds ADD COLUMN war_stars INTEGER NOT NULL DEFAULT 0;
```

- 큰 표 인덱스가 없어 마이그레이션 가드 대상이 아니다. 새 표와 열 추가뿐이라 옛 코드와 함께 돈다. `guilds`는 작은 표다.
- `tooling/scripts/production-release.mjs`의 `EXPECTED_TABLES`(길드 표 6개 옆)에 4개를 더한다.
- `detail_json`: 판 5개의
  `{ homeKey, awayKey, homeTeamId, awayTeamId, homeOvr, awayOvr, hg, ag, forfeit, goals[] {side, 선수 공개 이름, 분}, odds }`,
  `perf { home {progress, target3, active}, away }`, `upset`. 구단주 닉네임 · 팀 이름 · 길드 이름은 넣지 않는다. 크기는 3~5KB로
  **추측**한다.
- `war_stars`는 결산 batch에서 1부의 각 조 1위 길드에 +1 하고(3.5) `cardOf`(`apps/api/src/routes/guilds.ts`)가 싣는다. 길드별 우승 수 집계 쿼리와
  목록 N+1이 없다.
- 계정 삭제(`apps/api/src/profile/delete-profile.ts`가 부르는 `apps/api/src/db/repos/guilds.ts`의 `deleteGuildStatements`)에
  `guild_war_rewards` 삭제를 더한다(FK와 겹치지만 `guild_week_members`와 같은 자리에 명시한다).
- 길드 방 DO SQLite(새 `apps/api/src/chat/guildWar.ts`): `war_roster(season, round, reps_json, set_by, set_at)`,
  `war_apps(season, profile_id, n)`. RPC는 넷이다.
  - `warRosterSet(season, round, reps, by)`
  - `warRound(season, round, week)` → `{ roster, apps, progress }`. 미션 표는 `SUM(n)`만 읽고 `weekOf`를 부르지 않는다. `weekOf`는
    행이 없으면 넘긴 인원으로 목표를 굳히기 때문이다(`apps/api/src/chat/guildMission.ts`).
  - `warPlayed(season, round, reps)` → 출전 +1. `(season, round)`를 기록해 같은 라운드 재호출은 무시한다.
  - `warApps(season, week)` → 결산용 출전 횟수와 `week`(4주차)의 `mission_people` 기여자 목록(`n > 0`인 프로필 id). `warRound`처럼
    `weekOf`를 부르지 않는다.

### 4.2 API

| 경로                                         | 요청               | 응답 필드                                                                                                                                                                                                                                                 | 캐시                                                                                                            |
| -------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `GET /v1/guild-war`                          | -                  | `open`, `season {no, startsAt, rounds[], phase: apply/running/settle/rest}`, `groups[] {tier, groupNo, table[] {guild: GuildCard 요약, played, points, w, d, l, boardDiff, rank, outcome}}`, `applyBy`, `minGuilds`, `appliedCount`                       | `edgeCached` 300초, 키 `EDGE.guildWar()`. 세션 · `profiles` 조회 없음                                           |
| `GET /v1/guild-war/groups/:season/:tier/:no` | -                  | `rounds[] {round, at, matches[] {id, home, away, homeScore, awayScore, perf, upset}}`                                                                                                                                                                     | `edgeCached` 300초. 지금 기와 직전 기만(그 밖은 404, 캐시 안 함)                                                |
| `GET /v1/guild-war/matches/:id`              | -                  | `boards[5] {home {key, team, manager, ovr}, away, hg, ag, forfeit, goals[]}`, `perf {home, away}`, `upset`                                                                                                                                                | `edgeCached` 300초. `owner_teams` IN(10개 이하) 1회 + `guilds` 2행. 치르지 않은 경기는 404                      |
| `GET /v1/guilds/me` (필드 추가)              | -                  | `warEligible?: {have, need}`(`guildWarOpen` ≥ 1) · `war?: {season, state: none/applied/in, tier, groupNo, canApply, roster {round, lockAt, reps[] {key, apps}, auto, maxApps}, reward?: {season, tier, outcome, scout, reroll, until}}`(`guildWarOpen` 2) | 기존대로 엣지 캐시 없음                                                                                         |
| `POST /v1/guild-war/apply` · `DELETE`        | -                  | `{ applied }`                                                                                                                                                                                                                                             | 길드장 · 부길드장, `drawn_at` 전까지. D1 쓰기 1건, `purgeEdge(EDGE.guildWar())`                                 |
| `PUT /v1/guild-war/roster`                   | `{ reps: key[5] }` | `{ roster }`                                                                                                                                                                                                                                              | 길드장 · 부길드장. D1 읽기 2회(길드원 · 팀), 쓰기 0(DO)                                                         |
| `POST /v1/guild-war/:season/claim`           | -                  | `{ scout, reroll }`                                                                                                                                                                                                                                       | 미션 보상 받기(`apps/api/src/routes/guildMission.ts`의 `POST /v1/guilds/missions/:week/claim`)와 같은 멱등 구조 |
| `GET /v1/admin/guild-war`                    | -                  | 자격 길드 수(주별), 길드별 자격 인원, 기 상태                                                                                                                                                                                                             | 운영 도구, 열 때만                                                                                              |
| `POST /v1/admin/guild-war/seasons`           | `{ startsAt }`     | 기 행                                                                                                                                                                                                                                                     | 운영자가 첫 기 행을 만든다. 다음 기 행은 결산이 만든다(3.2)                                                     |
| `POST /v1/admin/guild-war/run`               | -                  | 한 단계 결과                                                                                                                                                                                                                                              | 시간 창 밖에서 밀린 단계를 손으로 돌린다                                                                        |

- 응답 필드는 추가만 한다. 클라이언트는 응답을 타입으로만 받는다(`packages/app-core/src/api/guild.ts`의 `fetchGuildMe`).
- `/v1/guilds/me`의 대항전 필드는 키 값으로 나뉜다.
  - `guildWarOpen` 0: 아무것도 싣지 않고 추가 조회도 없다.
  - 1 이상: `warEligible`을 싣는다. `/me`가 이미 읽는 `membersOf` 결과(`joined_at` · `seen_at`이 들어 있다)의 프로필 id로 `owner_teams`를
    `owner_teams_profile_season_unique`(`apps/api/src/db/schema.ts`) IN 조회 1회만 더하고 저장된 `filled`를 쓴다. `lineupsOf`는 부르지
    않는다. 팀 시즌은 배치가 끝난 진행 중인 기가 있으면 그 `team_season`, 없으면(배치 전이라 NULL인 때 포함) 지금 서비스 시즌이다.
  - 2: `war`를 싣는다. `guild_war_entries` PK 조회 1회 + DO 호출은 지금 `missionView`와 같은 호출에 명단을 얹는다(`missionState` 반환에
    필드 추가).
- `warEligible`은 길드원 5명 이상인 길드에만 싣는다(1~3명 길드에 닿을 수 없는 목표를 보여 주지 않는다, 8장 9번).
- 길드 페이지(`GET /v1/guilds/:id`)와 목록 카드에는 `warStars`만 더한다(`guilds` 행에 있어 추가 쿼리 0).
- 대항전 라우트는 경로가 `/v1/guild-war`라 `/v1/guilds/:id`와 겹치지 않는다. `EDGE.guildWar()` ·
  `EDGE.guildWarGroup(season, tier, no)` · `EDGE.guildWarMatch(id)`를 `apps/api/src/edgeKeys.ts`의 `guild` 키 옆에 둔다.

### 4.3 cron

- 새 `apps/api/src/cron/guildWar.ts`의 `runGuildWar(env, at)`를 5분 cron에서 **`runGuildWeeks` 바로 앞**(`apps/api/src/index.ts`)에
  둔다. 같은 tick에서 대항전 단계가 먼저 돌게 하려는 것이고, 월요일 알림의 순서는 호출 순서가 아니라 아래의 표시로 보장한다.
- **시계로 먼저 거른다.** KST 월 · 목 04:00부터 10:00까지(배치 · 계산 · 결산)와 12:00부터 14:00까지(알림) 밖이면 D1을 읽기 전에 return한다(리그의
  `leagueLateSlotAt`과 같은 생각: 시간 밖이면 DB를 읽지 않는다). 창 안에서는 `apps/api/src/cron/guildWeeks.ts`의
  `closedWeek` · `pushedWeek`처럼 아이솔레이트에 "이번 창에서 할 일 끝남"을 기억한다. `guildWarOpen`이 2 미만이면 밸런스 조회 1회 뒤 끝낸다.
- `runLeague`(`apps/api/src/team/league.ts`)처럼 한 번에 한 단계만 한다: 배치 → 시각이 된 경기 → 알림 → 결산 → 끝.
- **배치**: `starts_at`이 지났고 `drawn_at`이 없는 기 행을 본다. 신청이 `guildWarMinGuilds` 미만이거나 서비스 시즌이 개막 7일 미만이면
  `starts_at`만 다음 월요일 04:00으로 고치고 끝낸다. 아니면 한 batch로 `team_season` · `rounds_json` · `drawn_at`을 쓰고 조 편성 ·
  추첨 번호 · 대진을 INSERT한다(3.2). 16개를 넘는 신청은 `dropped`로 둔다.
- 한 tick에 길드 경기 8개(구단 경기 40판, `LEAGUE_MATCHES_PER_TICK`과 같은 양)까지 계산한다.
- 길드 경기 1개의 일은 이렇다.
  1. `guild_members` 두 길드 1쿼리(`joined_at` · `seen_at` · `role`, 40행 이하).
  2. DO `warRound` 2회.
  3. `owner_teams` 1쿼리(프로필 40개 이하 IN, 고정 팀 시즌) → 자격 · 자동 명단 · 유망주 판정.
  4. 시드 생성 → 순서 섞기 → 판마다 `lineupsOf`(쿼리 2번, `apps/api/src/team/match.ts`) + `simulateMatch`.
  5. `d1.batch`: 경기 UPDATE 1(`WHERE played_at IS NULL`) + 순위 UPDATE 2(같은 batch 안에서 경기 UPDATE의 `changes()`로 가드).
  6. DO `warPlayed` 2회.
- 판 5개의 선수 id를 한 쿼리로 묶지 않는다(110개라 D1 변수 100개 한도를 넘는다).
- 계산 뒤 `purgeEdgeOrigin`으로 `guildWar` · 조 키를 지운다(컵과 같은 방식, `apps/api/src/index.ts`).
- **알림**(12:00): 대상은 그 라운드에 대표로 선 사람 + 길드장 · 부길드장(길드당 7명 이하)이다. 주제는 `league`, target은 옛 앱이 아는
  값(`{ type: 'screen', screen: 'owner' }`)이다(8장 8번). `eventNotificationStatements`로 200건씩 남긴다. `notifications`는 큰
  표(`BIG_TABLES`)라 길드원 전원에게 주 2회 쓰지 않는다.
  - 목요일: `source_key` `guild-war:<season>:<round>`.
  - 월요일: `source_key`를 미션 알림과 같은 `guild-week:<week>`(`apps/api/src/cron/guildWeeks.ts`의 `pushSome`)로 쓰고 본문에 대항전
    결과 한 줄 + (받을 미션 보상이 있으면) 미션 한 줄을 담는다. `notifications`에는 `(profile_id, source_key)` 유일 인덱스
    (`notifications_source_unique`)가 있고 알림 INSERT가 `INSERT OR IGNORE`라(`apps/api/src/push/events.ts`) 먼저 들어간 쪽만 남는다.
    대항전 알림이 먼저 들어가야 월요일에 사람당 1건(대항전 + 미션 묶음)이 된다. 그 순서를 아래 규칙으로 지킨다.
    - **`<week>`는 방금 끝난 주다.** `pushSome`이 쓰는 값(`guildWeekShift(guildWeekOf(now), -1)`)과 같아야 한다. 이번 주 키를 쓰면
      키가 달라 월요일에 두 건이 간다.
    - **대항전 알림이 끝났다는 표시를 남긴다.** `runGuildWar`는 월요일 알림 단계가 끝나면 `app_meta`에 `guild-war-push:<week>`를
      쓴다. 보낼 라운드가 없는 월요일(쉬는 주 · 기 없음)에도 12:00 창의 첫 tick에 쓴다. 대상이 200명을 넘어 여러 tick에 걸치면
      마지막 tick에 쓴다.
    - **`pushSome`은 그 표시를 기다린다.** `guildWarOpen`이 2면 `runGuildWeeks`가 이미 하는 `app_meta` IN 조회에 이 키를 더해
      읽고(쿼리 수는 그대로), 표시가 없으면 미션 알림을 시작하지 않는다. 기다림은 월 14:00 KST까지다. 그 뒤에는 표시가 없어도
      미션 알림을 보낸다(대항전 cron 오류가 미션 알림을 막지 않게). `guildWarOpen`이 2 미만이면 기다리지 않는다.
    - **미션 한 줄을 붙이는 조회**: 대항전 알림 단계가 batch마다 대상 길드의 `guild_week_members` · `guild_weeks`를 길드 id IN
      (100개 이하)으로 1회 읽어, 받지 않은 보상이 있고 `guildStageReward`가 0보다 큰 사람에게만 미션 줄을 붙인다(`pushSome`과 같은
      조건). 주간 마감은 늦어도 월 10:00에 끝나므로 12:00에는 행이 있다.
    - **먼저 들어가지 못한 경우는 포기한다.** 월 14:00을 넘긴 라운드(계산이 밀렸거나 시간 창 밖 수동 실행)는 대항전 결과 알림을
      보내지 않고 `notified_at`만 채운다. 따로 한 건을 더 보내지 않는다(월요일 두 건을 만들지 않는다). 결과는 대항전 탭에서 본다.
      목요일도 같은 규칙으로 14:00을 넘긴 라운드는 보내지 않는다.
    - 묶음 알림의 주제는 9장에서 구현 전에 정한다.
- **결산**: 순위 · 결과 UPDATE, `guilds.war_stars` +1(1부 각 조 1위), 보상 행 INSERT 100행씩, 다음 기 행 INSERT(3.2), 두 기 전 경기 행
  삭제. 보상 대상(3.5)은 `guild_members` + `guild_week_members` 1주차부터 3주차 1쿼리 + 길드마다 DO `warApps` 1회(출전 횟수와 4주차
  기여자)로 정한다. 4주차 주간 마감을 기다리지 않는다.
- **자격 길드 수 기록**: `closeSome`(`apps/api/src/cron/guildWeeks.ts`) 끝에 `app_meta`의 `guild-war-eligible:<week>` 한 줄을
  남긴다(`guildWarOpen` ≥ 1일 때, 집계 쿼리 1회).

### 4.4 D1 부하 추정

| 규모               | 라운드당 읽기 | 라운드당 쓰기                       | 걸리는 tick    |
| ------------------ | ------------- | ----------------------------------- | -------------- |
| 시범(8길드, 4경기) | 약 50회       | batch 4번 · 12행, 알림 56행 이하    | 1              |
| 100길드(50경기)    | 약 600회      | batch 50번 · 150행, 알림 700행 이하 | 계산 7, 알림 4 |

- 주 2회, 04:00 · 12:00 KST에만 돈다. 요청 경로의 D1 쓰기는 신청(기당 길드마다 1건)과 보상 받기뿐이다.
- 읽기 수는 코드 경로를 센 값이고 실행 시간은 재지 않았다. 구현 PR에서 로컬 D1로 8경기 tick 시간을 잰다.

### 4.5 팀 저장 경로 (D9)

- `activeCompetitionSeasonsQuery`(`apps/api/src/team/cup.ts`)에 UNION 가지를 하나 더한다: `guild_members`(profile_id PK) →
  `guild_war_entries`(`guild_id`, `status = 'active'`, 새 인덱스 `guild_war_entries_guild_idx`) →
  `guild_war_seasons`(`done_at IS NULL`)의 `team_season`.
- 판정은 "대표인가"가 아니라 **"참가 길드의 길드원인가"**다. 명단이 DO에만 있어도 D1만으로 끝난다.
- 이 쿼리는 지난 시즌 팀을 저장할 때만 돈다(`apps/api/src/team/saveOwnerTeam.ts`의 `checkEditableSeason`). 지금 시즌 저장 경로에는
  쿼리가 늘지 않는다.
- 안내 문구: 내 팀 화면에서 지난 시즌 팀이 대항전용으로 열려 있을 때 한 줄(`guildWar.cycleTeam`, 리그의 `league.cycleTeam`과 같은
  자리)을 네 언어로 더한다.

## 5. 화면 · 문구

### 5.1 화면 (웹 · 앱 같은 구성)

- 길드 화면 탭에 **대항전**을 더한다(지금 길드원 탭: 채팅 · 길드원 · 미션 · 관리 · 정보,
  `packages/app-core/src/i18n/ko/guild.ts`의 `tabChat`~`tabInfo`). `me.war`가 있을 때만 탭이 보인다. 탭을 열 때만
  `GET /v1/guild-war`와 내 조를 부르고, 경기 상세는 누를 때만 부른다.
- 탭 구성은 위에서부터 이렇다.
  1. 상태 카드(이번 기 · 다음 계산 시각 · 우리 순위)
  2. 다음 라운드 상대와 대표 명단(길드장 · 부길드장에게만 "명단 고치기")
  3. 조 순위표
  4. 지난 라운드 결과 목록 → 경기 상세(5판 스코어 · 성과 비교 · 이변 표시)
- 길드원이 아닌 사람은 찾기 화면의 "대항전 순위" 한 줄 링크로 공개 순위표만 본다(`guildWarOpen` 2일 때).
- 0단계: `me.warEligible`이 있으면 정보 탭에 자격 진행 카드를 둔다. 찾기 화면의 `leagueSoon` 문구
  (`apps/web/src/ui/guild/GuildFind.svelte`, `apps/mobile/src/screens/guild/GuildFind.tsx`)는 새 이름으로 바꾼다.
- 구단주 리그 화면에는 아무것도 더하지 않는다. 내 팀 화면에는 4.5의 안내 한 줄만 더한다.
- 웹: `GuildWar.svelte` · `GuildWarMatch.svelte` · `GuildWarRoster.svelte`. 앱: `GuildWar.tsx` · `GuildWarMatch.tsx` ·
  `GuildWarRoster.tsx`. 공통 규칙은 `packages/app-core/src/guildWarView.ts`.

### 5.2 문구 초안 (ko, 새 네임스페이스 `guildWar`)

| 키                                                      | 문구                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `tabWar`                                                | 대항전                                                                                      |
| `soon`(`guild.leagueSoon` 교체)                         | 길드 대항전을 준비하고 있어요                                                               |
| `eligibleTitle`                                         | 대항전 준비                                                                                 |
| `eligibleBody`                                          | 대표로 설 수 있는 길드원이 {have}/{need}명이에요.                                           |
| `eligibleRule`                                          | 가입한 지 14일이 지나고 이번 시즌 팀 선발이 8명 이상인 길드원이 대표로 설 수 있어요.        |
| `applyCta` · `applied` · `applyCancel`                  | 대항전 신청 · 신청했어요 · 신청 취소                                                        |
| `applyLead`                                             | {date}까지 신청한 길드끼리 조를 짜요.                                                       |
| `applyClosed`                                           | 조를 짠 뒤에는 신청을 바꿀 수 없어요.                                                       |
| `applyFull`                                             | 이번 기는 자리가 다 찼어요. 다음 기에 다시 신청할 수 있어요.                                |
| `notEnough`                                             | 신청한 길드가 {n}곳이에요. {min}곳이 모이면 시작해요.                                       |
| `seasonTitle`                                           | 길드 대항전 {n}기                                                                           |
| `tierName`                                              | 대항전 {n}부                                                                                |
| `nextCalc`                                              | 다음 경기 계산 {time}                                                                       |
| `rosterTitle` · `rosterEdit` · `rosterSave`             | 대표 명단 · 명단 고치기 · 명단 저장                                                         |
| `rosterAuto`                                            | 명단을 내지 않아 자동으로 뽑았어요.                                                         |
| `rosterLock`                                            | {time}에 이 명단으로 경기해요.                                                              |
| `rookieSlot`                                            | 유망주 자리                                                                                 |
| `rookieRule`                                            | 팀 OVR이 길드 중간 이하이거나 가입한 지 30일이 안 된 길드원만 설 수 있어요.                 |
| `appsLeft`                                              | 이번 기 {n}라운드 더 설 수 있어요.                                                          |
| `boardScore`                                            | 대표전 {home} : {away}                                                                      |
| `perfWin` · `perfNone`                                  | 미션 진행에서 앞서 1점을 얻었어요. · 미션 진행이 비슷해 점수가 없어요.                      |
| `perfRule`                                              | 최근 7일 안에 접속한 길드원 수에 맞춘 목표로 비교해요.                                      |
| `roundWin` · `roundDraw` · `roundLoss`                  | {opp}에 {a} : {b}로 이겼어요. · {opp}와 {a} : {b}로 비겼어요. · {opp}에 {a} : {b}로 졌어요. |
| `upset` · `forfeit` · `goneOwner`                       | 이변 · 부전패 · 떠난 구단주                                                                 |
| `colPlayed` · `colPoints` · `colBoards`                 | 경기 · 승점 · 판 득실                                                                       |
| `settleChampion` · `settlePromoted` · `settleRelegated` | {n}기 1부에서 우승했어요. · {n}부로 올라가요. · {n}부로 내려가요.                           |
| `rewardClaim` · `rewardUntil`                           | 보상 받기 · {date}까지 받을 수 있어요.                                                      |
| `rewardRule`                                            | 대표로 섰거나 이번 기에 길드 미션에 기여한 길드원이 받아요.                                 |
| `cycleTeam`                                             | 길드 대항전이 끝날 때까지 이 팀으로 경기해요.                                               |
| `emptyTable`                                            | 아직 치른 경기가 없어요.                                                                    |
| `pushRoundTitle` · `pushRoundBody`                      | 길드 대항전 결과가 나왔어요 · {guild} {a} : {b} {opp}                                       |

- en · ja · zh를 같은 PR에서 쓴다. 서버 알림 문구는 `apps/api/src/i18n/ko/guildPush.ts`에 더하고 번역은 지금 미션 알림처럼 `apps/api/src/push/text.ts`(영어) ·
  `apps/api/src/i18n/{ja,zh}/push.ts`에 둔다(월요일 묶음 문구 포함).
- 공개 가이드 · FAQ(`packages/app-core/src/i18n/{ko,en,ja,zh}/publicGuidePage.mjs`)에 대항전 항목(자격 · 일정 · 점수 · 보상)을
  더한다. 화면이 켜지는 1단계 배포와 같은 PR에서 한다.

## 6. 밸런스 키 · 켜는 순서

| 키                     | 기본값 | 범위  | 뜻                                                                                        |
| ---------------------- | ------ | ----- | ----------------------------------------------------------------------------------------- |
| `guildWarOpen`         | 0      | 0~2   | 0 없음 · 1 자격 카드와 자격 길드 수 기록만 · 2 탭 · 신청 · cron. `guildOpen`이 0이면 무시 |
| `guildWarMinGuilds`    | 4      | 4~16  | 기를 시작하는 데 필요한 신청 길드 수                                                      |
| `guildWarTiers`        | 0      | 0~1   | 1이면 14길드 이상에서 부를 나누고 승강한다                                                |
| `guildWarPerfPoint`    | 1      | 0~1   | 성과 보조 점수. 0이면 대표전만                                                            |
| `guildWarPerfMargin`   | 5      | 0~30  | 성과 점수를 주는 진행률 차이(%p)                                                          |
| `guildWarMaxAppsPct`   | 70     | 0~100 | 한 사람의 기당 출전 상한(라운드 수의 %, 올림. 0 = 없음)                                   |
| `guildWarOvrCap`       | 0      | 0~600 | 2부 이하 대표 5명 팀 OVR 합 상한(0 = 없음)                                                |
| `guildWarRewardReroll` | 0      | 0~3   | 기당 개인 리롤 상한                                                                       |
| `guildWarRewardScout`  | 0      | 0~1   | 기당 개인 스카우트 상한                                                                   |
| `guildWarChatLine`     | 0      | 0~1   | 길드 채팅에 결과 줄을 올린다(D12 뒤에 켠다)                                               |

- 기본값은 모두 지금 동작(대항전 없음 · 자격 카드 없음 · 보상 없음)이다. 스펙은 `packages/contracts/src/balance-spec.ts`(길드 키
  `guildOpen`~`guildLaunchJoinBy` 뒤), 운영 도구 이름 · 설명은 `packages/contracts/src/balance-text.ts`의 같은 자리에 둔다.
- 서버 읽기는 `guildOpenFrom`(`apps/api/src/db/repos/balance.ts`) 옆에 `guildWarFrom`(0 · 1 · 2와 나머지 키)을 둔다.
- 대표 수 5, 가입 14일, 유망주 30일, 부 · 결과별 보상 표는 `packages/contracts/src/guild-war.ts`의 상수로 둔다.
- 켜는 순서는 이렇다.
  1. 0단계 코드(자격 카드 · `warEligible` · 자격 길드 수 기록 · 운영 도구)를 `guildWarOpen` 0으로 머지 · 배포한 뒤 운영 도구에서 1로
     올린다.
  2. 표 · cron · API · 팀 저장 가지를 배포한다(키가 2 미만이라 꺼진 채).
  3. 화면과 `guildSystemText` 방어 코드를 OTA로 낸다.
  4. 조건이 차면 운영자가 첫 기 행을 만들고 `guildWarOpen` 2(시범 기, 보상 0). 다음 기부터는 결산이 기 행을 만든다(3.2).
  5. 시범 기 뒤 `guildWarRewardReroll` · `guildWarRewardScout`를 올리고 `guildWarMinGuilds`를 6으로 올린다(3.1의 2단계 조건).
  6. `guildWarChatLine` 1.
  7. 자격 14개가 되면 `guildWarTiers` 1 · `guildWarOvrCap`.
- 1번은 바로 하고, 2번부터는 0단계 지표에서 자격 길드가 3개 보일 때 시작한다(8장 10번).

## 7. 고칠 파일 · 테스트

### 7.1 파일

| 영역                           | 파일                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 계약(`packages/contracts`)     | 새 `src/guild-war.ts`(상수 · `guildWarFixtures` · `guildWarRoundCount` · `guildWarMaxApps` · 점수 · 성과 판정 · 순위 · 자동 명단 · 유망주 판정 · 조 나누기, zod 없음), 새 `src/guild-war-api.ts`, `src/guild-api.ts`(`GuildMeResponseSchema`에 `warEligible` · `war`, 카드 · 페이지에 `warStars`), `src/balance-spec.ts`, `src/balance-text.ts`, `src/chat-limits.ts`(`ChatSystem`에 `war`), `package.json`(서브패스 `./guild-war`)                                                                                                                                                                                                                                                                                                                                                                     |
| 서버(`apps/api`)               | 새 `src/routes/guildWar.ts`, 새 `src/cron/guildWar.ts`, 새 `src/db/repos/guildWar.ts`, 새 `src/chat/guildWar.ts`(DO 표 · 함수), `src/chat/room.ts`(RPC 4개), `src/chat/guildMission.ts`(`missionState` 반환에 명단), `src/routes/guilds.ts`(`me` 필드 · `cardOf`), `src/db/repos/guilds.ts`(`deleteGuildStatements`), `src/team/cup.ts`(`activeCompetitionSeasonsQuery`), `src/cron/guildWeeks.ts`(자격 길드 수 기록 · 월요일 미션 알림이 대항전 알림 표시를 기다림), `src/routes/adminGuilds.ts`, `src/db/schema.ts`, `src/db/repos/balance.ts`, `src/edgeKeys.ts`, `src/index.ts`, `src/i18n/ko/guildPush.ts`(영어는 `src/push/text.ts`, 일본어 · 번체 중국어는 `src/i18n/{ja,zh}/push.ts`), `src/routes/kpi.ts`, 새 `migrations/0192_guild_war.sql`(2026-12-12 마지막은 `0191`, 번호는 머지 때 확인) |
| 공통 화면(`packages/app-core`) | 새 `src/guildWarView.ts`, 새 `src/api/guildWar.ts`, 새 `src/i18n/{ko,en,ja,zh}/guildWar.ts`, `src/i18n/{ko,en,ja,zh}/guild.ts`(`leagueSoon`), `src/guildView.ts`(`guildSystemText` 방어 · `war` 줄), `src/i18n/{ko,en,ja,zh}/publicGuidePage.mjs`, `node tooling/scripts/i18n-index.mjs` 실행                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 웹(`apps/web`)                 | 새 `src/ui/guild/GuildWar.svelte` · `GuildWarMatch.svelte` · `GuildWarRoster.svelte`, `Guild.svelte` · `GuildHome.svelte`, `GuildFind.svelte`, 내 팀 화면의 `cycleTeam` 안내                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 앱(`apps/mobile`)              | 새 `src/screens/guild/GuildWar.tsx` · `GuildWarMatch.tsx` · `GuildWarRoster.tsx`, `Guild.tsx` · `GuildHome.tsx` · `GuildFind.tsx`, 내 팀 화면 안내. JS만 바뀌어 OTA로 나간다                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 운영                           | `tooling/scripts/production-release.mjs`(`EXPECTED_TABLES`), `docs/tracking/board.md`, `docs/tracking/decision-log.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

### 7.2 테스트

- `packages/contracts/src/guild-war.test.ts`
  - 대진: 4~8길드에서 모든 쌍이 정해진 횟수만 만나고 한 라운드에 한 길드가 두 번 나오지 않는다.
  - 점수 · 순위: 동률 규칙(마지막은 추첨 번호), 성과 경계(4.9%p · 5%p), 목표 4에서 한 건 차이는 점수 없음 · 두 건 차이는 점수, 둘 다
    0 · 둘 다 1.
  - 성과 분모: 그 주 시작 뒤에 가입했거나 가입 3일이 안 된 길드원은 최근에 접속했어도 `active`에 들지 않는다. 새 길드원 5명을 받아도
    `target3`이 그대로다.
  - 출전 상한: 5 · 6 · 7라운드에서 4 · 5 · 5.
  - 자동 명단: 최근 접속 우선, 유망주 자리, 출전 상한, 상한 때문에 빈 판이 생기면 상한을 넘겨 채움, 자격자 7명 이하 예외, 자격자
    4명(빈 판).
  - 조 나누기: 9~16길드 뱀 배치. 17길드는 신청이 빠른 16개만 배치하고 하나는 `dropped`.
- `apps/api/src/cron/guildWar.test.ts`
  - `guildWarOpen` 2 미만이면 밸런스 조회 외 쿼리 0. **시간 창 밖 tick은 쿼리 0**.
  - 배치: 신청 미달 · 서비스 시즌 개막 7일 미만이면 `starts_at`만 7일 밀고(쓰기 1건) 신청은 남는다. 배치하면 `team_season`이 배치
    시각의 서비스 시즌이고 `rounds_json`이 조 크기의 라운드 수와 맞는다. 17번째 신청은 `dropped`.
  - 한 tick 8경기 예산, 같은 경기를 두 번 계산해도 결과 · 순위 · 출전 횟수가 한 번만 반영된다.
  - **같은 `seed` 열 · 같은 선발이면 스코어가 같다.** 공개 응답 어디에도 `seed`가 없다.
  - 월요일 라운드는 DO의 지난주 값을 쓰고 `guild_weeks` 행이 없어도 계산한다. `warRound`가 `mission_weeks` 행을 만들지 않는다.
  - 해산 길드 부전승, 팀 없는 대표 부전패, 서비스 시즌 전환 뒤에도 고정 팀 시즌으로 계산.
  - 알림: 대상이 대표 + 길드장 · 부길드장뿐이다. 월요일 `source_key`의 주가 방금 끝난 주(`pushSome`과 같은 값)다.
  - 월요일 묶음(`apps/api/src/cron/guildWeeks.test.ts`와 함께): 대항전 알림 대상이 200명을 넘어 여러 tick에 걸쳐도 `pushSome`이
    `guild-war-push:<week>` 표시 전에는 시작하지 않아 사람당 1건이다. 보낼 라운드가 없는 월요일에도 표시가 생겨 미션 알림이 12:00에
    나간다. 표시가 없어도 14:00 뒤에는 미션 알림이 나간다. `guildWarOpen` 2 미만이면 기다리지 않고 쿼리 수가 그대로다. 14:00을
    넘긴 라운드는 대항전 알림 없이 `notified_at`만 찬다.
  - 결산: 승강 결과, `war_stars` +1(조가 둘이면 두 조 1위 모두), 보상 행 규칙(출전 0 · 미션 기여 1이면 받음, 출전 0 · 기여 0이면
    없음, 기 도중 가입 · 탈퇴 · 추방자 없음, 사람당 하나), 다음 기 행 생성(`team_season` · `rounds_json`은 NULL), 두 기 전 경기 삭제.
  - 결산과 4주차 마감: **4주차에만 기여한 길드원**은 `guild_week_members`에 4주차 행이 없어도(마감 전) 받는다. **4주차 마감이 실패해
    행이 없는 길드**의 기여자도 받는다. 결산이 `guild-week:<week>` 표시를 읽지 않는다.
- `apps/api/src/routes/guildWar.test.ts`
  - 공개 GET 셋은 쿠키가 있어도 `sessions` · `profiles`를 조회하지 않는다(`apps/api/src/routes/hof.test.ts` 방식).
  - 신청 · 명단은 길드장 · 부길드장만(길드원 403). 배치 뒤 신청 · 취소 409. 명단 저장이 D1에 쓰지 않는다.
  - 유망주 · 자격 · 출전 상한 위반 400, 보상 두 번 받기 멱등, 상한 0이면 받을 것 없음, 결산 35일 뒤 받기 409.
  - `me`: 키 0이면 두 필드 없음 · 추가 쿼리 없음. 1이면 `warEligible`만 있고 DO 호출이 늘지 않음, 길드원 4명 길드에는 없음. 2면 `war`.
  - 계정 삭제 뒤 경기 상세가 "떠난 구단주"로 나오고 `guild_war_rewards` 행이 없다.
- 팀 저장 테스트(`apps/api/src/team/saveOwnerTeam.ts` 대상, 새 파일이거나 기존 팀 저장 테스트): 시즌 전환 뒤 참가 길드의 길드원은 고정
  시즌 팀 저장 200, 비참가 길드원 · 끝난 기는 409 `SEASON_CLOSED`.
- `apps/api/src/chat/room.test.ts`: 명단 저장 · 조회 · 출전 횟수, 같은 라운드 `warPlayed` 재호출 무시, 길드 방이 아닌 방에서는 표를
  만들지 않는다. `warApps`가 지난주 기여자를 돌려주고 마감(`missionClose`) 뒤에도 같다.
- `packages/app-core`: `guildSystemText`가 모르는 kind에 빈 문자열을 낸다. `i18n.test.ts` 네 언어 키 일치.
- e2e `apps/web/e2e/guild-war.spec.ts`: 탭을 열 때만 호출하고 탭을 오가도 같은 GET을 다시 부르지 않는다. 닫힌 상태에서는 탭이 없다. 빈
  순위표 · 오류 상태.
- 밸런스 · 골든: `packages/game`을 바꾸지 않아 `golden.test.ts`와 fulltime-sim 결과는 그대로여야 한다.
- 대항전 균형은 `apps/api/src/team/sim.test.ts` 방식의 순수 계산으로 따로 본다: 팀 OVR 차 0 · 3 · 6에서 5판 + 성과 1점의 라운드 승률
  표, 그리고 **미션 종류 4개 × 길드 크기(5 · 8 · 12 · 20)별 성과 1점 발생률**. 강한 쪽 승률 75% 이하를 목표로 한다(목표값은 **추측**).

## 8. 승인된 결정 (2026-12-12)

오너가 추천안 10개를 모두 승인했다. 1번부터 7번은 기획서에서 이미 승인된 결정을 바꾸는 것이고 8번부터 10번은 새로 정한 것이다. 바뀐 기획서 항목은
[`guild-community-plan.md`](guild-community-plan.md)에 "(2026-12-12 변경, guild-war-design.md)"로 표시했다.

| #   | 결정                       | 승인된 안                                                                                                                              | 버린 안                                                                                                                                                                                 | 바뀌는 기획 항목                 |
| --- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| 1   | 화면 이름                  | **길드 대항전**(단계는 대항전 1부 · 2부). 지금 안내 문구 "길드 리그"도 같이 바꾼다                                                     | "길드 리그" 유지(오프사이드 리그와 화면 · 알림에서 헷갈린다)                                                                                                                            | 6장 제목 · 6.4                   |
| 2   | 이벤트형 대항전            | **버리고 단일 조 시범 기가 그 다리 역할을 한다.** 이벤트형은 표 2개 · 별도 성과 집계를 새로 만들어야 하고 정규 기에서 다시 쓰지 않는다 | 이벤트형을 먼저 낸다(cron 경기가 없어 가볍고 2길드로도 열리지만 정규 기에서 버려진다)                                                                                                   | 결정 15 · 6.5 · 9.1 · 9.4 · 10.2 |
| 3   | 여는 숫자                  | **시범 기는 자격 길드 4개 · 2주 연속, 승강은 14개 · 2주 연속**                                                                         | 16개까지 기다림 / 대표 3명으로 낮춰 바로 열기(판 수가 적어 운이 커진다)                                                                                                                 | 결정 15 · 6.5 · 10.3             |
| 4   | 자격 길드 정의             | **대표 자격 길드원 5명 이상 + 활동 길드원 5명 이상**(생성 14일 이상은 그대로)                                                          | 길드원 8명 이상 유지(설계 시점에 2곳뿐)                                                                                                                                                 | 6.5                              |
| 5   | 성과 보조 점수의 원천      | **주간 미션 진행 ÷ 활동 길드원 기준 목표**(새 집계 없음, 미접속자를 내보낼 유인 없음)                                                  | 별도 성과 점수(상위 10명 평균, 새 카운터) / 길드가 보는 미션 진행률 그대로(유령 길드원이 많은 길드가 불리)                                                                              | 결정 14 · 6.2 · 6.3 · 6.8        |
| 6   | 명단 잠금                  | **계산 시각까지 변경 가능 + 실제 선발 + 비공개 시드**                                                                                  | 라운드 시작 잠금 + 선발 사본 저장(D1 쓰기와 표가 는다) / 계산 1시간 전 잠금(리그와 같음, 팀 저장 경로에 검사 추가)                                                                      | 6.8 · 6.9 · 8장 위험 표          |
| 7   | 서비스 시즌 경계           | **기 시작 때 팀 시즌을 고정하고 끝까지 치른다.** 팀 저장 경로(`activeCompetitionSeasonsQuery`)에 가지 하나가 따라온다                  | 시즌 마감이 확정되면 그 시점 순위로 조기 결산(짧은 기가 생긴다)                                                                                                                         | 결정 16 · 6.4                    |
| 8   | 알림 대상 · 주제           | **대표로 선 사람 + 길드장 · 부길드장, 주제 `league`**, 월요일은 미션 알림과 한 건                                                      | 길드원 전원(큰 표 `notifications`에 주 2회 쓰기) / 주제 `reward`(보상이 아닌 알림이 섞인다) / 새 `guild` 주제(옛 앱 설정 화면에 없다, `packages/contracts/src/push.ts`의 `PUSH_TOPICS`) | 6.7 · 9.6                        |
| 9   | 0단계 자격 카드를 누구에게 | **길드원 5명 이상 길드에만**(설계 시점 3곳)                                                                                            | 모든 길드(1~3명 길드 11곳에 닿을 수 없는 목표가 보인다)                                                                                                                                 | 10.2                             |
| 10  | 본 구현 시작 시점          | **0단계는 바로, 서버 · 화면은 자격 길드가 3개 보일 때.** 그사이에는 길드를 키우는 작업을 먼저 한다                                     | 지금 전부 만들어 꺼 두기(그동안 코드가 묵는다)                                                                                                                                          | 10.3                             |

묻지 않고 기본값으로 둔 것:

- 보상 대상은 기획 6.6("출전 1회 이상 또는 기여 1 이상")대로 하고, 기 도중 탈퇴 · 추방자는 주지 않는다.
- 자동 명단은 최근 7일 접속자를 먼저 뽑고 모자랄 때만 미접속자를 넣는다(기획 6.8 "미제출이면 자동 명단, 기권 없음").
- 시범 기 보상은 명예만이다. 보상 키 기본값이 0이라 정규 기를 켤 때 수치만 정한다.
- 코드 · 표 이름(`guildWar*`)과 API 경로(`/v1/guild-war`).

### 단계별 판단 지표

| 단계      | 보는 지표                                                                                                                                                                            | 다음 단계로 가는 기준                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| 0         | 자격 길드 수(`guild-war-eligible:<week>`), 길드원 수, 대표 자격 길드원 수, 자격 카드를 본 뒤 가입 · 팀 생성                                                                          | 본 구현 시작: 자격 길드 3개. 시범 기: 자격 길드 4개 이상 2주 연속                                                |
| 1 시범 기 | 자격 길드 중 신청 비율, 길드장이 직접 낸 명단 비율, 대항전 탭을 연 길드원 비율, 이변 비율, 5:0 라운드 비율, 성과 1점 발생률, 참가 · 비참가 길드의 7일 활동 길드원 변화, cron 오류 수 | 신청 4개 이상 유지, 탭 열람 50% 이상, 5:0 라운드 30% 미만, cron 오류 0 (수치는 **추측**, 시범 기 뒤 다시 정한다) |
| 2 정규    | 다음 기 재신청 비율, 보상 받기 비율, 리롤 · 스카우트 재고 변화, 새 자격 길드 수                                                                                                      | 재신청 70% 이상 + 자격 길드 14개 2주 연속                                                                        |
| 3 승강    | 부별 이변 비율, 강등 길드의 다음 기 신청 비율, 2부 OVR 합 분포                                                                                                                       | -                                                                                                                |

## 9. 구현 전 확인할 것

- 운영 D1의 실제 자격 길드 수(팀 보유 · 가입일 포함). 설계의 "2~3개"는 추측이다. 0단계의 `guild-war-eligible:<week>` 기록으로 확인한다.
- 월요일 한 건 묶음의 주제. 대항전 알림이 먼저 `league` 주제로 남으면 같은 `source_key`의 미션 보상 알림(지금 `pushSome`은 `reward`
  주제)은 들어가지 않는다. `league`를 끄고 `reward`만 켠 사람이 월요일 미션 보상 푸시를 놓치지 않는지 구현 때 정한다. 4.3의 순서
  규칙(표시를 기다림 · 14:00 뒤 포기)과 한 묶음으로 정한다. 후보는 받을 미션 보상이 있는 사람의 묶음 알림만 `reward`로 보내는 것이다.
- 승격 · 강등 자리 수와 `dropped` 길드를 고르는 순서. 승강을 여는 형식이 1부 7 + 2부 7이라 기획서 원안의 "7 · 8위 강등"을 그대로 쓸
  수 없다. 승강 구현 때 정한다.
- 서비스 시즌의 개막 시각을 서버가 어디서 읽는지(3.2의 "개막 7일 미만" 판정). 배치 단계에서 쿼리가 늘지 않는 값을 쓴다.
- 알림 target. 계약의 화면 값은 `home` · `owner` · `team` · `market` · `settings` · `chat`뿐이라
  (`packages/contracts/src/notifications.ts`) 길드 화면을 바로 가리킬 수 없다. `owner`가 옛 앱에서 어느 화면을 여는지 확인한다.
- 8경기 tick의 실제 실행 시간과 `detail_json` 크기(추측 3~5KB).
- 7.2의 균형 표(라운드 승률 · 성과 1점 발생률)는 아직 돌리지 않았다. 시범 기를 켜기 전에 돌린다.

## 10. 남은 일

- **안내 문구 이름 바꾸기(코드 변경)**: 찾기 화면의 `guild.leagueSoon`이 지금 "길드 리그를 준비하고 있어요"다. 네 언어
  (`packages/app-core/src/i18n/{ko,en,ja,zh}/guild.ts`)를 "길드 대항전"으로 바꾼다. 0단계 PR에 넣는다.
- **0단계 구현(바로)**: `guildWarOpen` 키, `/v1/guilds/me`의 `warEligible`, 정보 탭 자격 진행 카드(웹 · 앱, 네 언어), 주간 마감의
  자격 길드 수 기록, 운영 도구의 자격 길드 수.
- **본 구현(자격 길드 3개가 보일 때)**: 6장 켜는 순서 2번부터. 9장을 먼저 확인한다.
- 공개 가이드 · FAQ 네 언어는 화면이 켜지는 배포와 같은 PR에서 고친다.
- 기획서에만 있고 이 설계에 없는 것(대표 추천 투표, 라운드 MVP, 길드 명예의 전당 탭, 우승 멤버 칭호, 우승 시즌 엠블럼 테두리, 부 우승
  배지 · 승격 표시, AI 기사 · 라운지 공유, 데일리 시드 종목)은 정규 기 뒤에 따로 정한다. 시범 기의 "명예"는 우승 별(`war_stars`)과
  순위표의 결과 표시뿐이다.
