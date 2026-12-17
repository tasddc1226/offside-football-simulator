// T-11-970 홈 '오늘의 커리어' 칸의 자리. 칸은 히어로 바로 아래라 늦게 생기거나 사라지면 홈 전체가 밀린다. 평소에는 열려 있으므로 불러오는
// 동안 자리를 잡아 두되, 마지막으로 본 응답이 닫힘(open: false)이면 잡지 않는다. 첫 화면 번들에 들어가므로 다른 것은 두지 않는다.
import { loadKey, saveKey } from '@offside/game/storage';

const KEY = 'ft_daily_off';

/** 마지막으로 본 오늘의 커리어가 닫혀 있었나. */
export const dailyTileOff = (): boolean => loadKey(KEY) === true;

/** 응답을 받을 때마다 부른다(바뀐 때만 쓴다). */
export function rememberDailyTile(open: boolean): void {
  if (dailyTileOff() === open) saveKey(KEY, !open);
}
