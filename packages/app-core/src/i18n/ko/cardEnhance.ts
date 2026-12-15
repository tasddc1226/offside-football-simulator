// T-11-373 카드 강화(웹 team/EnhanceSheet.svelte · 앱 screens/owner/EnhanceSheet.tsx · app-core cardEnhance.ts).
import { ns } from '../core';
import { iGa, withEulReul } from '../../format';

const ko = {
  title: '카드 강화',
  open: '강화',
  openLv: (p: { lv: number }) => `강화 +${p.lv}`,
  effectNow: (p: { n: number }) => `지금 자리 실력 · 팀 OVR +${p.n}`,
  openAria: (p: { name: string }) => `${p.name} 카드 강화`,
  now: '지금',
  next: '성공하면',
  rate: '성공 확률',
  keep: '유지 확률',
  fail: '실패 확률',
  tierHigh: '최고 OVR 90 이상 카드는 성공 확률이 0.9배예요.',
  tierTop: '최고 OVR 95 이상 카드는 성공 확률이 0.8배예요.',
  newTitle: (p: { names: string }) => `새 칭호를 받았어요: ${p.names}`,
  cost: '비용',
  /** T-11-864c 새 구단주 강화 할인(첫 팀 뒤 기간 안). off는 할인 퍼센트. */
  rookie: (p: { off: number; days: number }) =>
    `새 구단주 할인: +1~+4 강화 비용 ${p.off}% 할인 · ${p.days}일 남음`,
  rookieList: (p: { cost: string }) => `정가 ${p.cost}`,
  balance: '구단 자금',
  ovr: (p: { now: number; next: number }) => `강화 OVR +${p.now} → +${p.next}`,
  effectNote:
    '강화 OVR은 구단주 팀의 자리 실력 · 팀 OVR에 더해져요. 선수 커리어 최고 OVR과 기록은 그대로예요.',
  fxLabel: '카드 효과',
  fx1: '잔디',
  fx2: '조명탑',
  fx3: '홍염',
  fx4: '오프사이드 라인',
  fx5: '풀타임',
  fx6: '연장전',
  fx7: '승부차기',
  fx8: '결승전',
  fx9: '우승컵',
  fx10: '마지막 휘슬',
  failNote: (p: { lv: number }) =>
    `실패하면 한 단계 내려가요(+${p.lv}). 유지되면 단계는 그대로예요.`,
  failSafe: '이 단계에서는 실패해도 내려가지 않아요.',
  /** T-11-939 강화 게이지(실패 누적 → 확정 성공). */
  gaugeLabel: '강화 게이지',
  gaugeLeft: (p: { n: number }) => `${p.n}번 더 실패하면 다음은 확정 성공이에요.`,
  gaugeSure: '게이지가 찼어요. 이번 시도는 확정 성공이에요.',
  gaugeFrom: (p: { lv: number }) => `+${p.lv}부터 실패하면 게이지가 쌓여요.`,
  gaugeNote: '게이지는 카드마다 따로 쌓이고, 성공하면 비워져요.',
  fxSure: '확정 성공!',
  go: '강화하기',
  going: '강화하는 중…',
  close: '닫기',
  fxSuccess: '강화 성공!',
  fxKeep: '유지',
  fxDown: '하락',
  success: (p: { lv: number }) => `+${p.lv} 강화에 성공했어요.`,
  failKeep: (p: { lv: number }) => `강화되지 않았어요. +${p.lv} 그대로예요.`,
  failDown: (p: { from: number; to: number }) =>
    `강화에 실패해 한 단계 내려갔어요(+${p.from} → +${p.to}).`,
  max: '가장 높은 단계예요.',
  short: '구단 자금이 모자라요.',
  closed: '지금은 카드 강화를 쉬고 있어요.',
  listed: '판매 등록 중인 선수는 강화할 수 없어요.',
  stale: '강화 상태가 바뀌었어요. 새 상태를 불러왔어요.',
  loadFail: '강화 정보를 불러오지 못했어요.',
  retry: '다시 시도',
  tryFail: '강화하지 못했어요. 잠시 후 다시 시도해 주세요.',
  sellNote: (p: { lv: number; value: string }) =>
    `+${p.lv} 강화 가치 ${p.value}${iGa(p.value)} 판매 가격에 더해져요. 최고가 배수는 강화 가치에 붙지 않아요.`,
  lossNote: (p: { n: number }) =>
    `강화한 선수 ${p.n}명이 들어 있어요. 강화 단계는 사라지고, 강화에 쓴 자금은 돌려받지 못해요.`,
  autoTitle: '자동 강화',
  autoTarget: '목표 단계',
  autoBudget: '쓸 금액',
  autoBudgetMult: (p: { value: string; mult: string }) => `${p.value} (기대 비용 ×${p.mult})`,
  autoBudgetAll: (p: { value: string }) => `${p.value} (가진 자금 전부)`,
  autoExpected: (p: { value: string }) =>
    `목표까지 평균 ${p.value} 정도 들어요. 운에 따라 더 들거나 덜 들어요.`,
  autoNote: '목표 단계에 닿거나, 자금이 다음 시도 비용보다 적거나, 쓸 금액을 다 쓰면 멈춰요.',
  autoStart: '자동 강화 시작',
  autoRunning: (p: { n: number; spent: string }) => `${p.n}번 시도 · ${p.spent} 썼어요`,
  autoStop: '멈추기',
  autoStopping: '이번 묶음이 끝나면 멈춰요…',
  autoDone: (p: { n: number; up: number; keep: number; down: number; spent: string }) =>
    `${p.n}번 시도했어요(성공 ${p.up} · 유지 ${p.keep} · 하락 ${p.down}). ${p.spent}을 썼어요.`,
  stopTarget: (p: { lv: number }) => `목표 +${p.lv}에 닿아 멈췄어요.`,
  stopFunds: '구단 자금이 다음 시도 비용보다 적어 멈췄어요.',
  stopBudget: '정한 금액 안에서 더 시도할 수 없어 멈췄어요.',
  stopCup: '더 오르면 컵 명단 OVR이 구간 상한을 넘어서 멈췄어요.',
  stopUser: '중간에 멈췄어요.',
  autoTargetLow: '목표는 지금 단계보다 높아야 해요.',
  autoBudgetLow: '쓸 금액이 한 번 시도할 비용보다 적어요.',
  statsTitle: '카드 강화 실제 결과',
  statsShown: '표시 확률',
  statsActual: '실제 성공',
  statsTries: '시도',
  statsNote: (p: { n: string }) =>
    `최근 강화 ${p.n}번의 서버 기록이에요. 모든 구단주의 시도를 표시 확률별로 모았고, 하루에 몇 번 새로 집계해요. 시도가 적은 확률은 표에 넣지 않아요.`,
  statsNow: (p: { shown: string; actual: string; tries: string }) =>
    `${p.shown} 시도의 실제 성공률은 ${p.actual}예요(${p.tries}번).`,
  statsMore: '확률별 실제 결과',
  statsLoading: '기록을 불러오는 중…',
  statsEmpty: '아직 모인 기록이 적어요.',
  statsFail: '기록을 불러오지 못했어요.',
  mineTitle: '내 강화 기록',
  mineSummary: (p: { n: string; m: string; k: string }) =>
    `지금까지 ${p.n}번 시도, ${p.m}번 성공했어요(표시 확률대로면 약 ${p.k}번).`,
  mineSpent: (p: { value: string }) => `강화에 쓴 구단 자금 ${p.value}`,
  mineStep: '단계',
  mineTries: '시도',
  mineSuccess: '성공',
  mineExpected: '기대',
  mineNote:
    '기대는 시도할 때 보인 성공 확률을 모두 더한 값이에요. 판매한 카드와 은퇴한 카드의 시도도 들어가요.',
  mineEmpty: '아직 강화한 기록이 없어요.',
  mineSince: (p: { day: string }) => `${p.day}부터 센 기록이에요.`,
  rankIncome: (p: { match: string; win: string }) =>
    `랭크 경기 한 판 ${p.match}, 이기면 ${withEulReul(p.win)} 받아요.`,
  rankIncomeLeft: (p: { n: number }) => `오늘 ${p.n}판 남았어요.`,
  rankIncomeGo: '랭크 경기 하러 가기',
};

export type CardEnhanceMsgs = typeof ko;
export const cardEnhanceText = ns('cardEnhance', ko);
