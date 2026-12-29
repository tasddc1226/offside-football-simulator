# OFFSIDE Slack operations

운영 전용 작업이며 게임 릴리즈 노트에 포함하지 않는다. 기존 구매 알림(Cloudflare Queue)은 그대로 사용한다. 채널은 모두 비공개다.

| 채널              | 내용                                                            | 실행 환경                   |
| ----------------- | --------------------------------------------------------------- | --------------------------- |
| offside-purchases | 검증된 구매·갱신·환불, 전날 결제 이벤트 요약                    | 기존 Queue / GitHub Actions |
| offside-alerts    | Cloudflare 예산·Workers 문제, 시간별 웹·API·백업·D1 점검과 복구 | Cloudflare / GitHub Actions |
| offside-daily     | 오전 9시 KST 아침 리포트                                        | GitHub Actions              |
| offside-feedback  | 앱·웹 댓글 검토 후보, GitHub 처리 상태, 게임 안 의견 건수       | GitHub Actions              |
| offside-releases  | 웹·API/OTA 배포 결과, 공식 심사·출시 메일                       | GitHub Actions / 로컬 Orca  |

## 지표와 주기

일일 요약은 한국 시간 전날 00:00–24:00이다. 결제는 Sandbox와 연결 테스트를 제외한 **서버 수신 이벤트**이며 실제 결제일 매출·스토어 정산액이 아니다. 2026-10-12 수집 시작 전의 구매는 소급 집계하지 않으므로 0건이 실제 구매 없음의 증거는 아니다. 신규 프로필에는 비회원도 포함된다. 최근 24시간 API 활동 프로필은 실행 직전 24시간의 `last_seen_at`으로, GA4 DAU가 아니다. 선수·시즌 기록은 서버 저장 기준이며 동기화 지연과 삭제의 영향을 받는다.

시간별 점검은 기존 `cron:infra-health:last`를 재사용하고 공개 웹/API를 각각 한 번 확인한다. 동일 장애는 6시간 간격으로 재안내하고 복구 시 한 번 발송한다. GitHub 예약 실행은 지연될 수 있고 실시간 가용성 SLA가 아니다. Cloudflare 기본 예산 정책의 기존 이메일과 USD 10 기준은 유지했다. Workers 실시간 문제 알림은 Cloudflare가 탐지한 이슈 범위다.

## 피드백 처리

디시 갤러리 자동 수집은 2026-12-29에 껐다(T-11-1003). 운영 상태의 `slack:ops:feedback-community` 커서는 남아 있지만 읽지 않는다.

앱·웹 댓글은 시간당 최대 100개를 커서로 읽는다. 본문은 키워드 판정에만 쓰며 닉네임·본문을 Slack에 복사하지 않는다. 후보는 확인된 버그가 아니다. 실패하면 실행 기록과 `offside-alerts`에 `step=…`(단계) · `error=…`(오류 종류) · HTTP 상태만 남는다. 원문 링크에서 재현·기존 PR 중복·시즌 밸런스 영향을 확인하고, 링크로 GitHub 이슈를 만든다. 공개 이슈에는 개인정보를 넣지 않는다.

게임 안 '의견 보내기'(T-11-802)는 아침 리포트(`daily`) 끝에 한국 시간 전날 받은 건수(종류 · 언어별)와 아직 처리하지 않은 건수만 `offside-feedback`에 한 통 보낸다(`slack:ops:voices-daily`). 0건이면 보내지 않고, `user_voices` 표가 없으면(머지 뒤 운영 마이그레이션 전) 조용히 건너뛴다. 본문 · 프로필 id · 닉네임은 보내지 않는다. 디스코드는 보관 기한이 없어 개인정보처리방침의 보유 기간(180일)을 지킬 수 없기 때문이다. 원문은 게임 안 운영 도구 → 유저 의견에서 읽고 처리 표시를 한다.

비상 스위치: API Worker에 `VOICE_DISABLED=1`을 넣으면 의견 보내기(`POST /v1/voices`)만 세션 · DB를 읽기 전에 503으로 막히고, 운영 도구의 유저 의견 목록 · 처리 표시는 그대로 쓸 수 있다. 설정을 지우면 다시 열린다.

`feedback` 라벨을 기본으로 사용한다. `feedback:verified`는 재현 확인, `feedback:fixing`은 수정 중, `feedback:deployed`는 운영 반영 확인이다. 이슈 종료만으로 배포 완료로 간주하지 않는다. 시즌 중 밸런스 변경은 운영자에게 먼저 보고한다.

## 스토어 심사

Google Play 트랙 API의 rollout 상태는 심사 상태가 아니다. 공식 Apple/Google 심사·출시 메일만 전달하고 최종 상태는 콘솔에서 확인한다. 메일 경로는 로컬 Orca 자동화와 개인 Gmail 연결을 사용하므로 **Mac·Orca가 실행 중이고 Gmail 연결이 유효해야 한다**. 알림이 없다는 사실은 승인/진행 중/미심사를 증명하지 않는다. 실제 신규 심사 메일 수신은 별도 검증이 필요하다.

메일은 앱 식별 정보, 정확한 발신 도메인, Gmail 수신 인증 결과를 확인한다. 영수증·주문·테스트·설정 이전 메일은 제외한다. 본문·첨부파일은 Slack에 전달하거나 영구 저장하지 않는다. Gmail ID와 활성화 시각만 로컬 상태로 남긴다. 메일을 읽음 처리하거나 답장·삭제하지 않는다. 발신 인증을 확인할 수 없으면 전송하지 않는다.

## 보안과 재시도

GitHub secrets: `SLACK_PURCHASES_WEBHOOK`, `SLACK_ALERTS_WEBHOOK`, `SLACK_DAILY_WEBHOOK`, `SLACK_FEEDBACK_WEBHOOK`, `SLACK_RELEASES_WEBHOOK`, 기존 Cloudflare 계정/token. URL은 로그·문서·커밋에 넣지 않는다. 운영 스크립트는 집계 조회와 `app_meta`의 `slack:ops:` 접두사 상태만 쓴다. 게임 데이터나 권한은 변경하지 않는다.

워크플로는 `slack-operations` 동시성 그룹으로 직렬화한다. Slack 수락 후 상태를 저장하므로 실패한 전송은 재시도 가능하다. 수락 후 상태 저장 실패·네트워크 응답 유실은 중복을 만들 수 있으며 exactly-once를 보장하지 않는다. Incoming Webhook만 사용하므로 메시지 스레드 갱신은 지원하지 않고 동일 GitHub 이슈 링크로 연결한다.

수동 실행: `gh workflow run slack-operations.yml --ref main -f mode=monitor` (`daily`, `feedback`도 지원). 중지하려면 해당 GitHub workflow와 로컬 Orca 자동화를 비활성화한다. Cloudflare Notifications에서 별도 정책을 비활성화한다. 상태 키를 삭제하면 재전송/커서 재초기화될 수 있으므로 원인 확인 없이 지우지 않는다.

## Meta 광고 모니터링 (#654 후속)

`slack-meta-ads.yml`이 조회 전용 Marketing API 토큰을 사용한다. `ads_read`와 해당 광고 계정의 성과 조회 권한을 부여하고, 광고 수정 권한은 요구하지 않는다. `META_ADS_ACCESS_TOKEN`은 GitHub secret, `META_AD_ACCOUNT_ID`와 명시적인 `META_GRAPH_VERSION`은 repository variable이다. 실제 조회 검증 후 `META_ADS_ENABLED=true`로 활성화한다. 토큰을 문서·로그·URL에 넣지 않는다. 만료/권한 회수 시 갱신해야 하며 실패를 성과 0건으로 보고하지 않는다.

오전 9:05 KST에는 **광고 계정 시간대의 직전 완료 날짜**를 집계한다. 지출·노출·클릭·랜딩 페이지 조회와 조회당 비용을 `offside-daily`로 보낸다. 랜딩 페이지 조회는 가입·앱 설치·결제가 아니다. 전환 수치는 Meta의 보고 지연·기여 설정에 따라 보정될 수 있다. 캠페인은 지출 기준 상위 10개만 본문에 표시하고 전체 합계를 함께 보낸다.

매주 월요일 9:15 KST에는 **광고 계정 시간대의 지난 완료 주(월~일)**를 전주와 비교해 `offside-daily`로 보낸다(T-11-617). 광고별 지출·랜딩 조회·조회당 비용(지출 상위 8개)과, 같은 주 `acquisition_sessions`에서 `utm_source=meta`·`facebook`으로 들어온 방문·커리어 시작·스토어 클릭(`utm_content`별 상위 6개)을 함께 싣고 방문당·시작당·스토어 클릭당 비용을 계산한다. 서버 유입에는 Meta 크롤러 방문이 섞일 수 있다. 같은 주는 한 번만 보낸다.

매시 37분에는 광고의 `effective_status`와 계정 상태를 조회한다. 처음에는 정상 광고를 알리지 않고 거절·문제가 있는 광고만 알린다. 이후 관찰한 상태 변경은 `offside-alerts`로 보낸다. 광고명은 운영 목적의 알림에만 사용하고 상태에는 ID·상태 코드만 저장한다. 광고·타겟·예산을 자동 변경하지 않는다. 계정 시간대가 KST와 다르면 리포트 날짜도 게임 리포트와 다를 수 있다.

목록 조회는 최대 100개 × 10페이지다. 한도를 넘거나 페이지 응답이 불완전하면 실패 처리하고 상태를 진행하지 않는다. API의 `paging.next` URL은 따라가지 않고 같은 계정 경로에 cursor만 전달하므로 응답 URL을 통한 토큰 노출을 방지한다. 일일 보고와 상태 알림은 별도의 동시성 그룹을 사용한다. 같은 날짜 요약은 Slack 수락 후 저장한 D1 상태로 중복을 방지한다. 네트워크 응답 유실/상태 저장 실패에 따른 중복 가능성은 기존 알림과 같다.

조회 실패는 최초/6시간 간격으로 알려주고 성공으로 돌아오면 한 번 복구를 알린다. 비용 상승·지출 한도 경고는 기준 금액과 충분한 표본을 결정한 후 별도 추가한다. 현재 버전은 성과 요약과 상태 변경 알림에 한정한다. 수동 실행: `gh workflow run slack-meta-ads.yml --ref main -f mode=daily` 또는 `mode=monitor`. 중지: `META_ADS_ENABLED=false`.

## 구글 광고 보고 (T-11-1000)

`slack-meta-ads.yml`의 `daily` · `weekly`가 메타 보고 다음 단계로 `google-ads-report.mjs`를 돌려 `offside-daily`에 구글 보고를 **따로 한 통** 보낸다. 일일은 한국 시간 전날, 주간은 지난 완료 주(월~일)와 전주 비교다. 지출 · 노출 · 클릭 · 설치 · 설치당 비용을 합계와 캠페인별로 싣고, 메타+구글 지출 합계를 한 줄 넣는다. 메타 지출은 메타 보고가 발송 상태에 남긴 값(집계에서 뺀 캠페인은 빠진 값)이다. 한쪽이라도 모르면 합계를 내지 않는다.

- **값의 출처:** 에이전트 Worker의 `POST /internal/run?job=google-ads&since=…&until=…`(`AGENTS_READ_TOKEN`, 읽기만)이 Google Ads API를 읽는다. 계정은 `wrangler.jsonc`의 `GOOGLE_ADS_CUSTOMER_ID`, 자격 증명은 GA4와 같은 서비스 계정(`GA4_SA_KEY` · `GA4_SA_EMAIL`)이라 새 비밀값이 없다.
- **설치의 뜻:** 콘솔의 '설치' 열(`metrics.biddable_app_install_conversions`)이다. 안드로이드는 Google Play 설치, iOS는 Firebase 앱 첫 실행이다. 광고를 누른 날짜로 세고 며칠 늦게 더 붙는다. 그래서 어제와 지난주 설치는 콘솔에서 나중에 더 크게 보인다.
- **API를 못 읽을 때:** GA4에 연결된 Google Ads 값으로 지출 · 노출 · 클릭만 채우고 설치는 "조회 실패"로 적는다. GA4 `first_open`은 분석에 동의한 사람만 세어 설치로 쓰지 않는다. GA4도 못 읽으면 전체를 "조회 실패"로 적는다. 0원으로 적지 않는다.
- **다시 보내기:** 온전한 보고는 기간마다 한 번만 간다. 실패하거나 설치가 빠진 보고를 보낸 뒤 `gh workflow run slack-meta-ads.yml --ref main -f mode=daily`를 다시 돌리면, 더 읽혔을 때만 새로 보낸다. 구글 값을 전혀 못 읽은 실행은 메시지를 보낸 뒤 실패로 남고, 로그에 HTTP 상태가 나온다(400이면 에이전트 Worker가 배포되지 않은 것).

연결(운영자, 한 번만):

1. [Google Ads API 페이지](https://console.cloud.google.com/apis/library/googleads.googleapis.com?project=offside-agents)에서 **사용**을 누른다.
2. [Google Ads API Overview](https://console.cloud.google.com/google/ads-apis/overview?project=offside-agents)에서 **Upgrade access level**을 펼쳐 다음 등급이 **Explorer**인지 보고 **Apply for access**를 누른다. 대부분 자동으로 승인된다. Test 등급으로는 실제 계정을 읽지 못한다. 개발자 토큰은 2026-09-09에 없어져 필요 없다.
3. Google Ads → **관리** → **액세스 및 보안** → **사용자** 탭 → **+** 에서 서비스 계정 메일(GCP 콘솔의 IAM → 서비스 계정에 있는 `offside-mkt-ga4`)을 **읽기 전용**으로 추가한다.
4. 에이전트 Worker를 배포한 뒤 위 워크플로를 `mode=daily`로 돌려 설치가 숫자로 나오는지 본다.

설치가 계속 "조회 실패"면 괄호 안 코드를 본다. `SERVICE_DISABLED`는 1번, `CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION`은 2번, `USER_PERMISSION_DENIED`는 3번이 빠진 것이다.
