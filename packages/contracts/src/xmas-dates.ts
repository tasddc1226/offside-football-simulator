// T-11-834 크리스마스 이벤트 기간 판정만 부르는 서브패스(`@offside/contracts/xmas-dates`). 보상 표 같은 나머지 규칙
// (xmas-rules.ts)은 여기에 두지 않는다. 값은 초대 보상 상수와 같은 owner-team.ts에 있다(웹 청크 수를 늘리지 않으려고).
export {
  XMAS_DATES,
  XMAS_INVITE_MULT,
  xmasInviteMult,
  xmasPhase,
  type XmasPhase,
} from './owner-team.js';
