# T-10-083: GA4 최소 행동 측정 기획

작성일: 2026-09-28 · 상태: 기획 / 구현·운영 설정 미적용

확인 기준: 원격 main `bfb8317248c229f98eb15e38710673e432dce5ec`.

## 1. 목적과 범위

Cloudflare의 트래픽·성능·Workers/D1 사용량 모니터링은 유지한다.
GA4는 홍보 유입이 실제 플레이로 이어지는지, 첫 커리어를 진행하고 다시 시작하는지
판단하는 데 사용한다. 방문 수를 한 대시보드 더 만들기 위한 도입은 아니다.

첫 단계는 웹 스트림 1개와 핵심 행동 이벤트에 한정한다. 광고 연동, Google Signals,
User-ID, 서버 측 태깅, BigQuery, 별도 분석 DB, 모든 클릭·턴·경기 추적은 제외한다.
이 문서는 측정 계약의 제안이며 실제 GA 속성 생성·개인정보 고지·배포는 구현 단계에서 처리한다.

판단할 질문:

1. 유입 채널별로 방문한 사람 중 실제 선수를 생성하는 비율은 얼마인가?
2. 생성 → 첫 시즌 완료 → 은퇴 사이에서 얼마나 진행하고 어디에서 멈추는가?
3. 은퇴한 사람이 다음 커리어를 시작하는가? 다른 포지션·유형도 선택하는가?
4. 커리어 공유 버튼을 누른 뒤 링크 복사까지 성공하는가?

## 2. 현재 코드와 연결 후보

| 확인한 코드                                    | 현재 동작                                  | 측정 설계에 주는 제약                               |
| ---------------------------------------------- | ------------------------------------------ | --------------------------------------------------- |
| `apps/web/src/main.ts`, `ui/App.svelte`        | Svelte SPA 초기화와 내부 화면 분기         | URL만으로 모든 화면 전환을 알 수 없음               |
| `apps/web/src/ui/actions.ts`의 `startCareer`   | newGame → save → game 화면                 | 생성 버튼 클릭이 아니라 실제 새 커리어 생성 후 측정 |
| 같은 파일의 `endSeason` 호출 경로              | 시즌 종료 → uploadSeason → save            | 첫 종료 전환에서 측정, 보고서 다시 열기는 제외      |
| 같은 파일의 `doRetire`                         | retire → 업로드 요청 → save → retired 화면 | 실제 은퇴와 은퇴 화면 열람을 구분                   |
| `apps/web/src/ui/helpers.ts`, `game/outbox.ts` | 비동기 업로드·재시도·옛 은퇴 기록 업로드   | outbox 성공을 플레이 이벤트 발생 기준으로 삼지 않음 |
| `apps/web/src/ui/ShareBar.svelte`              | 링크 유효성 확인 후 클립보드 복사          | 버튼 클릭, 복사 성공, 실제 SNS 게시를 구분          |
| `apps/web/src/ui/helpers.ts`의 `APP_VERSION`   | 빌드 커밋 식별자                           | 배포별 관측 구분에 재사용 가능                      |

apps/packages에서 gtag·dataLayer·Google Analytics/GTM 식별자·Cloudflare beacon 참조를
검색했으나 일치하는 연결 코드를 찾지 못했다. 이것은 소스 점검 결과이며 대시보드 자동 삽입이나
별도 운영 설정까지 확인한 것은 아니다. 프로덕션 네트워크 점검으로 이중 설치 여부를 확인한다.

## 3. 초기 이벤트 계약

공통값은 `measurement_version=1`, `app_version`이다. 게임 이벤트에는 가능한 경우
`position`(FW/MF/DF/GK), `player_trait`(early/late/iron/star), `balance_version`을 붙인다.
값은 고정 열거형/버전으로 제한하고 모르는 값은 `unknown`으로 처리한다.

| 이벤트                      | 발생 조건                                                          | 범위·중복 규칙                               | 추가 값                                               |
| --------------------------- | ------------------------------------------------------------------ | -------------------------------------------- | ----------------------------------------------------- |
| `page_view`                 | 최초 화면과 주요 화면의 실제 전환                                  | 하나의 전환에서 1회. 재렌더는 제외           | 정규화한 화면 URL·제목                                |
| `career_start`              | startCareer가 새 상태를 만들고 저장을 시도한 후 게임 화면으로 전환 | 커리어당 1회. 후보 뽑기·이어서 하기는 제외   | `start_context`, `position_changed`, `trait_changed`  |
| `first_season_complete`     | 새 커리어의 첫 시즌 종료 기록이 생성됨                             | 커리어당 1회. 학교 마지막 시즌도 포함        | `career_origin`                                       |
| `career_retire`             | doRetire에서 실제 은퇴 기록 생성                                   | 커리어당 1회. 옛 기록 소급 업로드·조회 제외  | `career_origin`, `completed_seasons_bucket`, `ending` |
| `career_share_click`        | 활성 공유 버튼의 사용자 클릭                                       | 비활성 중 재클릭 제외. 별도 재시도는 새 시도 | `share_method=pending` (T-11-668 전: `copy_link`)     |
| `career_share_copy_success` | 해당 시도의 clipboard write가 resolve                              | 시도당 1회. 실패/수동 복사 안내는 제외       | `share_method=copy_link`                              |

새 커리어 시작은 별도 이벤트를 또 보내지 않고 `career_start.start_context`로 구분한다:
`first_observed`, `after_retirement`, `replace_active`, `unknown`.
`after_retirement`는 직전 커리어 은퇴 이후 최초의 새 생성에만 붙이며, 과거에 은퇴 경험이
있다는 이유로 모든 생성을 반복 플레이로 분류하지 않는다. 상태를 잃었으면 unknown이다.
`first_observed`는 해당 브라우저에서 처음 관측했다는 뜻이지 생애 첫 플레이어라는 뜻이 아니다.

`position_changed`/`trait_changed`는 after_retirement일 때 직전 은퇴 선수와 비교한
true/false/unknown이다. 후속 생성 정보를 사용자 입력 원문으로 보내지 않는다.
`career_origin`은 측정 활성 상태에서 생성 이벤트를 기록한 `observed_start`와
기존 세이브/도중 동의 등 생성부터 관측하지 못한 `preexisting_or_unknown`을 구분한다.
완료 시즌 수는 0/1/2–5/6–10/11+ 구간으로 보낸다. 은퇴 이벤트는 명예의 전당 등재를 뜻하지 않는다.

`career_start`의 `replaced_seasons`(T-11-990)는 `replace_active`일 때만 붙는다. 두고 떠난 선수가 마친
시즌 수를 위와 같은 구간으로 보내고, 알 수 없으면 `unknown`이다. GA4에서 보려면 이벤트 범위 맞춤 측정기준으로 등록한다.

앱(Firebase Analytics)은 숫자 매개변수를 실수로 보내 맞춤 측정기준에서 `(not set)`이 된다. 측정기준으로 쓰는
숫자(`milestone_seasons`, `balance_version`)는 앱에서 글자로 바꿔 보낸다(`analytics-native.ts`, T-11-990).
새 숫자 측정기준을 만들면 그 목록에도 더한다.

초기 핵심 이벤트(key event)는 `career_start`, `career_retire` 두 개만 제안한다.
복사 성공은 실제 공유 게시나 유입 성과로 이름 붙이지 않는다. 이미지 저장 등은
실제로 반영된 경로를 확인한 뒤 별도 계약으로 추가한다.

### 3.1 커리어 링크 공유 (T-11-668)

은퇴 커리어 공유 버튼(`ShareBar.svelte`)은 네이티브 공유 시트(`navigator.share`)를 먼저 쓰고, 없거나
취소가 아닌 오류면 클립보드 복사로 넘어간다. 이벤트 이름·매개변수의 코드 정본은
`packages/app-core/src/shareMeasurement.ts`, 순서는 `apps/web/src/ui/shareFlow.ts`다.
모든 공유 이벤트에 `share_contract=2`를 붙여 옛 판과 나눈다.

| 이벤트                        | 언제                                                                                         | `share_method`               | 추가 값                       |
| ----------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------- | ----------------------------- |
| `career_share_click`          | 활성 공유 버튼 클릭(시도 1회의 시작)                                                         | `pending`                    |                               |
| `career_share_preview`        | 링크 확인 · `canShare` 통과 뒤 `navigator.share`를 호출하기 직전(OS 공유 시트를 열려는 시도) | `native_share`               |                               |
| `career_share_native_success` | `navigator.share`가 resolve(사용자가 OS 시트에서 대상을 고름)                                | `native_share`               |                               |
| `career_share_cancel`         | `navigator.share`가 `AbortError`(사용자가 시트를 닫음). 복사로 넘어가지 않는다               | `native_share`               |                               |
| `career_share_copy_success`   | 클립보드 쓰기가 resolve                                                                      | `copy_link`                  |                               |
| `career_share_failure`        | 링크 확인 실패(`link`), 취소가 아닌 시트 오류(`native`, 뒤이어 복사), 클립보드 거절(`copy`)  | `native_share` / `copy_link` | `failure_stage`, `error_kind` |

- **preview는 시트가 실제로 떴다는 뜻이 아니다.** 호출 직후 브라우저가 거절하면(제스처 만료 등)
  `failure`(`native`)가 뒤따른다. `canShare`가 false면 preview 없이 바로 복사하며 실패로 세지 않는다.
- **OS 공유 성공은 실제 SNS 게시 완료를 보장하지 않는다.** 대상 앱에서 게시를 취소해도 resolve될 수 있다.
  복사 성공도 붙여 넣기·게시를 뜻하지 않는다.
- 네이티브 실패 뒤 복사로 넘어가면 `failure`(`native`)와 복사 결과(`copy_success` 또는 `failure`(`copy`))가
  한 번씩 남는다. 한 시도는 끝 이벤트(`native_success` · `cancel` · `copy_success` · 마지막 `failure`) 하나로 끝난다.
- `failure_stage=link`는 링크 확인·업로드 준비가 실패해 공유를 시작하지 못한 경우다(은퇴 기록 미업로드·거절·네트워크).
  이때 `share_method`는 시도하려던 경로(시트가 있으면 `native_share`)다. `error_kind`는
  `not_allowed`/`invalid_data`/`unknown` 고정 목록이고 오류 원문은 보내지 않는다.
- 이중 전송은 하지 않는다. 같은 성공이 두 이름으로 나가지 않으므로 합쳐 세지 않는다.
- **과거 한계:** T-11-668 배포 전(`share_contract` 없음)의 `career_share_copy_success`에는 네이티브 공유
  성공이 섞여 있고(`share_method=copy_link`로 잘못 표시), 취소·실패·미리보기는 남지 않았다. 배포 전 수치는
  "네이티브 성공 + 복사 성공" 합계로만 읽고, 복사율이나 네이티브 비율 추이에 쓰지 않는다.
  배포 뒤 같은 이름은 복사 성공만 뜻한다. 옛 판과 비교할 때는 `native_success + copy_success`를 쓴다.
- **앱(T-11-676):** 앱 공유 버튼(`apps/mobile/.../ShareBar.tsx` → `shareFlow.ts`)도 같은 계약으로 보낸다(Firebase, 플랫폼 iOS ·
  Android). 앱은 RN `Share.share`라 `canShare`가 없어 링크 확인 뒤 항상 `preview`를 보낸다. iOS는 시트를 닫으면 `cancel`,
  **Android는 대상을 고르지 않아도 `native_success`로 끝난다**(RN이 취소를 알려 주지 않는다). Android `native_success`는
  "시트를 열었다"로 읽는다. T-11-676 OTA 전 앱 공유는 남지 않았다.

### 3.2 강화권 · 스카우트권 구매 퍼널 (T-11-671)

잠재력 강화권 · 프리미엄 스카우트권 구매 화면의 단계를 이벤트 하나 `commerce_stage`로 남긴다(웹 GA4 · 앱 Firebase).
코드 정본은 `packages/app-core/src/commerceStage.ts`. **매출 이벤트가 아니다** — `purchase` · `in_app_purchase` · 금액 ·
통화 · 가격 · 추정 매출은 싣지 않고, 구매 수 · 매출은 서버 거래 원장으로만 센다. iOS 자동 `in_app_purchase`와 더하지 않는다.
결제 GA4 `purchase`는 3.3에서 따로 보낸다.

매개변수는 허용 목록만: `commerce_contract=1`, `stage`, `offer_item`(`boost`/`scout`), `entrypoint`(`shop`/`player_tab`),
`store`(`apple`/`google`/`xsolla`), `pack_size`(1·3·5·10·50·100), `reason`(오류 단계만, 고정 목록) + 기존 공통 값(앱 판 등).
프로필 · 커리어 · 거래 · 주문 ID, 토큰, 영수증, 주소, 오류 원문은 보내지 않는다. 리롤권 · 이름 변경권 · 패스 · 멤버십은 대상이 아니다.

| stage              | 앱(App Store · Google Play)                                                           | 웹(엑솔라)                                |
| ------------------ | ------------------------------------------------------------------------------------- | ----------------------------------------- |
| `offer_view`       | 가격을 받은 활성 묶음이 지금 스크롤 창 안에 절반 이상(`measureShown`), 자리마다 한 번 | `intersectionRatio ≥ 0.5`, 자리마다 한 번 |
| `offer_select`     | 활성 묶음 버튼으로 결제 시작(결제 중 막힌 버튼은 없음)                                | 같음                                      |
| `checkout_request` | 스토어 연결 뒤 `requestPurchase` 호출 직전                                            | 주문 생성 요청 직전                       |
| `checkout_pending` | 스토어 보류 알림(이 시도는 여기서 끝)                                                 | 남기지 않음                               |
| `checkout_cancel`  | 스토어 `UserCancelled`(리스너 또는 거절된 요청)                                       | 남기지 않음                               |
| `checkout_error`   | `store_unavailable` · `start_failed` · `store_error`                                  | `start_failed`(주문 생성 실패)            |
| `grant_ack`        | 기존 `POST /v1/items/iap` 성공 응답 뒤(진단용 확인)                                   | 남기지 않음                               |
| `grant_fail`       | 같은 응답 실패: `grant_retryable` · `grant_rejected`                                  | 남기지 않음                               |

### 3.3 결제 GA4 `purchase` (T-11-966)

광고 캠페인별 수익(ROAS, `firstUserCampaignName` × 구매 수익)을 GA4에서 보려고 서버가 확인한 결제에 GA4 권장 이벤트
`purchase`를 한 번 보낸다(2026-12-15부터, 그 전에는 보내지 않았다). 코드 정본은 `packages/app-core/src/purchaseEvent.ts`.
매출 정본은 그대로 서버 원장이고, 이 이벤트는 GA4 귀속용이다. 3.2 `commerce_stage`와는 별개다.

- 매개변수: `transaction_id`(Google Play 주문 id · 웹 주문 id `wp_…`, 100자까지), `value`(한국 기준가, 서버 매출 추정과
  같은 정가표 · 멤버십 첫 달 할인은 할인가), `currency=KRW`, `store`(`google`/`xsolla`), `items=[{item_id=상품 id, price, quantity=1}]`.
  나라별 현지 가격 · 세금 · 수수료는 반영하지 않는다.
- 앱(Android만): 아이템 묶음 · 시즌 패스 · 첫 구매 묶음 · 멤버십 첫 결제는 서버 확인(`POST /v1/*/iap`) 성공 뒤, 광고 제거는
  게스트도 사서 스토어가 결제를 알린 때. 이번 실행에서 사기 버튼을 누른 그 상품의 새 거래(버튼 5분 전 이후 거래 시각)만
  보낸다. 앱 재실행 복구 · 지급 다시 확인 · 구매 복원 · 보류 뒤 결제 · 앱 밖 구독 갱신은 보내지 않는다(적게 센다).
- iOS는 보내지 않는다. Firebase가 StoreKit 거래를 자동 `in_app_purchase`로 남기고 GA4 구매 수익이 둘을 더해 겹친다.
- 웹(엑솔라): 결제창에서 돌아와 주문 상태가 `PAID`로 확인되면(또는 다음 방문 때 미확인 주문을 확인하면) 한 번. 이 변경
  전에 저장된 미확인 주문은 상품 id가 없어 보내지 않는다.
- 이용 분석 동의를 하지 않았으면 보내지 않는다(앱 `nativeAnalytics` · 웹 `browser.ts`가 본다). 동의를 받기 전 결제는 쌓아
  두었다가 보내지 않는다. 동의 거부 사용자까지 세려면 서버 Measurement Protocol이 필요하지만, 동의 규칙상 하지 않는다.

- **동의:** 보내는 순간의 이용 분석 동의만 본다(광고 측정 동의는 보지 않음). 쌓아 두거나 나중에 다시 보내지 않는다. 앱은 SDK 줄에
  올라간 전송도 실제 호출 직전에 동의 · 계정 epoch를 다시 본다. 웹은 철회 때 기존 `stop()`이 이 탭 gtag 큐를 비운다.
- **계정 · 동의 변화:** 앱은 세션이 바뀌거나 동의가 바뀌면(거절 → 재동의 포함) 진행 중 시도와 서버 확인 중인 시도를 버려
  `grant_ack` · `grant_fail`을 남기지 않는다. 웹은 주문 응답을 기다린 뒤의 `checkout_error`를 같은 조건(계정 키 · 동의 epoch)으로 거른다.
- **복구 · 중복:** 앱 시작 복구 · '지급 다시 확인' · 같은 거래의 두 번째 콜백은 새 시도도 성공도 만들지 않는다. 동기화 · 복구에서
  이미 본 거래, 스토어 거래 시각이 시도 시작(버튼을 누른 기기 시각)보다 이른 거래(1초 전도 포함), 거래 id · 시각이 없는 콜백은
  애매한 것으로 보고 시도를 버린다(적게 센다).
- **한계:** `grant_ack`은 진단용 확인이지 "새 구매 정확히 한 번"이 아니다. 서버 응답에 새 지급 여부가 없어 거래 시각 · 이미 본
  거래로만 거른다. 기기 시계가 스토어보다 빠르면 진짜 구매도 빠진다(여유를 두지 않음). 보류 뒤 나중에 완료된 구매, 애매한 콜백 뒤의
  진짜 구매는 세지 않는다. 노출 순간 동의 · SDK · 태그가 준비되지 않았으면 그 자리의 노출은 버리고 나중에 동의해도 다시 보내지
  않는다(늦은 동의의 노출 유실). 웹 `checkout_request`는 같은 탭 이동 직전이라 일부 유실될 수 있다.
- **웹 제외 단계:** 결제창은 같은 탭을 떠나고, 주문 상태 `CANCELED`는 환불 · 차지백이며, 결제창 닫기 · 돌아옴 · 포커스 · 잔액
  변화로는 취소 · 성공을 알 수 없다. 시도를 이어 갈 새 기기 저장(주문 ID 표시)도 만들지 않아 웹은 `checkout_request`까지만 남긴다.
- **웹 기본 동의 지역:** T-11-597 뒤 유럽 · 영국 · 스위스 밖(쿠키 `offside_consent_region=notice`)은 아직 고르지 않았으면 이용
  분석을 켠 것으로 둔다. 이 퍼널도 그 이용 분석 동의를 그대로 따른다(따로 묻지 않음). 앱은 지역 기본값 없이 동의 창에서 고른
  사람만 보낸다. 웹 · 앱 분모를 비교할 때 이 차이를 함께 적는다.

### 3.3 로그인 시도 · 이번 시즌 팀 저장 · 따라가기 안내 (T-11-792)

은퇴 → 로그인 연결 → 구단주 팀 만들기 구간과 첫 커리어 따라가기 안내의 단계별 이탈을 본다(웹 GA4 · 앱 Firebase, 같은 이름).
코드 정본은 `packages/app-core/src/funnelEvents.ts`. 매개변수는 아래 허용 목록 값뿐이고 프로필 · 커리어 ID, 닉네임, 팀 이름,
서버 오류 문장은 싣지 않는다. 목록 밖 사유는 `other`로 접고, 목록 밖 곳 · 단계는 이벤트를 버린다. 화면 동작 · 요청은 바뀌지 않는다.

| 이벤트             | 언제                                             | 매개변수                                 | 중복 규칙                     |
| ------------------ | ------------------------------------------------ | ---------------------------------------- | ----------------------------- |
| `login_attempt`    | 로그인 버튼을 누른 한 번의 시도와 그 끝          | `place`, `provider`, `outcome`, `reason` | 시도마다 시작 1회 + 끝 1회    |
| `team_create_view` | 팀이 아직 없는 구단주가 이번 시즌 팀 화면을 받음 | `players`                                | 실행(웹은 탭)마다 한 번       |
| `team_create_done` | 이번 시즌 팀이 없던 상태에서 저장 성공           | `starters`, `signup_days`, `first_team`  | 저장 성공마다(팀이 없던 때만) |
| `team_save_fail`   | 팀 저장이 실패함(서버 거절 · 답을 받지 못함)     | `reason`, `mode`                         | 실패마다                      |
| `rank_match_start` | 랭크 경기를 걸어 시작함(T-11-864b)               | `ovr_group`                              | 시작마다                      |
| `onboard_view`     | 가입 3일 안 홈 '오늘 할 3가지' 카드가 보임       | `done_n`                                 | 실행마다 한 번                |
| `onboard_click`    | 카드의 다음 단계 버튼을 누름                     | `step`(`retire` · `team` · `ranked`)     | 누를 때                       |
| `onboard_close`    | 카드를 닫음                                      | `done_n`                                 | 누를 때                       |
| `onboard_done`     | 3단계를 다 끝낸 카드가 보임                      | -                                        | 실행마다 한 번                |
| `tutorial_step`    | 따라가기 안내의 단계 말풍선이 실제로 보임        | `step`                                   | 실행마다 단계별 한 번         |
| `tutorial_skip`    | 건너뛰기를 누름(`step`은 누른 때의 단계)         | `step`                                   | 누를 때                       |
| `tutorial_done`    | 마지막 단계에서 완료를 누름                      | `step`(`retire`)                         | 누를 때                       |

| 매개변수      | 값                                                                                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `place`       | `owner` · `settings` · `home`(출석) · `retire`(은퇴 화면 선수 지키기 카드) · `chat` · `board` · `team_comments` · `league` · `cup` · `market` · `shop` · `packs`(앱 상품 묶음) · `manager` · `team` · `rename` · `other`          |
| `provider`    | `google` · `apple`                                                                                                                                                                                                                |
| `outcome`     | `start`(누름) · `cancel`(사용자가 닫음) · `fail` · `linked`(지금 프로필에 연결) · `switched`(기존 계정으로 전환)                                                                                                                  |
| `reason`      | 로그인(`fail`일 때만): `session` · `rate_limited` · `unavailable` · `exchange` · `state`(서버 코드), `offline` · `start` · `provider` · `token` · `finish` · `inapp`(클라이언트 단계), `other`                                    |
| `reason`      | 팀 저장: `RESERVED_NAME` · `BLOCKED_WORD` · `DUPLICATE_PLAYER` · `PLAYER_NOT_ELIGIBLE` · `COACH_NOT_ELIGIBLE` · `SEASON_CLOSED` · `LEAGUE_LINEUP_LOCKED` · `CUP`(컵 검사 `CUP_*` 묶음) · `network`(서버 답을 받지 못함) · `other` |
| `mode`        | `create`(이번 시즌 팀이 없던 때의 저장) · `edit`(그 밖)                                                                                                                                                                           |
| `players`     | 넣을 수 있는 은퇴 선수 수 구간 `0` · `1_4` · `5_10` · `11_plus`                                                                                                                                                                   |
| `starters`    | 채운 선발 자리 수 구간 `0` · `1_5` · `6_10` · `11`                                                                                                                                                                                |
| `signup_days` | T-11-864b 가입(계정 만든 시각)부터 지난 날 구간 `0` · `1` · `2_3` · `4_7` · `8_30` · `31_plus`(계정을 모르면 없음)                                                                                                                |
| `first_team`  | T-11-864b `1` = 지난 시즌 팀도 없던 생애 첫 팀, `0` = 그 밖(옛 응답이면 없음)                                                                                                                                                     |
| `ovr_group`   | T-11-864b 내 팀 OVR 구간 `ovr0`(90 미만) · `ovr90` · `ovr95` · `ovr100`(팀 랭킹 구간 탭과 같은 경계)                                                                                                                              |
| `done_n`      | T-11-864b 끝낸 단계 수 `0`~`3`                                                                                                                                                                                                    |
| `step`        | `new` · `pos` · `focus` · `candidates` · `cands` · `start` · `go` · `choice` · `season` · `retire`(`tutorial.ts`의 순서)                                                                                                          |

- **뉴비 지표(T-11-864b):** 가입 7일 안 팀 생성률은 `team_create_done`의 `first_team=1` 중 `signup_days`가 `0`~`4_7`인 사용자 수를
  같은 기간 신규 사용자로 나눈다. 첫 팀 구단주 D7은 GA4 코호트 탐색(포함 조건 `team_create_done` · `first_team=1`, 재방문 7일째)으로
  본다. OVR 90 미만 팀 랭크 경기 수는 `rank_match_start`의 `ovr_group=ovr0`이다. 맞춤 측정기준(`signup_days` · `first_team` ·
  `ovr_group` · `done_n` · `step`)은 소급되지 않으므로 배포 날 GA4에 등록한다.
- **동의:** 기존 이용 분석 동의 틀을 그대로 쓴다. 앱은 동의 창에서 고른 사람만, 웹은 3.2의 기본 동의 지역 규칙을 따른다. 서버
  깔때기(로그인 연결 · 팀 수)와 절대값이 맞지 않으므로 추세와 단계 사이 비율로만 읽는다.
- **로그인의 끝:** 앱은 한 흐름 안에서 끝난다. `cancel`은 로그인 창을 닫았거나 서버가 `cancelled`를 돌려준 경우다. 웹은 페이지를
  떠났다 돌아오므로 누른 곳을 탭 저장소(`ft_login_place`)에 적어 두고 돌아와서 읽는다. 값이 없으면 `place=other`다. 웹에서
  로그인 창을 닫고 돌아오지 않으면 끝 이벤트가 없다(`start`만 남는다). 웹 `start`는 페이지 이동 직전이라 일부 유실될 수 있다.
  웹 Apple 로그인은 서버가 Apple이 돌려준 오류를 모두 `cancelled`로 넘기므로 `cancel`에 사용자 취소가 아닌 오류가 섞일 수
  있다(구글은 `access_denied`만 취소로 본다).
- **앱 구글 로그인의 예외(Android):** 로그인은 브라우저에서 하고 앱으로 돌아와 마친다. 브라우저에 있는 동안 앱이 종료되면
  `start`만 남고, 브라우저를 둔 채 앱으로 먼저 돌아오면 `cancel`로 남는다(그 뒤 브라우저에서 로그인을 마쳐도 앱은 받지 못한다).
  로그인 창을 열지 못한 경우는 `fail` · `provider`다(T-11-796 전에는 `start`만 남았다).
- **두 번 누름:** 웹은 로그인을 시작하는 동안 다시 누른 것을 같은 시도로 본다. 프로필을 받는 사이와, 로그인 화면으로 떠나기
  시작한 뒤 4초까지다(T-11-796 전에는 누를 때마다 `start`가 잡혔다). 앱은 처음부터 진행 중인 시도가 있으면 무시했다.
- **팀 만들기는 시즌마다 다시 잡힌다:** 서버는 시즌마다 새 팀을 만들게 한다. `team_create_view` · `team_create_done` ·
  `mode=create`는 생애 첫 팀이 아니라 그 시즌 팀이 아직 없는 상태를 센다. 지난 시즌에 팀이 있던 구단주도 시즌이 바뀌면 다시
  잡히므로 시즌 개막 주에는 수치가 크게 오른다. 신규 구단주 깔때기로 읽지 않고, 개막 주를 낀 기간끼리는 추세를 비교하지 않는다.
  신규만 가르려면 서버 응답에 지난 시즌 팀 유무가 있어야 한다(`lastManager`는 감독을 둔 지난 팀만 알려 주는 근사치라 쓰지 않았다).
- **세 이벤트의 조건은 같다(T-11-796):** `team_create_view` · `team_create_done` · `mode=create`는 모두 보고 있는 시즌이 이번
  시즌이고 그 팀이 아직 없을 때만이다. 개막 뒤 프리시즌 팀을 처음 저장하는 경우는 `done`을 보내지 않고 실패는 `mode=edit`다
  (보정 전에는 보임 없이 `done` · `create`가 잡혀 `done`/`view` 비율이 조금 높았다).
- **`team_save_fail`의 `network`(T-11-796):** 요청이 서버에 닿지 않았거나(연결 끊김 · 시간 초과) 응답을 읽지 못한 실패다. 서버가
  규칙으로 거절한 것이 아니므로 거절 사유 비율을 볼 때 뺀다. 보정 전에는 `other`에 섞였다. 읽지 못한 응답에는 JSON이 아닌
  5xx(엣지의 오류 페이지 등)도 들어 있어, 서버 장애 때는 `network`가 같이 오른다. 서버가 오류 형식(JSON)으로 답한 5xx와
  목록에 없는 서버 사유는 `other`다.
- **팀 저장 사유 목록(T-11-796):** 팀 저장이 실제로 내는 사유에 맞췄다. `SEASON_CLOSED`(시즌 사이 휴식기 · 지난 시즌 팀) ·
  `COACH_NOT_ELIGIBLE`(감독 칸) · `LEAGUE_LINEUP_LOCKED`(리그 경기 한 시간 전부터 끝날 때까지의 명단 잠금)는 보정 전에는
  `other`에 있었다. T-11-792의 목록에 있던 `SEASON_NOT_OPEN`은 조회에서만 나오는 값이라 한 번도 잡히지 않았고 목록에서 뺐다.
- **구단주 화면의 로그인 카드**는 `place`를 따로 넘기지 않고 기본값 `owner`로 남는다.
- **연결 성공 수의 정본은 서버**다(감사 로그 `GOOGLE_LINKED` 등). 이 이벤트로 새로 보는 것은 누른 곳과 시작 · 취소 · 실패다.
- **따라가기 안내:** 처음 온 기기의 안내만 잰다. 설정의 다시 보기로 연 안내는 보내지 않는다. 다시 보기라는 표시를 안내 저장값
  (`ft_tutorial`의 `replay`)에 함께 두어 새로고침 · 앱 재실행 뒤에 이어지는 다시 보기와 커리어 기록이 없는 기기의 다시 보기도
  거른다(T-11-796. 보정 전에는 앱은 다시 보기를 누른 실행만, 웹은 커리어 기록이 있는 기기에서 첫 단계부터 뜬 경우만 걸러 뒤
  단계가 조금 부풀 수 있었다). 첫 안내를 끝내기 전에 누른 다시 보기는 첫 안내가 이어지는 것으로 보고 그대로 계측한다(남은
  단계는 처음 보는 것이다. 같은 실행에서 이미 보낸 단계는 다시 보내지 않는다). 건너뛴 사람은 이후 단계가 남지 않는다. `go`
  단계는 기존 `first_action_complete`와 겹친다. 웹은
  단계가 보인 순간 동의가 없으면 그 단계를 버리고, 동의는 있는데 태그를 아직 불러오는 중이면 8개까지 들고 있다 보낸다(앱은 같은
  실행에서 동의하면 보낸다).
- **GA4 맞춤 측정기준(이벤트 범위, 등록 뒤 데이터만 나뉜다):** `place`, `provider`, `outcome`, `reason`, `mode`, `players`,
  `starters`, `step`. 이미 등록된 이름은 다시 만들지 않는다. 2026-11-20에 모두 등록했다.
- **읽을 때의 경계:** 2026-11-20 배포분은 위 T-11-796 보정 전의 조건으로 쌓였다. 보정은 2026-11-21에 나갔으므로 그날부터의
  데이터로 읽는다.

### 3.4 웹에서 앱 받기 (T-11-092 · T-11-506 · T-11-611 · T-11-790)

웹의 앱 안내가 보이고 눌리는 수를 자리별로 본다(웹 GA4만). 코드는 `apps/web/src/analytics/browser.ts`의 `trackAppConversion` ·
`trackAppStoreClick`. 매개변수는 아래 값뿐이고 커리어 · 프로필 ID는 싣지 않는다.

| 이벤트                   | 언제                                                   | 매개변수                         |
| ------------------------ | ------------------------------------------------------ | -------------------------------- |
| `app_conversion_view`    | 앱 안내가 보임(기준은 아래)                            | `place`, `target`, `destination` |
| `app_conversion_click`   | 앱 안내의 스토어 버튼을 누름                           | `place`, `target`, `destination` |
| `app_conversion_dismiss` | 앱 안내를 닫음(`home` · `home_top` · `retire`만)       | `place`, `target`, `destination` |
| `app_store_click`        | 스토어로 가는 링크를 누름(위 버튼과 그 밖의 링크 모두) | `place`, `store`                 |

| 매개변수      | 값                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `place`       | `home`(홈 카드) · `home_top`(휴대폰 홈 맨 위 띠) · `shop`(상점) · `retire`(은퇴 리포트 끝) · `shared`(공유받은 커리어 끝 카드)       |
| `place`       | `app_store_click`만: 위 값에 더해 `sheet`(홈 화면 추가 안내) · `settings`(설정의 앱으로 옮기기)                                      |
| `target`      | 안내가 가리킨 스토어. 보임 · 닫음은 그 기기의 대상(`ios` · `android`, 휴대폰이 아니면 `both`), 누름은 누른 스토어(`ios` · `android`) |
| `destination` | `target`에서 정해지는 값: `ios` → `app_store`, `android` → `closed_test_form`, `both` → `both`                                       |
| `store`       | 누른 스토어 `ios` · `android`                                                                                                        |

- **보임의 기준:** `home` · `shop` · `retire` · `shared`는 안내가 그려지고 화면에 절반 넘게 들어왔을 때 한 번이다. 화면을 열기만
  하고 그 자리까지 내리지 않은 방문은 세지 않는다. 그려지는 조건은 자리마다 다르다. `home`은 한 번 보이면 24시간 동안 다시
  그리지 않아 기기당 하루 한 번까지다. `shop`은 로그인한 구단주가 상점의 접힌 칸('앱에서 구매하는 방법')을 펼쳤을 때만
  그려진다. `retire` · `shared`는 그 화면을 열 때마다 그려진다. 보임 대비 누름 비율을 나란히 볼 수 있는 자리는 `retire` ·
  `shared`다.
- **`home_top` 보임은 노출 수로 쓰지 않는다:** 띠가 처음 그려질 때 페이지 방문당 한 번 보내는데, 분석 모듈을 아직 불러오는
  중이면 보내지 않고 버린다. 한국어 화면에서 홈으로 바로 들어온 방문은 늘 이 경우라 보임이 남지 않는다. 남는 것은 다른
  화면으로 들어왔다 홈에 온 방문과, 사전을 받은 뒤에 그리는 영어 · 일본어 · 중국어 방문 일부다. `home_top`은 누름 · 닫음
  수만 읽는다(T-11-506부터의 동작이고 고치면 수치가 크게 달라져 날짜를 적고 바꿔야 한다).
- **`shared`(T-11-790):** 공유 링크(`/career/<id>`)로 들어온 휴대폰 방문만이다. PC에는 버튼이 없어 보임도 없다. 2026-11-20부터 쌓인다.
- **`destination`의 Android 값은 옛 이름이다:** Android는 2026-10-22에 Google Play에 출시됐고 버튼도 Play로 가지만 값은
  비공개 테스터 모집 때의 `closed_test_form` 그대로다. 과거 데이터와 이어 읽으려고 바꾸지 않았다. Android 수는
  `target=android`로 읽는다. 휴대폰이 아닌 기기는 보임이 `both`인데 누름은 누른 스토어로 남으므로, 누름의 `target=android`에는
  PC에서 Play 버튼을 누른 것도 섞인다.
- **누름 뒤:** 스토어 방문 · 설치는 이 이벤트로 알 수 없다. 스토어 주소에 유입 캠페인을 붙여 스토어 쪽 집계로 본다.

## 4. 지표·보고서 정의

GA의 측정 가능한 브라우저 사용자 단위로 집계한다. 계정 수·실제 사람 수와 동일시하지 않는다.
시간대는 Asia/Seoul, 주간 관찰을 기본으로 하고 최초 2주는 계측 검증·기준선 수집에 사용한다.

| 지표           | 정의 / 관측 기간                                                                               | 해석                                              |
| -------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 방문 → 시작    | 같은 세션에서 page_view 뒤 career_start가 있는 세션 / 페이지를 본 세션                         | 세션 유입 source/medium 기준 비교                 |
| 시작 → 첫 시즌 | 시작 주의 career_start 사용자 중 24시간 내 first_season_complete가 이어진 사용자 / 시작 사용자 | 성숙한 24시간 표본만 포함                         |
| 시작 → 은퇴    | 시작 주의 사용자 중 7일 내 career_retire가 이어진 사용자 / 시작 사용자                         | observed_start만 포함, 성숙한 7일 표본            |
| 은퇴 → 재시작  | 은퇴 주의 사용자 중 7일 내 after_retirement 시작이 있는 사용자 / 은퇴 사용자                   | 중복 사용자 제거, 단순 생성 이벤트 수 나눗셈 금지 |
| 재시작 다양성  | after_retirement 생성 중 position_changed=true 건수 / 비교값이 알려진 해당 생성 건수           | 유형 변경도 같은 방식, unknown 건수 별도 표시     |
| 공유 복사 성공 | 복사 성공 이벤트 수 / 공유 클릭 이벤트 수                                                      | 시도 기준, 실제 외부 게시율 아님                  |
| D1/D7 재방문   | 시작 코호트 중 KST 다음 날/7일 뒤에 활동한 사용자 비율                                         | 24시간/168시간 경과 정의와 혼용하지 않음          |

첫 세 보고서는 (1) 채널별 시작 전환, (2) 순서가 있는 진행 퍼널,
(3) 은퇴 후 재시작과 다양성으로 구성한다. UTM 캠페인, 포지션, 유형, 버전으로 필요할 때 나눈다.
GA 탐색에서 동일 세션·순서·시간 제한을 정확히 표현할 수 있는지 실제 표본으로 검증하고,
지원하지 않는 조합을 비슷한 기본 지표로 바꿔 같은 이름을 붙이지 않는다.

MVP는 GA에 careerId를 보내지 않으므로 진행 퍼널은 **사용자 행동 흐름**이며 동일 선수의
완주율을 보증하지 않는다. 한 사람이 중간에 선수를 바꾸면 여러 커리어의 행동이 연결될 수 있다.
정확한 동일 커리어 완주 분석이 필요해지면 기존 게임 기록의 집계 또는 별도 분석 키 설계를
후속으로 검토한다. 이를 위해 D1 조회 API를 이번 범위에 추가하지 않는다.

진행 중인 사람을 즉시 이탈자로 세지 않는다. 관측 창이 끝난 코호트만 비교하고 각 비율에
분자·분모를 같이 표시한다. 동의 거부·차단·오프라인·쿠키 삭제·기기 변경으로 누락/분리가 생긴다.
표본이 적거나 게임 버전/유입 구성 변화가 큰 때는 개선의 인과관계를 단정하지 않는다.

## 5. 홍보 링크 규칙

직접 게시하는 링크는 `utm_source`(threads, instagram, geeknews 등),
`utm_medium`(social, community), `utm_campaign`(launch, retirement_share 등)을
소문자 고정 목록으로 붙인다. 예: `?utm_source=threads&utm_medium=social&utm_campaign=retirement_share`.
필요한 게시물 구분만 제한된 `utm_content`로 쓰며 계정명·DM 내용·사용자 ID는 넣지 않는다.

기본 보고서는 세션 유입 기준이다. 최초 유입 기준 보고서는 별도로 이름 붙인다.
자발적인 이용자 공유에는 UTM이 없거나 원래 홍보 UTM이 그대로 남을 수 있다.
referrer가 없으면 direct로 남을 수 있으므로 자발적 공유를 모두 찾는 도구라고 설명하지 않는다.
내부 화면 링크에 UTM을 붙여 원래 유입을 덮어쓰지 않는다.

**이용자 공유 링크(T-11-676):** 은퇴 커리어 공유 버튼이 만드는 `/career/<id>` 링크에는
`utm_source=offside_app|offside_web&utm_medium=share&utm_campaign=career_share`가 붙는다(`careerShareUrl`).
source는 받은 사람이 연 곳이 아니라 **공유한 곳(앱 · 웹)** 이다. 받는 쪽 메신저 · SNS referrer는 이 UTM에 덮인다
(메신저는 원래 대부분 direct였다). 운영자가 직접 올린 공유 글은 계속 `retirement_share`를 쓴다.
앱이 설치된 사람은 링크가 앱을 열어(유니버설 링크 · 앱 링크) 웹 GA4에 세션이 남지 않는다. 그래서 이 UTM 세션은
"웹에서 링크를 연 사람"(대부분 앱이 없는 사람)이다. T-11-676 전 링크는 UTM이 없어 `/shared_career` 랜딩으로만 센다.

## 6. 수집·개인정보·실패 처리 제안

- 첫 도입은 기본 동의 방식: 분석 동의 전에는 Google 태그 로드/전송을 하지 않는다.
  거부해도 게임은 동일하게 작동하고 설정에서 변경할 수 있게 한다. 동의 전 행동을 나중에 소급 전송하지 않는다.
- 철회 시 이후 전송 중단과 분석용 저장 데이터 정리 경로를 제공한다. 이미 서버에 수집된 기록의
  삭제와 브라우저 데이터 삭제는 다르므로 실제 지원 절차를 고지한다.
- 동의 문구·개인정보처리방침·적용 지역 요건은 배포 전에 검토한다. Consent Mode 자체가 법적 요건을
  모두 충족시켜 주는 것으로 간주하지 않는다. 광고 목적 수집·광고 개인화는 초기 범위에서 끈다.
- 선수명, 닉네임, 이메일, 복구 코드, 토큰, profileId/careerId, 세이브 원문, DM, 자유 입력을 보내지 않는다.
  User-ID 연결이나 기기 간 식별 통합도 하지 않는다.
- URL의 query/hash와 공유 경로의 개별 ID, 문서 제목·referrer에도 개인 식별 정보가 섞일 수 있다.
  페이지 URL/제목은 고정 화면 값으로 정규화하고 캠페인 값만 검증해 보존한다.
  referrer는 필요한 출처 정보만 남기며 OAuth/복구 URL 원문을 전송하지 않는다.
- 향상된 측정의 폼·사이트 검색·외부 링크 등 자동 수집은 초기에는 끄고 필요한 이벤트만 허용한다.
  자동 page_view 및 history 기반 수집도 끄고 초기/전환 모두 한 경로에서 수동 전송한다.
  home/create/game/retired/owner/hof/shared_career 정도의 화면만 측정하고 모든 탭·모달은 추적하지 않는다.
- 분석 모듈은 UI 계층의 성공한 상태 전환에서 호출한다. 순수 게임 로직·RNG에 삽입하지 않는다.
  전송 실패·광고 차단이 저장·게임 진행·클립보드 동작에 영향을 주거나 토스트를 만들면 안 된다.
- 기존 save()는 성공 값을 반환하지 않으므로 저장 시도 뒤 호출만으로 영구 저장 성공을 보증하지 않는다.
  측정 실패 때문에 기존 저장 계약을 바꾸지 않고, 구현 시 오류 경로를 확인해 허위 성공을 방지한다.
- careerId는 중복 억제용 로컬 키로만 사용한다. 완료 이벤트별 표시를 별도 분석 저장소에서 관리하고
  활성 커리어 + 최근 30일 최대 200개 커리어까지만 보관하는 안을 검토한다. 게임 세이브에 섞지 않는다.
  다중 탭 경합·표시 만료·저장소 삭제로 중복이 생길 수 있어 exactly-once를 보증하지 않는다.
- 완료 표시 후 전송 시도하는 best-effort 방식으로 시작한다. 자체 영구 전송 큐·과거 재전송은 만들지 않는다.
  오프라인 누락은 허용하며 outbox 재시도와 중복되지 않는다. GA의 임의 event_id만으로 중복 제거를 기대하지 않는다.

보존 기간은 GA 이벤트/사용자 데이터 2개월을 초기 제안으로 두고 실제 속성 설정을 확인한다.
장기 코호트나 시즌 분석 필요성이 생기면 보존 기간을 다시 결정한다.
분석 동의 비율을 측정하려고 거부 사용자에게 분석 이벤트를 보내지 않는다.

## 7. 비용·운영과 구현 단계

GA 웹 태그로 직접 전송하며 분석 때문에 Workers 중계·D1 쓰기·세션 조회·추가 폴링을 만들지 않는다.
태그는 비동기로 로드하고 초기 번들·렌더링·INP 영향을 배포 전후 비교한다.
측정 ID가 없거나 운영 호스트가 아니면 기본 비활성이다. 개발/스테이징은 별도 테스트 속성을 사용한다.
운영자의 디버그 방문은 테스트 속성/명시적 개발 설정으로 분리하며 공개 URL 파라미터로 임의 디버그를 켜지 않는다.

1. 정의 확정: 이벤트·분모·관측 기간·동의/고지·보존 정책 확인.
2. 테스트 속성: 중앙 분석 어댑터, 정규화/허용값, 중복 억제, 5개 행동 이벤트 경로와 페이지뷰 구현.
3. 검증: DebugView·네트워크·기존 저장/복구 흐름·실제 테스트 커리어로 대조.
4. 운영 적용: 운영 속성과 호스트 제한, 보고서 구성, 수집 시작일 기록. 한 번에 태그 설치 경로 하나만 사용.
5. 첫 2주 점검 후 주간 보고: 채널별 시작, 진행 흐름, 반복 플레이. 수치 자체보다 다음 개선 결정을 기록.

[구단주 칭호 기획 PR #365](https://github.com/tasddc1226/offside-football-simulator/pull/365)와는
독립 도입한다. 퀘스트 선택/달성 이벤트는 기능 출시 뒤 추가하며 미구현 기능을 지금 측정하지 않는다.

## 8. 구현 시 수용 기준

- 생성 취소·후보 재뽑기·이어하기는 career_start 0회, 실제 생성은 1회.
- 첫 시즌 보고서 재열기·새로고침과 같은 은퇴 재조회·outbox 재시도는 완료 이벤트를 추가하지 않음.
- 기존 세이브 로드/소급 업로드는 과거 생성·종료를 재생하지 않음. 이후 실제 은퇴는 기존 커리어로 구분.
- 은퇴 후 새 생성, 현역 덮어쓰기, 상태 유실의 start_context를 각각 검증.
- 복사 실패는 click만 발생하고 성공 이벤트는 없음. 성공해도 실제 SNS 게시라고 표시하지 않음.
- 최초·내부 화면 전환의 page_view가 자동 수집과 중복되지 않음.
- 동의 전/거부/철회 후 Google 네트워크 요청 없음. 차단·타임아웃에도 플레이·저장·공유 정상.
- 네트워크 payload의 URL·제목·referrer·자동 이벤트에도 이름·토큰·개별 ID·자유 입력 없음.
- 다중 탭·리로드의 중복 억제를 시험하고 best-effort 한계를 문서화.
- 로컬/스테이징·헤드리스 시뮬레이션은 운영 속성으로 전송하지 않음. 추가 Workers/D1 요청 없음.
- 동일 시드/선택 결과와 기존 세이브 복구 유지. 번들 예산 및 관련 UI 테스트 통과.
- 테스트 이벤트 개수·순서·버전·UTM이 DebugView와 실제 보고서에 반영됨을 각각 확인.

## 9. 공식 참고 자료

확인일: 2026-09-28. 서비스 설정·정책은 구현 시 다시 확인한다.

- [Cloudflare 분석 종류](https://developers.cloudflare.com/analytics/types-of-analytics/)
- [GA4 사용자 정의 이벤트](https://support.google.com/analytics/answer/12229021)
- [GA4 퍼널 탐색](https://support.google.com/analytics/answer/9327974)
- [캠페인 URL/UTM](https://support.google.com/analytics/answer/10917952)
- [SPA 측정](https://developers.google.com/analytics/devguides/collection/ga4/single-page-applications)
- [수동 페이지뷰](https://developers.google.com/analytics/devguides/collection/ga4/views)
- [PII 전송 방지](https://support.google.com/analytics/answer/6366371)
- [Consent Mode 개요](https://developers.google.com/tag-platform/security/concepts/consent-mode)

이번 PR은 문서만 추가한다. GA 계정·태그·동의 UI·DB·코드·운영 배포는 변경하지 않는다.
