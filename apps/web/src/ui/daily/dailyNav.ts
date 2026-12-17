// T-11-865 오늘의 커리어(웹): 판에 들어가기 · 결과 화면 · 나오기. 판 저장 · 이어 하기는 app-core dailyRun이 맡는다.
import type { DailyTodayResponse } from '@offside/contracts';
import { appState, hofDaily } from '../state.svelte.js';
import { save } from '../helpers.js';
import { loadGameSheets } from '../sheets/gameSheets.svelte.js';
import { dailyTapTarget, setDailyNote } from '@offside/app-core/dailyStore';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { trackFunnel } from '../../analytics/index.js';
import { go } from '../nav.js';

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
  trackFunnel({ kind: 'daily', action: r.fresh ? 'start' : 'resume' });
  appState.G = r.s;
  appState.report = null;
  appState.tab = 'season';
  appState.screen = 'game';
  window.scrollTo(0, 0);
  if (r.s.pending) void import('../actions.js').then((a) => a.nextPending());
  return null;
}

/** T-11-970 홈 칸을 눌렀다: 진행 중이면 바로 그 판으로, 끝냈으면 결과로, 아니면 소개로. 이어 하지 못하면 까닭과 함께 소개를 연다. */
export async function openDailyTile(t: DailyTodayResponse): Promise<void> {
  const to = dailyTapTarget(t.day);
  if (to !== 'play') return go(to);
  // 판 코드를 못 불러와도(끊긴 연결 · 배포로 사라진 옛 청크) 누른 채로 멈추지 않고 소개에서 다시 하게 한다.
  const text = await playDaily(t).catch(() => L.resumeFailed);
  if (text === null) return;
  setDailyNote(text);
  go('daily');
}

/** T-11-865c 오늘의 커리어 순위(기록실 데일리 탭의 '같은 선수' 칸)로 간다. 소개 · 결과 화면의 입구. */
export function openDailyBoard() {
  appState.hof = hofDaily();
  appState.screen = 'hof';
  window.scrollTo(0, 0);
}
