// T-11-865d 오늘의 커리어 아침 결과 푸시(push/dailyResult.ts). 알림함에는 한국어로 남고 push/text.ts가 숫자 자리를 되읽어 옮긴다.
export const dailyPushText = {
  title: "어제 '오늘의 커리어' 결과가 나왔어요",
  body: '{total}명 중 {rank}위였어요. 오늘 새 선수가 나왔어요.',
} as const;
