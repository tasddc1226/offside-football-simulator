// T-11-1004 완주 도장 공개 문구. publicStamp.mjs의 STAMP_GUIDE가 true일 때만 가이드 · FAQ · 확률과 공정성에 들어간다.
import { STAMP_NUMBERS as N } from '../publicStamp.mjs';

const how = `완주 도장도 있습니다. 로그인한 구단주는 시즌 ${N.season}부터 시작한 선수를 ${N.age}세 이상까지 키우고 은퇴할 때마다 도장 1개를 받고, ${N.need}개를 모으면 S 확정이 붙은 프리미엄 스카우트권 1장을 받습니다. 한 주에 ${N.week}장까지이고 월요일 0시(한국 시간)부터 다시 모을 수 있습니다. 그 주에 확정권을 받은 뒤의 완주와 오늘의 커리어는 세지 않습니다. 모은 도장과 받은 확정권은 시즌이 바뀌어도 남습니다.`;
const odds = `도장으로 받은 확정은 후보 1명의 잠재력을 S(${N.s} 이상)로 정합니다. 시즌 3부터 ${N.pity} 이상이 나오는 천장 확정과는 다릅니다. 천장이 찬 장에서는 천장을 먼저 쓰고 도장 확정은 남습니다. 도장 확정을 써도 천장 장수는 그대로 이어지고, 누적 장수에는 1장으로 들어갑니다.`;
const all = `${how} ${odds}`;

export default {
  guide: [how, odds],
  faq: ['완주 도장은 어떻게 모으나요?', all],
  fairness: all,
};
