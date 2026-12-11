// T-11-435 홈 블록 순서(웹 Home.svelte · 앱 screens/home/Home.tsx가 같이 쓴다). 히어로(커리어 카드)와 아래 타일 사이에 놓이는
// 블록의 순서를 이 한 곳에서 정한다. 받을 선물이 있거나 오늘 출석 전인 구단주면 그 블록을 히어로 바로 아래 '받을 것' 자리로
// 올리고, 받을 게 없으면 원래 자리(컵 · 리그 배너 아래)에 둔다. 판단 값은 홈이 이미 부르는 선물 · 출석 응답(메모를 같이 쓴다)에서
// 나온다. 이 모듈은 API를 부르지 않는다(웹 첫 화면 번들에 실린다). 불러오기는 homeTodo.ts.
import type { AttendanceCard } from './api/attendance';

/** 히어로 아래 블록. 앱에만 있는 블록(pushOptIn)은 웹이 건너뛴다. */
export type HomeBlock =
  | 'gift'
  | 'attendance'
  | 'pushOptIn'
  | 'ownerConflict'
  | 'managerResume'
  | 'seasonGauge'
  | 'onboarding'
  | 'cup'
  | 'league'
  | 'teamRank'
  | 'live';

/** 받을 게 없을 때의 순서(T-11-435 전 홈 순서 그대로). */
export const HOME_BLOCKS: readonly HomeBlock[] = [
  // T-11-900 가입 · 기기 첫 방문 3일 안 '지금 할 1가지'. 진행 중인 커리어가 있으면 히어로 바로 아래 맨 앞, 없으면 서버 현황 바로 아래
  // (첫 화면은 세이브 없는 홈을 미리 그려 두므로 그 위에 끼어들면 화면 전체가 밀린다, T-11-669). 그 밖에는 카드가 없어 자리도 없다.
  'onboarding',
  'pushOptIn',
  'ownerConflict',
  'managerResume',
  'seasonGauge',
  'cup',
  'league',
  'gift',
  'attendance',
  // T-11-864a 내 팀 구간 순위 한 줄(출석 조회에 실려 온다, 팀이 없으면 그리지 않는다).
  'teamRank',
  'live',
];

/** 지금 받을 수 있는 것. 모르면(아직 응답 전 · 실패) false로 두어 원래 자리에 둔다. */
export interface HomeTodo {
  gift: boolean;
  attendance: boolean;
}
export const NO_HOME_TODO: HomeTodo = { gift: false, attendance: false };

/** 선물 · 출석 응답으로 받을 것을 정한다. 출석은 로그인한 구단주가 오늘 아직 출석하지 않았을 때만(비로그인 기기는 받을 수 없다). */
export function homeTodoOf(gift: unknown, attendance: AttendanceCard | null): HomeTodo {
  return {
    gift: gift != null,
    attendance: attendance?.kind === 'owner' && !attendance.att.checkedIn,
  };
}

/**
 * 블록 순서. 받을 것은 맨 앞(히어로 바로 아래)으로, 선물이 출석보다 먼저다. 나머지는 원래 순서를 지킨다.
 * T-11-606 진행 중인 커리어가 없으면 시즌 · 대회 소식보다 서버 현황(live)을 먼저 보여 준다(받을 것 바로 아래).
 */
export function homeOrder(todo: HomeTodo, career = true): HomeBlock[] {
  const up = (['gift', 'attendance'] as const).filter((k) => todo[k]);
  const rest = HOME_BLOCKS.filter(
    (b) => b !== 'onboarding' && !(up as readonly HomeBlock[]).includes(b),
  );
  if (career) return ['onboarding', ...up, ...rest];
  return [...up, 'live', 'onboarding', ...rest.filter((b) => b !== 'live')];
}
