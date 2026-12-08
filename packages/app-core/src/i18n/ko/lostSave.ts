// T-11-889 로그인 직후 서버엔 최근 진행 중 커리어가 있는데 이 기기에 세이브가 없을 때 한 번 띄우는 안내(웹 · 앱 공통, lostSave.ts).
import { ns } from '../core';

const ko = {
  title: '이 기기에는 진행 중인 선수가 없어요',
  other: '다른 기기에서 키우고 있다면 그 기기에서 이어갈 수 있어요.',
  lostWeb:
    '이 기기에서 키우던 선수라면, 진행은 서버가 아니라 기기에 저장돼서 브라우저 데이터가 지워지면 되살릴 수 없어요.',
  lostApp:
    '이 기기에서 키우던 선수라면, 진행은 서버가 아니라 기기에 저장돼서 앱을 지우거나 앱 데이터를 초기화하면 되살릴 수 없어요.',
  retired: '은퇴한 선수 기록은 계정에 그대로 있어요.',
  tip: "다음부터는 설정의 '진행 중 커리어 백업'에서 진행 중인 선수를 백업 코드로 남겨 둘 수 있어요.",
  backup: '백업 방법 보기',
  ok: '확인',
};

export type LostSaveMsgs = typeof ko;
export const lostSaveText = ns('lostSave', ko);
