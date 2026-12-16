// 확률 도감의 '확률과 공정성' 문구(웹 EventDex.svelte · 앱 screens/hof/Dex.tsx · app-core fairness.ts).
import { ns } from '../core';
import { iGa } from '../../format';

const ko = {
  title: '확률과 공정성',
  intro:
    '같은 조건이면 모든 유저에게 같은 규칙과 같은 확률을 써요. 아래 숫자는 게임 코드의 값에서 바로 계산해요.',
  promiseSameTerm: '같은 규칙',
  promiseSame:
    '광고 시청, 광고 제거 구매, 계정 연결, 언어 설정은 확률에 영향을 주지 않아요. 광고나 구단 자금으로 예산이 모자란 시즌에 잠재력 강화를 더 시도할 수는 있지만, 일반 강화의 성공 확률은 같아요. 확정 강화는 선수마다 한 번, 판정 없이 한 단계를 올려요. 확률을 바꾸는 유료 아이템은 프리미엄 스카우트권 하나이고, 바뀐 확률은 아래에 모두 공개해요.',
  promiseDeviceTerm: '기기에서 판정',
  promiseDevice: '커리어 판정은 모두 이 기기에서 해요. 서버는 결과를 정하지 않고 기록만 받아요.',
  promiseShownTerm: '보이는 확률이 실제 확률',
  promiseShown:
    '선택지에 보이는 퍼센트가 실제 성공 확률이에요. 타이밍 게이지 선택지만 바늘을 멈춘 위치로 판정해요. 감속 모션을 켜면 타이밍 선택지도 표시된 확률로 판정해요.',
  promiseVersionTerm: '조정은 버전으로',
  promiseVersion:
    '운영 중 수치를 바꾸면 모든 유저에게 같은 값을 버전으로 적용해요. 진행 중인 커리어는 다음 시즌부터 바뀌어요.',
  potTitle: '잠재력 등급 확률',
  potNote:
    '새 선수의 실제 잠재력은 이 확률로 정해져요. 광고로 등급 범위를 봐도 결과는 바뀌지 않아요.',
  gradeHead: '등급',
  colSeason: '시즌 중 시작',
  colPre: '프리시즌 시작',
  atLeastOne: (p: { grade: string; season: string; pre: string }) =>
    `후보 3명 중 ${p.grade} 등급이 1명 이상 나올 확률은 시즌 중 ${p.season}, 프리시즌 ${p.pre}예요.`,
  rerollStreak: (p: { every: number; streak: number; miss: string }) =>
    `다시 뽑을 때마다 확률은 같고 앞선 결과와 상관없어요. 시즌 중 시작이면 평균 ${p.every}번에 한 번꼴로 S 후보가 나오고, ${p.streak}번 연속 S 후보가 없을 확률도 ${p.miss}예요.`,
  premium: (p: { season: string; pre: string; mult: number }) =>
    `프리미엄 스카우트권으로 뽑으면 후보 3명 중 1명은 잠재력 A 이상이 보장돼요. 모든 후보의 S 확률은 일반의 ${p.mult}배라 시즌 중 ${p.season}, 프리시즌 ${p.pre}예요. 나머지 후보의 A~D는 위 표의 비율을 그대로 따라요.`,
  premiumPity: (p: { sure: number; elite: number; floor?: number }) =>
    `천장: 프리미엄 스카우트권을 S 후보 없이 ${p.sure - 1}장 쓰면 ${p.sure}장째 보장 후보는 S로 확정돼요. 중간에 S 후보가 나오면 처음부터 다시 세요. ${p.floor ? `S 확정 후보의 잠재력은 ${p.floor} 이상이에요. ` : ''}누적 ${p.elite}장째마다 보장 후보의 잠재력은 최고치(96)로 확정돼요. 남은 장수는 후보 선택 화면에서 볼 수 있어요.`,
  rerollMileage: (p: { need: number }) =>
    `리롤권은 후보의 잠재력 확률을 바꾸지 않아요. 대신 리롤권을 ${p.need}장 쓸 때마다 프리미엄 스카우트권 1장을 받아요. 광고로 다시 뽑기는 세지 않아요.`,
  boostSureNote:
    '구단 자금으로 받는 확정 강화는 별도예요. 선수마다 한 번, 확률 판정 없이 한 단계를 올려요. 나이와 단계 상한은 일반 강화와 같아요.',
  boostTitle: '잠재력 강화 확률',
  boostLv: (p: { lv: number }) => `+${p.lv} 단계`,
  boostNote: (p: { pity: string }) =>
    `같은 단계에서 실패할 때마다 다음 시도 확률이 ${p.pity}씩 올라요. 광고나 구단 자금으로 시도해도 확률은 같아요.`,
  enhanceTitle: '카드 강화 확률',
  enhanceColLv: '단계',
  enhanceColUp: '성공',
  enhanceColKeep: '유지',
  enhanceColDown: '실패',
  enhanceColCost: '비용',
  enhanceNote:
    '실패하면 한 단계 내려가지만 카드는 파괴되지 않아요. +0에서는 내려가지 않아요. 최고 OVR 90~94 카드는 성공 확률이 0.9배, 95 이상은 0.8배이고, 줄어든 몫은 유지로 가요. 레전드 점수는 확률에 영향을 주지 않아요.',
  enhanceRookie: (p: { days: number; off: number }) =>
    `로그인한 구단주는 첫 팀을 만든 뒤 ${p.days}일 동안 +1~+4 시도 비용이 ${p.off}% 할인돼요. 확률은 그대로예요.`,
  enhanceGauge: (p: { lv: number; n: number }) =>
    `+${p.lv} 이상 단계에서 성공하지 못하면(유지 · 실패) 카드의 강화 게이지가 쌓여요. ${p.n}번 쌓여 게이지가 차면 다음 시도는 확정 성공이에요. 성공하면 게이지는 0이 되고, 표의 확률은 그대로예요.`,
  enhanceNoGauge: '실패가 쌓여도 확률은 그대로이고 천장은 없어요.',
  enhanceClosed: '지금은 카드 강화를 쉬고 있어요. 다시 열리면 지금 표의 값이 적용돼요.',
  hiddenTitle: '숨겨 둔 것과 이유',
  hiddenPotTerm: '실제 잠재력',
  hiddenPot: '은퇴할 때 공개해요. 스카우트 평가는 실제 값과 조금 다를 수 있어요.',
  hiddenBloomTerm: '늦게 피는 선수',
  hiddenBloom:
    '실제 잠재력은 25세까지 시즌마다 무작위로 조금씩 오르내리고, 21세와 24세 재평가 때 그 일부만 반영돼요. 재평가에서 내려갈 때는 그 폭의 70%만, 한 번에 3까지만 반영하고 나머지는 없던 일이 돼요. 선택과는 상관없고 모든 선수에게 같은 규칙이에요.',
  hiddenStoryTerm: '스토리·특별 이벤트',
  hiddenStory: '스포일러를 막으려고 한 번 겪어야 도감에 열려요. 확률 규칙은 다른 이벤트와 같아요.',
  historyTitle: '밸런스 변경 이력',
  historyLoading: '이력을 불러오는 중…',
  historyError: '이력을 불러오지 못했어요.',
  historyEmpty: '아직 바뀐 적이 없어요. 모든 커리어가 기본 밸런스로 진행돼요.',
  historyVersion: (p: { v: number; day: string }) => `버전 ${p.v} · ${p.day}`,
  historyActive: '지금 적용 중',
  historySame: '바뀐 항목이 없어요.',
  historyNote:
    '항목 이름 옆은 바로 앞 버전 값에서 바뀐 값이에요. 코드 업데이트 패치는 산식·규칙을 고친 배포예요. 날짜는 한국 시간 기준이에요.',
  historyPatch: '코드 업데이트',
  historyPatchDay: (p: { day: string }) => `${p.day} 적용`,
  historyOpenNote: '업데이트 소식에서 보기',
  version: (p: { v: number }) =>
    p.v
      ? `지금 새 커리어에는 밸런스 버전 ${p.v}${iGa(String(p.v))} 적용돼요.`
      : '지금 새 커리어에는 기본 밸런스(버전 0)가 적용돼요.',
  // T-11-593 잠재력 강화 대성공.
  boostGreatPct: (p: { pct: number; great: number }) => `${p.pct}% (대성공 ${p.great}%)`,
  boostGreatNote: (p: { pct: number }) =>
    `성공 중 ${p.pct}%는 대성공으로 두 단계를 한 번에 올라요. 마지막 단계에 도전할 땐 대성공이 없어요.`,
};

export type FairnessMsgs = typeof ko;
export const fairnessText = ns('fairness', ko);
