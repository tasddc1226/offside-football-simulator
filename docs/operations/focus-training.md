# 집중 훈련(카드 강화 새 방식) 켜기 · 끄기

T-11-1001. 코치를 골라 이어 치는 새 카드 강화다. 규칙표는 `packages/contracts/src/focus-training.ts`, 서버 판정은
`apps/api/src/routes/focusTraining.ts` · `db/repos/focusTraining.ts`에 있다. 꺼진 채로 배포하고 시즌 3 개막에 밸런스 예약으로 켠다.

## 밸런스 키

| 키                                  | 기본 | 켤 때      | 뜻                                                                             |
| ----------------------------------- | ---- | ---------- | ------------------------------------------------------------------------------ |
| `focusTraining`                     | 0    | **1**      | 새 방식을 켜고 옛 방식의 시도(한 번 · 자동)를 닫는다                           |
| `rookieEnhanceScale`                | 0.5  | **0.6**    | 새 구단주 할인 40%. 같은 버전에 함께 넣는다                                    |
| `enhanceGaugeFrom` · `Step` · `Max` |      | **그대로** | 옛 게이지를 횟수로 옮기는 기준이다. 0으로 바꾸면 쌓인 게이지가 옮겨지지 않는다 |
| `enhanceOpen`                       | 1    | 1          | 0이면 새 방식도 시도를 닫는다(멈추기는 된다)                                   |

확률 · 코치비 · 확정 횟수는 코드의 표에 고정돼 있고 `enhanceRateScale`을 받지 않는다. `enhanceCostScale`은 받는다.

## 켜기

1. 서버가 먼저 배포돼 있어야 한다. 옛 서버는 `focusTraining`이 든 밸런스 버전을 거절한다.
2. 새 화면이 든 웹 배포와 앱 OTA가 나갔는지 확인한다. 옛 화면은 "지금은 카드 강화를 쉬고 있어요."만 보인다.
3. 지금 활성 버전을 복사해 위 두 키만 바꾼 버전을 만들고, 시즌 3 개막 예약에 넣는다. 다른 개막 키와 한 버전이어야 한다
   (예약은 하나만 남는다). 켜는 일은 5분 cron이라 00:00~00:05 KST 사이에 바뀐다.
4. 공개 가이드 · FAQ · 확률과 공정성 페이지는 빌드할 때 만들어져 키를 따라 바뀌지 않는다.
   `packages/app-core/src/i18n/publicFocus.mjs`의 `FOCUS_GUIDE`를 `true`로 바꾼 PR을 켠 직후 배포한다(네 언어가 한 번에 바뀐다).
   게임 안 "확률과 공정성" 화면은 밸런스를 읽으므로 저절로 바뀐다(기기의 밸런스 저장 때문에 최대 1시간 늦다).

옛 게이지는 따로 옮기는 작업이 없다. 카드를 읽을 때 횟수로 셈하고, 첫 시도 때 횟수를 적으면서 게이지를 0으로 비운다.

## 끄기

- `focusTraining` 0(과 `rookieEnhanceScale` 원래 값)인 버전을 활성화한다. 시즌 중이면 활성화에 시즌 중 확인이 필요하다.
- 단계는 칠 때마다 카드에 적혀 있어 잃는 단계가 없다. 쌓인 횟수는 옛 게이지로 셈해 읽고 다음 시도 때 옮겨 적는다.
  진행 중이던 훈련 행은 남지만 판매 · 방출 · 컵 등록을 막지 않는다. 집중력은 옛 방식에서 쓰이지 않는다.
- 새 방식이 이상해 시도만 급히 멈출 때는 `enhanceOpen`을 0으로 둔다. 새 방식 상태가 그대로 남는다.
- `FOCUS_GUIDE`를 이미 켰으면 `false`로 되돌려 배포한다.

## 켠 직후 확인

운영 D1에 `count(*)`나 전체 집계를 돌리지 않는다. 아래는 최근 행만 읽는다.

```sql
-- 1. 새 방식으로 판정되고 있는가. kind가 채워져 있어야 한다(200행 읽음)
SELECT kind, coach, from_level, to_level, sure, zone, cost, created_at
  FROM card_enhance_log ORDER BY rowid DESC LIMIT 200;

-- 2. 확정 성공이 빗나간 적이 있는가. 한 줄이라도 나오면 바로 enhanceOpen 0(2,000행 읽음)
SELECT * FROM (SELECT id, career_id, sure, success, kind, created_at
                 FROM card_enhance_log ORDER BY rowid DESC LIMIT 2000)
 WHERE sure = 1 AND success = 0;

-- 3. 코치별 결과 분포(2,000행 읽음)
SELECT coach, kind, count(*) AS n
  FROM (SELECT coach, kind FROM card_enhance_log ORDER BY rowid DESC LIMIT 2000)
 GROUP BY coach, kind;
```

유저 신고를 볼 때는 `card_enhance_log`를 `career_id`(인덱스 있음)로 읽는다. `run_id`가 훈련 하나, `run_try`가 그 안의 차례이고
`fails`는 시도 때의 연속 못 오름 횟수, `rate_bp`는 대성공을 포함한 성공 확률, `great_bp`는 그중 대성공이다.

Workers 로그에서는 `/v1/cards/:careerId/focus/*`의 409와 5xx를 본다. `FOCUS_STALE`은 두 기기나 낡은 화면에서 정상으로 난다.
`ENHANCE_CLOSED`는 켠 뒤에도 옛 화면을 연 사람이 누른 것이라 OTA가 퍼지면 준다.

## 서버 부담

강화 기록이 1,000건 있는 구단주로 로컬 D1에서 잰 요청 하나의 줄 수다(세션 조회 포함).

| 요청                           |    읽기 |  쓰기 |
| ------------------------------ | ------: | ----: |
| 옛 방식 유지                   |   1,140 |    13 |
| 옛 방식 성공                   |   2,181 |    25 |
| 새 방식 시작 · 이어 치기       | 137~140 | 14~17 |
| 새 방식에서 훈련이 끝나는 시도 |   1,150 |    16 |
| 멈추기                         |   1,020 |     1 |
| 강화 화면 조회(옛 · 새)        |       7 |     0 |

읽기 1,000줄은 칭호를 볼 때 그 구단주의 강화 기록을 모두 세는 몫이다. 새 방식은 훈련이 끝날 때만 본다. 쓰기는 시도마다 옛 방식과
비슷하고 색인 갱신이 대부분이다.
