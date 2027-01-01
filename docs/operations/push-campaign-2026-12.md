# 제3기 리그 개막 알림 (2026-12-02 ~ 12-07)

시즌 3 오픈 기획 1번(알림) 실행 문서. 모든 시각은 한국 시각(KST)이다. 발송은 운영자가 날짜에 맞춰 직접 한다.

## 일정과 근거

- 시즌 2 리그는 12-02 28라운드(13:00 경기, 21:00 결산)로 끝난다(T-11-828).
- 제3기 일정(`planLeagueCycle`, `packages/contracts/src/league.ts`): 접수 12-04 00:00 ~ 12-05 00:00, 배치 12-05 09:00, 경기는 12-05 13:00부터 하루 한 라운드씩 28라운드. 시즌 2 팀으로 뛰고, 배치 때 선발에 실제 은퇴 선수 8명이 있어야 한다. 늦은 참가 배치는 첫 배치 14일 뒤인 12-19 09:00에 한 번 있다(`leagueLateSlots`).
- 서비스 시즌 2는 게이지 시간 하한으로 12월 말에 끝난다(12-24쯤 잠기고 48시간 뒤 마감). 마감 공지는 이 문서의 범위가 아니다.

## 이미 자동으로 나가는 알림 (따로 보내지 않는다)

| 시각             | 알림                               | 받는 사람                                   | 코드                                          |
| ---------------- | ---------------------------------- | ------------------------------------------- | --------------------------------------------- |
| 12-02 21:00 이후 | 시즌 2 리그 결산(다음 접수일 포함) | 시즌 2 리그 참가자                          | `notifyLeague`, `apps/api/src/team/league.ts` |
| 12-04 09:00 이후 | 배치 하루 전 안내                  | 제3기에 신청했는데 선발이 8명보다 적은 사람 | `remindLeague`                                |
| 12-05 09:00 이후 | 배치 결과                          | 제3기 신청자                                | `notifyLeague`                                |
| 매일 12시대      | 리텐션(3 · 7 · 14 · 30일)          | 쉬는 사람, 비교군 10% 제외                  | `apps/api/src/push/retention.ts`              |
| 매일 19시대      | 출석 독려                          | 오늘 출석 안 한 로그인 구단주               | `apps/api/src/push/attendanceReminder.ts`     |

같은 사람에게는 독려(`kind = 'return'`)를 하루 한 번만 보낸다. 개인 푸시는 한 시간에 한 번, 하루 두 번까지만 나간다(`apps/api/src/push/personal.ts`).

## 1. 12-03(목) 12:00 홈 공지 (`notice` 푸시 자동)

공지 게시판에 글을 올리면 공지 알림을 켠 모든 기기에 "오프사이드 공지 · <글 제목>" 푸시가 자동으로 간다(큐 분할, T-11-831). 12-05 배치까지 고정한다.

- 방법: 운영자 구글 계정으로 offside-lab.com에 로그인한 브라우저 콘솔에서 아래처럼 호출하거나, 웹 공지 게시판 글쓰기 화면에서 같은 내용을 넣는다.
  ```js
  await fetch('https://api.offside-lab.com/v1/boards/notice/posts', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      body,
      pinned: true,
      i18n: { en: { title, body }, ja: { title, body }, zh: { title, body } },
    }),
  }).then((r) => r.json());
  ```
- 응답이 503이면 다시 보내지 않는다. 먼저 공지 목록에서 글이 저장됐는지 본다(저장됐는데 다시 올리면 푸시가 두 번 간다).
- 게시한 뒤 12-05 09:00이 지나면 고정을 푼다.

| 언어 | 제목                                                    | 본문         |
| ---- | ------------------------------------------------------- | ------------ |
| ko   | 제3기 리그는 12월 4일 하루 동안 신청을 받아요           | 아래 ko 본문 |
| en   | League Season 3 entry is open for one day on December 4 | 아래 en 본문 |
| ja   | 第3期リーグの申し込みは12月4日の1日だけです             | 아래 ja 본문 |
| zh   | 第3期聯賽僅在12月4日開放報名一天                        | 아래 zh 본문 |

ko 본문:

```text
시즌 2 리그가 12월 2일 28라운드로 끝났어요. 제3기 리그는 다시 신청해야 참가할 수 있어요.

· 신청: 12월 4일(금) 00:00 ~ 23:59(한국 시각), 홈의 리그 칸에서 해요.
· 배치: 12월 5일(토) 09:00. 그날 13:00부터 하루 한 라운드씩 28라운드를 치러요.
· 시즌 2 팀으로 뛰어요. 배치 때 선발에 내 은퇴 선수가 8명 있어야 해요.
· 신청을 놓쳤다면 12월 19일(토) 09:00에 늦은 참가 배치가 한 번 있어요.
· 서비스 시즌 2는 12월 말까지 이어지고, 마감 이틀 전에 따로 알려 드려요.
· 은퇴 카드 체격 변경권은 상점에서 살 수 있어요.
```

en 본문:

```text
The Season 2 league ended on December 2 after 28 rounds. To play in League Season 3, you need to enter again.

· Entry: December 4 (Fri), 00:00–23:59 KST, from the League card on Home.
· Draw: December 5 (Sat) at 09:00 KST. From 13:00 that day, one round is played each day for 28 rounds.
· You play with your Season 2 team. Start at least eight of your retired players at the draw.
· If you miss entry, there is one late-entry draw on December 19 (Sat) at 09:00 KST.
· Service Season 2 continues until late December. We'll post a notice two days before it ends.
· The retired card physique ticket is available in the Shop.
```

ja 본문:

```text
シーズン2のリーグは12月2日の第28ラウンドで終わりました。第3期リーグに参加するには、もう一度申し込みが必要です。

・申し込み：12月4日（金）0:00〜23:59（日本時間）、ホームのリーグ欄から行えます。
・組み分け：12月5日（土）9:00。その日の13:00から1日1ラウンドずつ全28ラウンドを戦います。
・シーズン2のチームで戦います。組み分けの時点で先発に自分の引退選手が8人必要です。
・申し込みを逃した場合も、12月19日（土）9:00に途中参加の組み分けが1回あります。
・サービスシーズン2は12月末まで続きます。終了の2日前にお知らせします。
・引退カード体格変更券はショップで購入できます。
```

zh 본문:

```text
賽季 2 的聯賽已於12月2日第28輪結束。想參加第3期聯賽，需要重新報名。

・報名：12月4日（五）00:00～23:59（韓國時間），在首頁的聯賽欄報名。
・分組：12月5日（六）09:00（韓國時間）。當天13:00起每天一輪，共28輪。
・以賽季 2 的球隊出賽。分組時先發陣容須有8名自己的退役球員。
・錯過報名的話，12月19日（六）09:00 還有一次中途參加分組。
・服務賽季 2 將持續到12月底，結束前兩天會另行公告。
・退役球員卡體格變更券可在商店購買。
```

## 2·3. 리그 · 복귀 푸시: `POST /v1/admin/ops-push` (T-11-851)

관리자 화면에 주제 푸시를 보내는 도구가 없어서 T-11-851로 운영 API를 더했다. 문구는 `apps/api/src/i18n/{ko,en,ja,zh}/opsPush.ts`에 있고, 알림함에는 한국어로 저장된다. 보낼 때 받는 사람의 게임 언어로 바뀐다. **T-11-851이 운영에 배포된 뒤에만 쓸 수 있다.**

- 권한: 운영자 구글 계정(서버 `ADMIN_EMAILS`) 로그인 세션. 토큰은 따로 필요 없다.
- 호출: offside-lab.com 콘솔에서 아래처럼 호출한다. `dryRun`을 빼면 기본값 `true`라서 받을 사람 수만 센다.
  ```js
  const ops = (key, dryRun = true) =>
    fetch('https://api.offside-lab.com/v1/admin/ops-push', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, dryRun }),
    })
      .then((r) => r.json())
      .then((b) => b.data ?? b); // 오류면 { error }
  await ops('league3Entry'); // { remaining: 받을 사람 수 }
  // 300명씩 쌓는다. remaining이 0이 될 때까지 반복(null은 더 남았을 수 있음). 사이에 3초 쉬어 다른 요청이 먼저 돌게 한다.
  for (;;) {
    const r = await ops('league3Entry', false);
    console.log(r);
    if (r.error || r.blocked || r.remaining === 0) break;
    await new Promise((done) => setTimeout(done, 3000));
  }
  ```
- 같은 사람에게는 두 번 쌓이지 않는다(`source_key = ops:<key>:<프로필>`). 실제 발송은 다음 5분 cron이 하고, 알림 설정과 하루 상한을 다시 확인한다. 사람마다 가장 최근 앱 기기 한 대로만 보낸다.
- 푸시는 쌓은 날 20:00(KST)까지만 나간다. 20:00이 지나서 부르면 쌓지 않는다(쌓아 두면 다음 날 다시 불러도 같은 사람에게 안 나가기 때문이다). 개인 푸시가 09~20시에만 나가므로 정한 시각에 부른다.

### 12-04(금) 09:00 `league3Entry` (주제 `league`)

- 받는 사람: 로그인 구단주 중 시즌 2 팀 선발이 8명 이상이고, 아직 제3기(league_entries season 3)를 신청하지 않았고, 최근 30일 안에 앱을 쓴 사람. 리그 알림을 끈 사람은 뺀다. 철회 · 탈락한 신청은 신청하지 않은 것으로 본다. 쌓은 뒤 보내기 전에 신청했으면 보내지 않는다. 알림함의 알림은 그날 자정(신청 마감)에 사라진다.

| 언어 | 제목                                | 본문                                                                                                         |
| ---- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| ko   | 제3기 리그 신청은 오늘까지예요      | 홈의 리그 칸에서 신청하면 내일 오전 9시에 배치돼요. 시즌 2 팀으로 뛰어요.                                    |
| en   | League Season 3 entry closes today  | Enter from the League card on Home and the draw is at 9:00 tomorrow (KST). You play with your Season 2 team. |
| ja   | 第3期リーグの申し込みは今日までです | ホームのリーグ欄から申し込むと、明日9:00に組み分けされます。シーズン2のチームで戦います。                    |
| zh   | 第3期聯賽報名今天截止               | 在首頁的聯賽欄報名，明天 09:00（韓國時間）分組。將以賽季 2 的球隊出賽。                                      |

### 12-06(일) 11:00 `league3Comeback` (주제 `comeback`)

- 받는 사람: 마지막 방문(앱 기기 갱신 · 커리어 활동 중 늦은 쪽)이 7~28일 전인 사람. 리텐션 비교군 기간(`RETENTION_HOLDOUT_UNTIL` 전)이면 비교군(프로필 끝 두 글자 < 0x1a)은 빼고(운영 값 11-10이 지났으니 12-06에는 빼지 않는다), 오늘 다른 독려를 이미 받은 사람과 복귀 알림을 끈 사람도 뺀다. 쌓은 뒤 보내기 전에 앱을 다시 열었거나 커리어를 진행했으면 보내지 않는다. 알림은 하루 뒤 만료된다.
- 리텐션 푸시가 쌓이는 12시대보다 먼저 보낸다. 그러면 같은 날 리텐션이 이 사람들을 건너뛰어 두 번 가지 않는다.
- 보상 · 긴급성 · 손실을 암시하지 않는다(리텐션 푸시 문구 규칙). 스타터팩은 넣지 않는다.

| 언어 | 제목                                | 본문                                                                                            |
| ---- | ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| ko   | 제3기 오프사이드 리그가 시작됐어요  | 12월 19일에 늦은 참가 배치가 한 번 있어요. 홈의 리그 칸에서 일정을 볼 수 있어요.                |
| en   | OFFSIDE League Season 3 has started | Late entry opens once, with a draw on December 19. See the schedule on the League card on Home. |
| ja   | 第3期オフサイドリーグが始まりました | 12月19日に途中参加の組み分けが1回あります。ホームのリーグ欄で日程を確認できます。               |
| zh   | 第3期 OFFSIDE 聯賽開始了            | 12月19日有一次中途參加分組。可在首頁的聯賽欄查看賽程。                                          |

### 12-08(화) 14시대 `guildOpen` (T-11-890, 알림 설정 `notice`)

길드는 12-08 10:50(v2026.12.08.1, 밸런스 v14 `guildOpen` 1 · `guildLaunchJoinBy` 2026121004)에 열렸다. 같은 날 길드 오픈 공지가 먼저 올라가 게시판 푸시(그날 첫 글만)를 이미 썼기 때문에 이 API로 따로 보낸다.

- 받는 사람: 구글 · 애플 로그인 구단주 중 최근 14일 안에 앱 기기가 갱신됐고 아직 어느 길드에도 들지 않은 사람(`guild_members` 없음). 탈퇴 뒤 24시간 쿨다운(`guild_bans.guild_id = '*'`)인 사람과 공지 알림을 끈 사람은 뺀다. 알림 행은 길드 주간 미션 알림처럼 `kind = 'team'`(주제 없음)이라 팀 알림을 끈 사람도 빠진다.
- 알림 설정을 공지(`notice`)로 고른 이유: 새 기능을 알리는 운영 안내라 게시판 공지와 성격이 같다. 독려(`return`)가 아니라 리텐션 · 출석 독려의 하루 한 번 규칙과 겹치지 않고, 개인 푸시 하루 두 번 상한은 그대로 받는다.
- 쌓은 뒤 보내기 전에 길드에 들었거나 공지 알림을 껐으면 보내지 않는다(`personal.ts`). 알림함의 알림은 그날 자정에 사라지고 푸시는 20:00까지만 나간다.
- 누르면 알림함을 거쳐 내 구단 화면(길드 입구가 있는 곳, `screen: 'owner'`)을 연다. 길드 목록으로 바로 가는 알림 이동 대상은 아직 없다(옛 앱이 모르는 화면 값을 받으면 알림 목록을 못 읽어서 더하지 않았다).
- 문구의 화면 이름은 각 언어 아래 메뉴 이름(내 구단 · My club · マイクラブ · 我的球隊)에 맞췄다.

| 언어 | 제목                     | 본문                                                                                                                   |
| ---- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| ko   | 길드가 열렸어요          | 내 구단에서 길드를 찾거나 만들어 보세요. 12월 10일 04:00까지 들어가면 첫 주 기록에 들어가요.                           |
| en   | Guilds are now open      | Find or create a guild from My club. Join by 04:00 on December 10 (KST) to count toward the first week.                |
| ja   | ギルドがオープンしました | マイクラブからギルドを探したり作ったりしてみましょう。12月10日4:00（韓国時間）までに入ると、最初の週の記録に入ります。 |
| zh   | 公會已開放               | 在我的球隊尋找或建立公會。12月10日 04:00（韓國時間）前加入，即可計入第一週紀錄。                                       |

### 시즌 3 개막일 `season3Comeback` (T-11-986, 주제 `comeback`)

시즌 3이 열린 날(예상 2027-01-01 00:00 KST, 시즌 2 게이지가 90%에 닿으면 확정), 쉬고 있는 사람에게 개막을 알린다.

- 받는 사람: 앱 기기가 있고 마지막 방문(앱 기기 갱신 · 커리어 활동 중 늦은 쪽)이 7~30일 전인 사람. 복귀 알림을 끈 사람과 오늘 다른 독려를 이미 받은 사람은 뺀다. 쌓은 뒤 보내기 전에 돌아왔으면 보내지 않는다.
- 대상 인원(2026-12-23 14:21 KST 운영, 읽기 1회): 2,538명. iOS 2,497 · Android 41, ko 2,161 · ja 136 · en 99 · zh 40 · 언어 기록 없음 102(한국어로 간다). 비교군 275명을 빼면 2,263명이 받는다. 개막일 인원은 dryRun으로 다시 센다.
- 쌓지 않는 때(응답 `blocked`): `season` 서버 시즌 일정에서 시즌 3이 열려 있지 않거나 개막 7일이 지남, `rules` 활성 밸런스의 `bigMoments`가 1이 아님(문구의 큰 무대 약속이 사실이 아니게 된다, #1454), `late` 19:00이 지남(20:00까지 다 나갈 시간이 없다).
- 누르면 홈을 연다. 옛 앱도 아는 화면 값이다. 알림함에는 10일 남는다(만료된 알림은 매일 정리가 발송 기록째 지운다).
- **비교군:** 프로필 ID로 고른 약 10%는 알림 없이 원장(`retention_pushes`, campaign `season_open`, stage 3)에만 남는다. 리텐션 비교군과 다른 자리를 써서 같은 사람들이 또 빠지지 않는다. 비교군은 그날 공지 푸시와 저녁 출석 독려도 받지 않는다(알림함의 공지 글은 남는다).

순서(**복귀 푸시를 다 쌓은 다음에 개막 공지를 올린다**):

0. 먼저 #1454가 배포되고 개막에 켤 밸런스 예약에 `bigMoments` 1이 들어 있어야 한다. #1454 배포 전 서버는 이 키가 든 밸런스 버전을 거절하므로 예약은 배포 뒤에 만들고, 예약된 버전의 값에 `bigMoments` 1이 있는지 확인한다.
1. 개막 전날 `await ops('season3Comeback')`로 `blocked: 'season'`과 인원을 본다.
2. 개막 뒤 밸런스 예약이 켜진 것을 확인하고(5분 cron) `await ops('season3Comeback')`를 부른다. `blocked`가 없어야 한다. 개막 직후 밤에 쌓아도 푸시는 09:00부터 나간다.
3. `await ops('season3Comeback', false)`를 `remaining`이 0이 될 때까지 부른다(한 번에 300명, 9번쯤). 503 · 시간 초과면 1분쯤 뒤 그대로 다시 부른다. 한 묶음은 모두 저장되거나 모두 되돌아가고, 저장된 사람은 다시 고르지 않는다. 계속 실패하면 공지를 미루고 원인을 본다.
4. 개막 공지를 올린다. 공지 푸시는 3에서 고른 사람(비교군 포함)을 건너뛴다. 공지 글이 503이면 다시 올리지 말고 저장됐는지부터 본다(1절).

공지를 먼저 올리면 공지 알림을 켠 대상은 모두 이 푸시에서 빠져 받을 사람이 거의 남지 않는다. 자정을 넘긴 공지(개막 전날 글)는 서로 막지 않으니 개막 전날 밤에는 공지를 올리지 않는다. 릴리즈 노트 푸시는 막지 않으므로 그날 릴리즈 노트를 게시하면 두 번 갈 수 있다. 푸시는 5분마다 300건쯤 나가 45분쯤 걸린다.

문구(추천안 A가 코드에 들어 있다. 오너가 B를 고르면 네 언어 `opsPush.ts`를 바꾸고 배포한 뒤 보낸다):

| 안  | 언어 | 제목                              | 본문                                                                                                                                          |
| --- | ---- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | ko   | 시즌 3이 열렸어요                 | 새 시즌이라 팀을 새로 짜요. 발롱도르 시상식 같은 큰 무대 장면도 자격을 갖추면 커리어에서 처음 한 번은 꼭 나와요.                              |
| A   | en   | Season 3 is open                  | Build a new team for the new season. Big-stage scenes like the Ballon d’Or ceremony now always appear the first time you qualify in a career. |
| A   | ja   | シーズン3が始まりました           | 新シーズンはチームを新しく編成します。バロンドール授賞式のような大舞台のシーンも、条件を満たすとキャリアで最初の1回は必ず出ます。             |
| A   | zh   | 賽季 3 開始了                     | 新賽季要重新組隊。金球獎頒獎典禮這類大舞台場面，只要符合條件，生涯中第一次一定會出現。                                                        |
| B   | ko   | 시즌 3 개막, 팀을 새로 짜요       | 커리어에서 큰 무대에 설 자격을 갖추면 그 장면이 처음 한 번은 꼭 나와요.                                                                       |
| B   | en   | Season 3: build a new team        | Qualify for a big stage in your career and its scene always appears the first time.                                                           |
| B   | ja   | シーズン3開幕、チームを新しく編成 | キャリアで大舞台の条件を満たすと、そのシーンが最初の1回は必ず出ます。                                                                         |
| B   | zh   | 賽季 3 開幕，重新組隊             | 生涯中符合大舞台的條件時，該場面第一次一定會出現。                                                                                            |

효과 확인(개막 다음 날 같은 시각 뒤 한 번, 8일째 한 번, 피크 시간 제외). 24시간 복귀는 매시 적는 `returned_at`이라 최대 1시간 늦게 잡혀 25시간으로 자른다:

```sql
SELECT r.variant, COUNT(*) AS people,
  SUM(julianday(r.returned_at) - julianday(r.created_at) <= 25.0 / 24) AS back_24h,
  SUM(r.returned_at IS NOT NULL) AS back_7d,
  SUM(EXISTS (SELECT 1 FROM push_results p WHERE p.notification_id = r.notification_id AND p.accepted_at IS NOT NULL)) AS accepted,
  SUM(EXISTS (SELECT 1 FROM push_interactions i WHERE i.notification_id = r.notification_id AND i.clicked_at IS NOT NULL)) AS clicked
FROM retention_pushes r INDEXED BY retention_pushes_step_unique
WHERE r.campaign = 'season_open' AND r.stage = 3 GROUP BY r.variant;
```

두 쪽 모두 쌓은 시각부터 세고, 보내지 못한 사람도 보낸 쪽에 그대로 둔다. 비교군이 275명이라 24시간 복귀는 두세 명 수준이다. 12-20과 비슷한 차이(약 1%p)는 우연과 가르기 어렵고, 큰 차이만 판정할 수 있다. 운영 도구의 리텐션 푸시 표에는 이 캠페인이 나오지 않는다.

## 보낸 뒤 확인 (읽기 전용)

- 운영 도구 → 알림 성과(`GET /v1/admin/push-performance`)에서 그날 발송 · 실패 수를 본다.
- D1에서 볼 때는 가벼운 집계 한 번만 한다(피크 시간대는 피한다).
  ```sql
  SELECT substr(n.source_key, 1, instr(substr(n.source_key, 5), ':') + 3) AS campaign, d.state, COUNT(*) AS n
  FROM push_deliveries d JOIN notifications n ON n.id = d.notification_id
  WHERE n.source_key LIKE 'ops:%' GROUP BY 1, 2;
  ```
- 받을 수 있는 계정은 2026-11-10 기준 약 4,100이다. 대부분 iOS 조용한 알림(알림 센터에만 쌓임)이라 도달 수를 "동의 수"로 부르지 않는다.
