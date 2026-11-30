// T-11-865 오늘의 커리어(웹): 판에 들어가기 · 결과 화면 · 나오기. 판 저장 · 이어 하기는 app-core dailyRun이 맡는다.
import type { DailyTodayResponse } from '@offside/contracts';
import { appState } from '../state.svelte.js';
import { save } from '../helpers.js';
import { loadGameSheets } from '../sheets/gameSheets.svelte.js';

/** 오늘 판을 열고 게임 화면으로 간다. 열 수 없으면 안내 문구, 이미 끝냈으면 결과 화면으로 가고 null. */
export async function playDaily(t: DailyTodayResponse): Promise<string | null> {
  const [{ openDailyRun }] = await Promise.all([
    import('@offside/app-core/dailyRun'),
    loadGameSheets(),
  ]);
  // 진행 중인 일반 커리어를 먼저 저장한다(판에 들어가면 화면 상태가 데일리 판으로 바뀐다).
  if (appState.G && !appState.G.daily) save();
  const r = await openDailyRun(t);
  if (!r.ok) {
    if (r.result) {
      appState.screen = 'dailyResult';
      return null;
    }
    return r.text;
  }
  appState.G = r.s;
  appState.report = null;
  appState.tab = 'season';
  appState.screen = 'game';
  window.scrollTo(0, 0);
  if (r.s.pending) void import('../actions.js').then((a) => a.nextPending());
  return null;
}
