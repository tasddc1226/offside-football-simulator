// T-11-851 운영자가 날을 정해 한 번 보내는 푸시(docs/operations/push-campaign-2026-12.md). 알림함에는 한국어로 넣고
// push/text.ts가 받는 사람의 게임 언어로 바꾼다. 이미 보낸 문구를 고치면 쌓인 알림이 번역되지 않으니 보낸 뒤에는 고치지 않는다.
export const opsPushText = {
  league3Entry: {
    title: '제3기 리그 신청은 오늘까지예요',
    body: '홈의 리그 칸에서 신청하면 내일 오전 9시에 배치돼요. 시즌 2 팀으로 뛰어요.',
  },
  league3Comeback: {
    title: '제3기 오프사이드 리그가 시작됐어요',
    body: '12월 19일에 늦은 참가 배치가 한 번 있어요. 홈의 리그 칸에서 일정을 볼 수 있어요.',
  },
  guildOpen: {
    title: '길드가 열렸어요',
    body: '내 구단에서 길드를 찾거나 만들어 보세요. 12월 10일 04:00까지 들어가면 첫 주 기록에 들어가요.',
  },
  season3Comeback: {
    title: '시즌 3이 열렸어요',
    body: '새 시즌이라 팀을 새로 짜요. 발롱도르 시상식 같은 큰 무대 장면도 자격을 갖추면 커리어에서 처음 한 번은 꼭 나와요.',
  },
} as const;
export type OpsPushKey = keyof typeof opsPushText;
export type OpsPushMsgs = Record<OpsPushKey, { title: string; body: string }>;
