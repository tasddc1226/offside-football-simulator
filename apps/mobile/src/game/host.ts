import { careerShareUrl } from '@offside/app-core/links';
import '../platform/gameCenter';
// ───────── 앱 쪽 연결 (T-11-005) ─────────
// 게임 진행·시트 연출·업로드·선수 상세·클럽 커스텀·영구결번·새 소식은 웹과 같은 @offside/app-core 로직을 쓴다.
// 여기서는 앱 상태(valtio)와 화면 쪽 동작(스크롤·토스트·햅틱)을 넘겨 한 벌씩 만든다.
import { analytics, trackPage, trackFunnel } from '../analytics';
import * as Haptics from 'expo-haptics';
import { createSheetController } from '@offside/app-core/sheet-controller';
import { accountCache } from '../store';
import { clubMemberNow } from '@offside/app-core/account';
import { createGameActions } from '@offside/app-core/game-actions';
import { createUploader } from '@offside/app-core/upload';
import { takeAdUsage } from '../platform/adUsage';
import { takePlaySignals } from '../platform/playSignals';
import { playSfx } from '../platform/sfx';
import * as Outbox from '@offside/app-core/outbox';
import { saveGame } from '@offside/app-core/career';
import { createClubCustom } from '@offside/app-core/clubCustom';
import { createCustomNames } from '@offside/app-core/customNames';
import { createCompIcons } from '@offside/app-core/compIcons';
import { createCompCustomSync } from '@offside/app-core/compCustomSync';
import { createLegends } from '@offside/app-core/legend';
import { createRetiredNumbers } from '@offside/app-core/retiredNumber';
import { createNews } from '@offside/app-core/news';
import { createOwnerConflicts } from '@offside/app-core/ownerConflict';
import { createNavStack } from '@offside/app-core/navHistory';
import { gameText as T } from '@offside/app-core/i18n/ko/game';
import { APP_VERSION, WEB_ORIGIN } from '../platform/config';
import { showRetireAd } from '../platform/interstitial';
import { claimReward, prepareReward, rewardOffer } from '../platform/rewarded';
import { adFree, adsOff } from '../platform/adFree';
import {
  appState,
  clubCustom,
  compCustomSync,
  compIcons,
  customNames,
  newsState,
  prefs,
  pickedTitles,
  rnAlert,
  rnMisses,
  rnResults,
  sheetState,
  toastState,
} from '../store';
import { scrollBackTo, scrollTo, scrollY } from '../ui/scroll';

// ───────── 저장 · 토스트 ─────────
let saveWarned = false;
export function save() {
  const s = appState.G;
  const ok = saveGame(s);
  if (!s || ok || saveWarned) return;
  saveWarned = true;
  toast(T.storageFull);
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string) {
  toastState.text = text;
  toastState.visible = true;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastState.visible = false), 2200);
}

/** 진동을 줘도 되는지 — 설정의 진동 스위치가 켜져 있고 동작 줄이기가 아닐 때. */
export const hapticsOn = (): boolean => prefs.haptics && prefs.motionOK;

/** 짧은 진동(웹 motion.buzz). */
export function buzz() {
  if (hapticsOn()) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

// ───────── 업로드 ─────────
const outbox = () => Promise.resolve(Outbox);
export const { uploadSeason, uploadRetirement, uploadLegacyRetirement, enqueueAllSeasons } =
  createUploader({
    outbox,
    appVersion: APP_VERSION,
    signals: takePlaySignals,
    ads: takeAdUsage,
  });

// ───────── 시트 · 진행 액션 ─────────
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
export const sheet = createSheetController(sheetState, {
  // valtio는 고친 값을 다음 마이크로태스크에 알리고, React가 그 뒤 프레임에 그린다.
  tick: nextFrame,
  painted: () => nextFrame().then(nextFrame),
  motionOK: () => prefs.motionOK,
});
export const { showSheet, closeSheet, dismissSheet } = sheet;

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
  styleMember: () => clubMemberNow(accountCache.value),
  wingerPlaytest:
    process.env.EXPO_PUBLIC_WINGER_PLAYTEST === 'sample'
      ? 'sample'
      : process.env.EXPO_PUBLIC_WINGER_PLAYTEST === '1',
  observeWinger: (action) => trackFunnel({ kind: 'winger', action }),
  state: appState,
  sheet,
  save,
  toast,
  scrollTop: (smooth) => scrollTo(0, smooth && prefs.motionOK),
  uploadSeason,
  uploadRetirement,
  analytics,
  trackPage,
  dailyMilestone: (action) => trackFunnel({ kind: 'daily', action }),
  dailyFinished: () => trackFunnel({ kind: 'daily', action: 'finish' }),
  retired: () => void showRetireAd(),
  sfx: playSfx,
  // T-11-720 시즌 결산 보너스 보상형 광고(광고 제거 · 멤버십은 광고 없이 바로).
  reward: {
    offer: (p) => rewardOffer(p, adsOff(adFree)),
    prepare: (p) => prepareReward(p),
    claim: (p, onEarned, skipped) => claimReward(p, onEarned, skipped),
  },
});

// ───────── 클럽 커스텀 · 선수 상세 · 영구결번 · 새 소식 · 소유권 충돌 ─────────
export const {
  loadClubCustom,
  setClubCustom,
  resetClubCustom,
  exportClubCustom,
  importClubCustom,
  syncClubCustom,
} = createClubCustom(clubCustom, { game: () => appState.G, save });

/** T-11-684 이름 · 로고를 유저가 바꾸면 계정으로 보낸다(아래 createCompCustomSync). */
const compCustomChanged = () => markCompCustomDirty();

/** T-11-647 대회·수상 이름 바꾸기. */
export const {
  loadCustomNames,
  setCustomName,
  resetCustomNames,
  exportCustomNames,
  importCustomNames,
  adoptCustomNames,
} = createCustomNames(customNames, compCustomChanged);

/** T-11-681 리그·대회 로고 바꾸기. */
export const {
  loadCompIcons,
  setCompIcon,
  resetCompIcons,
  exportCompIcons,
  importCompIcons,
  dismissCompIconHint,
  adoptCompIcons,
} = createCompIcons(compIcons, compCustomChanged);

/** T-11-684 대회 · 수상 이름과 리그 · 대회 로고의 계정 동기화. */
export const { markCompCustomDirty, syncCompCustom } = createCompCustomSync(compCustomSync, {
  names: () => ({ ...customNames.map }),
  icons: () => ({ ...compIcons.map }),
  adoptNames: adoptCustomNames,
  adoptIcons: adoptCompIcons,
});

export const { recordRn, fillGranted, rnOf, rnMissOf, watchRetiredNumberAlerts } =
  createRetiredNumbers(
    rnResults,
    rnAlert,
    (id, title) => {
      pickedTitles[id] = title;
    },
    rnMisses,
  );

export const {
  viewFromEntry,
  viewFromGame,
  openLocalLegend,
  openPublicLegend,
  openPublicLegendById,
  setLegendPublic,
  loadSharedLegend,
} = createLegends({ state: appState, rnOf, toast, uploadRetirement, scrollTop: () => scrollTo(0) });

/** 은퇴 커리어 공유 링크 — 웹 주소로 연다(앱이 없는 사람도 볼 수 있다). */
export const shareUrl = (careerId: string) => careerShareUrl(WEB_ORIGIN, careerId, 'app');

export const { markNewsSeen, dismissNews, checkNews, isNewPost } = createNews(newsState);

export const { onOwnerConflict, adoptCareer, keepOnDevice } = createOwnerConflicts({
  state: appState,
  save,
  toast,
  enqueueAllSeasons: (G, eventsOf) => void outbox().then((m) => enqueueAllSeasons(m, G, eventsOf)),
});

Outbox.configureOutbox({
  onConflict: onOwnerConflict,
  onRetiredNumber: (e) => recordRn(e.careerId, e.result, e.serviceSeason, e.title, e.miss),
});

// Keep compatibility for existing screen imports; analytics can depend on account directly.
export {
  refreshAccount,
  accountGeneration,
  ensureAccount,
  freshAccount,
  accountFresh,
} from './account';

// ───────── 뒤로 가기 ─────────
/** 화면 방문 기록 — 화면이 바뀔 때 track(), Android 뒤로 버튼·'← 이전으로'가 back(). */
export const navStack = createNavStack(appState, { closeSheet, scrollY, scrollTo: scrollBackTo });
