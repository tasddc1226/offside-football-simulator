# 이야기로 보는 시즌 결산 (T-11-1005)

명예관에서 마감한 시즌(시즌 2부터)을 고르면 `이야기로 보기` 버튼이 나온다. 장 · 값 · 문구는
`packages/app-core/src/seasonStory.ts`가 정하고 웹(`apps/web/src/ui/story`)과 앱
(`apps/mobile/src/screens/owner/story`)은 그대로 그린다. 값이 없는 장은 건너뛴다.

## 집계

- 모두에게 같은 값은 시즌 마감 뒤 cron이 결산을 굳힌 다음 한 번 계산해 `app_meta`의 `season-story:<시즌>`에 둔다
  (`apps/api/src/team/seasonStory.ts`, 단계는 `seasonClose.ts`의 `story`). 마이그레이션은 없다.
- 이 줄이 없으면 결산 응답에 `story`가 없고 버튼도 나오지 않는다. 집계가 이미 끝난 시즌도 다음 cron에서 채워진다.
- 내 스쿼드는 저장된 선발 11명이다. 다음 시즌에 선발을 바꾸면 결산에 보이는 스쿼드도 바뀐다.

## 유저 반응 보기

행동마다 `recap_story_<행동>_s<시즌>` 이벤트를 한 번씩 보낸다(매개변수 없음). 허용 목록은
`packages/app-core/src/storyActions.ts`에 있다. 분석에 동의한 기기만 세므로 비율로 본다.

| 보고 싶은 것              | 이벤트                                                                |
| ------------------------- | --------------------------------------------------------------------- |
| 연 사람 중 끝까지 본 비율 | `end` ÷ `open`                                                        |
| 그만 보는 장              | `page_<장>`이 앞 장보다 크게 줄어드는 곳(1초 넘게 본 장만 센다)       |
| 퀴즈 참여와 정답률        | `quiz_right` · `quiz_wrong` · `quiz_skip`                             |
| 공유로 이어진 카드        | `from_<카드>`(장에서 연 공유) · `shared_<카드>` · 웹만 `saved_<카드>` |
| 반응                      | `react_fun` · `react_soso` · `react_bad` ÷ `open`                     |
| 새 선수로 이어진 수       | `create`                                                              |

앱의 `shared_<카드>`는 기기 공유 창에서 돌아온 횟수라 취소한 것도 들어간다. 웹과 합치지 않고 따로 본다.

## 소리와 글꼴

- 배경 곡 `bgm-story.m4a`(앱은 `assets/story/story.m4a`, 같은 곡)는 운영자가 음악 생성 도구로 직접 만들었다.
- 전광판 글꼴은 Do Hyeon(OFL)에서 문구에 쓰는 글자만 남긴 것이다. 한국어 · 영어 전광판 문구에 새 글자를 쓰면 웹 woff2와
  앱 ttf를 함께 다시 만든다.
- 앱의 경기장 그림(`assets/story/*.webp`)은 웹의 `led.ts`로 그린 것이다. 웹 그림을 바꾸면 앱 자산도 다시 뽑는다.
