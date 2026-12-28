// T-11-1001 집중 훈련(카드 강화의 새 방식). 웹 · 앱 강화 창과 판매 · 방출 안내, app-core focusTraining.ts가 함께 쓴다.
import { ns } from '../core';

const ko = {
  title: '집중 훈련',
  lead: '이어서 칠수록 단계가 오르고, 멈추면 확정돼요.',
  sceneAria: '집중 훈련장',
  boardAria: '훈련 정보판',
  // 코치
  coachLabel: '코치',
  coachSteady: '안정형',
  coachComeback: '역전형',
  coachBurst: '한 방형',
  coachSteadyNote: '오른 뒤에는 하락해도 시작 단계를 지켜요. 대성공은 드물어요.',
  coachComebackNote: (p: { muls: string }) =>
    `유지될 때마다 다음 성공 확률이 올라요(${p.muls}). 단계가 오르면 처음 확률로 돌아가요.`,
  coachBurstNote: '한 번에 두 단계 오르는 대성공이 잦아요. 대신 보통 성공이 적어요.',
  mul: (p: { x: string }) => `${p.x}배`,
  coachChange: '코치 바꾸기',
  // 네 결과
  great: '대성공',
  up: '성공',
  keep: '유지',
  down: '하락',
  greatStep: (p: { n: number }) => `대성공 +${p.n}`,
  resultUp: (p: { n: number }) => `성공 +${p.n}`,
  resultSureUp: (p: { n: number }) => `확정 성공 +${p.n}`,
  resultSureGreat: (p: { n: number }) => `확정 대성공 +${p.n}`,
  resultDown: (p: { from: number; to: number }) => `하락 +${p.from} → +${p.to}`,
  resultDownSafe: '하락, 단계는 지켰어요',
  // 정보판
  value: '강화 가치',
  focus: '집중력',
  focusCount: (p: { n: number; max: number }) => `${p.n} / ${p.max}`,
  zoneReady: (p: { n: number }) => `준비됨 · ${p.n}번`,
  zone: '집중 상태',
  sureLeft: (p: { n: number }) => `확정 성공까지 ${p.n}번`,
  sureNow: '이번은 확정 성공',
  sureWhy: (p: { n: number }) => `연속으로 ${p.n}번 못 올라서 이번에는 반드시 올라요.`,
  oddsChanged: '바뀐 확률',
  whyZone: '집중 상태',
  whyStack: (p: { n: number }) => `유지 ${p.n}번`,
  whyGain: (p: { n: number }) => `이번 훈련에 +${p.n}`,
  whyUp: (p: { from: string; to: string }) => `성공 ${p.from} → ${p.to}`,
  whyDown: (p: { from: string; to: string }) => `하락 ${p.from} → ${p.to}`,
  noDown: '이번에는 하락이 없어요',
  firstNoDown: '첫 시도는 하락이 없어요',
  downEnds: (p: { lv: number }) => `하락하면 +${p.lv}에서 끝나요`,
  firstDown: (p: { lv: number }) => `첫 시도에 하락하면 +${p.lv} 단계가 돼요`,
  firstDownSame: (p: { lv: number }) => `첫 시도에 하락해도 +${p.lv} 그대로예요`,
  stopFixes: (p: { lv: number }) => `멈추면 +${p.lv} 확정이에요`,
  stopSame: (p: { lv: number }) => `멈추면 +${p.lv} 그대로예요`,
  triesOf: (p: { n: number; max: number }) => `${p.max}번 중 ${p.n}번`,
  // 버튼
  start: '훈련 시작',
  again: '한 번 더',
  stop: '멈추기',
  tapCard: '카드를 눌러 치기',
  cardAria: (p: { name: string; ovr: number; lv: number }) =>
    `${p.name}, OVR ${p.ovr}, 강화 +${p.lv}. 눌러서 치기`,
  costWithFee: (p: { cost: string; fee: string }) => `${p.cost} (코치비 ${p.fee} 포함)`,
  fee: '코치비',
  fixed: '확정',
  same: '그대로',
  // 끝난 뒤
  endDown: '하락해서 끝났어요',
  endStop: '확정했어요',
  endTries: (p: { max: number }) => `${p.max}번을 다 쳤어요`,
  endMax: '가장 높은 단계예요',
  fixedAt: (p: { lv: number }) => `+${p.lv} 확정`,
  stopped: '멈췄어요',
  resumed: '하던 훈련을 이어서 해요',
  expires: '24시간 동안 치지 않으면 지금 단계로 확정돼요.',
  // 자동 · 기록 · 규칙
  menu: '자동 · 기록 · 규칙',
  tabAuto: '자동',
  tabRecord: '기록',
  tabRules: '규칙',
  autoNote: '고른 코치로 훈련 한 번을 이어서 쳐요. 자금이 모자라도 멈춰요.',
  autoStopAt: '멈추는 때',
  autoUntil: (p: { n: number }) => `${['한', '두', '세'][p.n - 1] ?? String(p.n)} 단계 오르면`,
  autoUntilEnd: '훈련이 끝날 때까지',
  autoFast: '빠르게 치기',
  autoStart: '자동으로 치기',
  autoResume: '자동으로 이어 치기',
  autoStop: '자동 멈추기',
  autoStopping: '자동 멈추는 중',
  soundOn: '소리 켜짐',
  soundOff: '소리 꺼짐',
  keys: 'Space 치기 · S 멈추기 · 꾹 누르면 이어 치기',
  tallyGreat: '대성공',
  tallySure: '확정 성공',
  tallySureLine: (p: { n: string; m: string }) => `확정 성공 ${p.n}번 가운데 ${p.m}번 올랐어요.`,
  tallyGreatLine: (p: { n: string; k: string }) =>
    `대성공은 ${p.n}번 나왔어요(표시 확률대로면 약 ${p.k}번).`,
  // 규칙 글
  ruleFee: (p: { max: number }) =>
    `첫 시도에는 코치비가 붙고, 이어서 치면 시도 비용만 내요. 한 훈련에 ${p.max}번까지 쳐요.`,
  ruleDown:
    '하락하면 훈련이 끝나고 시작 단계보다 한 단계 내려가요. 안정형은 오른 뒤라면 시작 단계를 지켜요. 카드는 사라지지 않아요.',
  ruleRise: (p: { n: number }) =>
    `하락 확률은 이번 훈련에서 한 단계 오를 때마다 ${p.n}%p 커져요. 멈추고 새로 시작하면 표의 값으로 돌아가요.`,
  ruleFocus: (p: { keep: number; down: number; max: number; tries: number; x: number }) =>
    `유지되면 집중력이 ${p.keep}칸, 하락하면 ${p.down}칸 차요. ${p.max}칸이 차면 다음 ${p.tries}번은 성공과 대성공이 ${p.x}배가 되고 하락이 없어요.`,
  ruleSure: (p: { n: number; n8: number; n9: number }) =>
    `${p.n}번 연속으로 못 오르면 다음은 확정 성공이에요(+8은 ${p.n8}번, +9는 ${p.n9}번). 유지와 하락을 모두 세고, 단계가 오르면 처음부터 다시 세요. 확정 성공도 대성공이 될 수 있고, 남은 집중 상태를 쓰지 않아요.`,
  ruleCard:
    '집중력과 남은 집중 상태, 확정 성공까지 남은 횟수는 카드에 남아서 다음 훈련에도 이어져요. 카드를 팔면 모두 처음으로 돌아가요.',
  ruleSave:
    '결과는 누르는 순간 정해져요. 중간에 나가도 결과는 바뀌지 않고, 돌아오면 멈춘 곳부터 이어져요. 24시간 동안 치지 않으면 그때 단계로 확정돼요.',
  ruleRookie: (p: { days: number; off: number }) =>
    `로그인한 구단주는 첫 팀을 만든 뒤 ${p.days}일 동안 +1~+4 시도 비용과 코치비가 ${p.off}% 할인돼요. 확률은 그대로예요.`,
  ruleTier: (p: { high: number; top: number }) =>
    `최고 OVR 90~94 카드는 성공과 대성공 확률이 ${p.high}배, 95 이상은 ${p.top}배예요.`,
  downFirst: '하락(첫 시도)',
  // 옮기기 · 거래
  gaugeMoved:
    '강화 게이지는 확정 성공까지 남은 횟수로 옮겼어요. 가득 찬 게이지는 확정 성공 그대로예요.',
  sellLoses: '팔리면 집중력과 확정 성공까지 쌓은 횟수가 사라져요. 등록을 내리면 그대로예요.',
  training: '훈련 중인 선수예요. 훈련을 멈춘 뒤 다시 시도해 주세요.',
  // 오류
  changed: '강화 방식이 바뀌었어요. 새 화면을 불러왔어요.',
  stale: '훈련 상태가 바뀌었어요. 새 상태를 불러왔어요.',
  closed: '지금은 카드 강화를 쉬고 있어요. 멈추기는 할 수 있어요.',
  tryFail: '치지 못했어요. 잠시 후 다시 시도해 주세요.',
  waiting: '결과를 기다리고 있어요.',
  lost: '응답을 받지 못했어요. 다시 치면 그 시도의 결과부터 보여 줘요.',
  coachPick: '이 코치로 정하기',
  stopFail: '멈추지 못했어요. 잠시 후 다시 시도해 주세요.',
};

export type FocusTrainingMsgs = typeof ko;
export const focusTrainingText = ns('focusTraining', ko);
