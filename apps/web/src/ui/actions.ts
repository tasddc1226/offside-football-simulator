// ───────── 게임 진행 액션 ─────────
// 진행 로직(게임 로직 호출 순서·시트 뷰 모델)은 웹·앱 공용(@offside/app-core/game-actions, T-11-002)이다.
// 웹은 Svelte 상태·시트·저장·업로드·분석을 넘긴다.
import { createGameActions } from '@offside/app-core/game-actions';
import { analytics, trackPage, trackFunnel } from '../analytics/index.js';
import { appState } from './state.svelte.js';
import { save, toast } from './helpers.js';
import { uploadSeason, uploadRetirement } from './uploads.js';
import { motionOK } from './motion.js';
import { sheet } from './sheetState.svelte.js';

// The account cache is loaded with the game screen, outside the landing bundle.
export const careerStyle = { member: (): boolean => false };
export const {
  advance,
  nextPending,
  chooseEvent,
  pickOption,
  doRetire,
  confirmNew,
  retireAsk,
  nextRunAsk,
  startCareer,
  rollCandidates,
  rerollCandidates,
  keepCandidate,
  keptDraft,
  restoreKeptDraft,
  premiumScoutCandidates,
  planPremiumScout,
  revealCandidatePotential,
} = createGameActions({
  styleMember: () => careerStyle.member(),
  wingerPlaytest:
    import.meta.env.VITE_WINGER_PLAYTEST === 'sample'
      ? 'sample'
      : import.meta.env.VITE_WINGER_PLAYTEST === '1',
  observeWinger: (action) => trackFunnel({ kind: 'winger', action }),
  state: appState,
  sheet,
  save,
  toast,
  scrollTop: (smooth) =>
    window.scrollTo(smooth ? { top: 0, behavior: motionOK ? 'smooth' : 'auto' } : { top: 0 }),
  uploadSeason,
  uploadRetirement,
  analytics,
  trackPage,
  dailyMilestone: (action) => trackFunnel({ kind: 'daily', action }),
  dailyFinished: () => trackFunnel({ kind: 'daily', action: 'finish' }),
});
