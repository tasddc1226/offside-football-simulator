<script lang="ts">
  // ui.ts render()의 화면 라우팅 포트 (148~153줄)
  import { onMount, untrack } from 'svelte';
  import { startChatNotifications } from './chat-state.svelte.js';
  onMount(startChatNotifications);
  import { appState } from './state.svelte.js';
  import { screenIn } from './motion.js';
  import { takePopDir } from './history.svelte.js';
  import { enabled, trackPage } from '../analytics/index.js';
  $effect(() => trackPage(appState.screen));
  import Home from './Home.svelte';
  import UpdateBanner from './UpdateBanner.svelte';
  import NewsBanner from './NewsBanner.svelte';
  import MainNav, { hasMainNav } from './MainNav.svelte';
  import { shellText } from '@offside/app-core/i18n/ko/shell';
  import { rnAlert } from './retiredNumber.svelte.js';
  import { achCheckable, achUnseenCount, isAchDirty, onAchDirty } from '@offside/app-core/achDirty';
  import { pendingFriendRequests } from '@offside/app-core/api/friendPending';
  import { sheetState } from './sheetState.svelte.js';
  import { consentHere } from './consentPlace.js';
  import { coach } from './coach.svelte.js';
  import type { Component } from 'svelte';
  import { leaveDailyNow } from '@offside/app-core/dailyHook';
  import { loadGame } from './boot.js';

  // T-11-865 오늘의 커리어 판은 게임 · 결과 화면에서만 열려 있다. 다른 화면으로 가면 판에서 나와 일반 커리어를 다시 불러온다
  // (그리기 전에 바꿔 홈이 데일리 선수를 잠깐 보이지 않게).
  $effect.pre(() => {
    const sc = appState.screen;
    if (sc !== 'game' && sc !== 'dailyResult') untrack(() => leaveDailyNow() && loadGame());
  });

  // T-10-119 화면 전환 방향. 선수 생성은 1·2단계를 다른 화면으로 친다(상태는 appState에 있어 다시 그려도 된다).
  // 뒤로·앞으로 가기면 그 방향(브라우저가 이미 넘김 효과를 보였으면 없이), 게임·선수 상세 등에서 하단 메뉴 화면으로 나오면 뒤로, 그 밖(하단 메뉴끼리 포함)은 앞으로.
  const screenKey = $derived(appState.screen === 'create' ? `create:${appState.candidates ? 2 : 1}` : appState.screen);
  const enter: { dir: -1 | 0 | 1 } = { dir: 1 };
  let shown = '';
  $effect.pre(() => {
    const to = screenKey;
    untrack(() => {
      const from = shown;
      shown = to;
      if (!from || from === to) return;
      const main = (k: string) => hasMainNav(k as typeof appState.screen);
      enter.dir =
        takePopDir() ??
        ((main(to) && !main(from)) || (from === 'create:2' && to === 'create:1') ? -1 : 1);
    });
  });

  // T-11-034 업적 달성 알림 — 업적이 바뀌었을 수 있는 쓰기(은퇴 업로드·팀·좋아요·닉네임) 뒤 홈·기록실·구단주·내 팀에 오면
  // 한 번 업적을 받아 새 업적을 시트로 알린다(경기 결과를 보는 중이나 다른 시트가 떠 있으면 닫힌 뒤). 은퇴 업로드는 화면을
  // 옮기지 않아도 끝나는 대로 확인하게 dirty 신호로 다시 돈다. 보지 않은 새 업적 수(하단 점)는 앱을 열 때 되살린다.
  let achTick = $state(0);
  appState.achNew = achUnseenCount();
  // T-11-128 새 시즌 결산(안 열어 본 결산이 있으면 구단주 탭에 점). 브라우저에서만 — 빌드의 첫 화면 서버 렌더(app-shell)는
  // 렌더가 끝나면 모듈 서버를 닫아, 밖에 둔 동적 import가 뒤늦게 돌다 빌드를 깨뜨린다.
  onMount(() => {
    void import('@offside/app-core/api/seasonRecap').then(async (m) => (appState.recapNew = await m.recapUnseen()));
  });
  // T-11-142 받은 친구 신청 수(하단 '구단주' 탭 점). 구단주 화면을 연 적 있는 브라우저만, 열 때와 다시 돌아올 때(메모 5분).
  onMount(() => {
    const check = () => void pendingFriendRequests().then((n) => (appState.friendReq = n));
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    check();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  });
  $effect(() => onAchDirty(() => achTick++));
  $effect(() => {
    void achTick;
    if (!achCheckable(appState.screen, appState.teamView, sheetState.open)) return;
    if (untrack(isAchDirty)) void import('./achNudge.js').then((m) => m.achNudge.check());
  });

  // T-10-104: 게임 화면(엔진·탭·액션)은 홈에서 안 쓰니 처음 '계속하기'·'새 커리어'를 누를 때 불러온다.
  // 홈이 한가할 때 nav.warmGame이 미리 받아 둔다. 오기 전엔 빈 화면이다.
  let Game = $state<Component<Record<string, never>> | null>(null);
  $effect(() => {
    if (appState.screen === 'game' && !Game) void import('./Game.svelte').then((m) => (Game = m.default));
  });
  // Optional consent UI is loaded only in explicitly configured analytics builds.
  let AnalyticsConsent = $state<Component<{ settings?: boolean }> | null>(null);
  $effect(() => {
    if (enabled() && !AnalyticsConsent) void import('./AnalyticsConsent.svelte').then((m) => (AnalyticsConsent = m.default)).catch(() => {});
  });

  // 처음 열 때 받는 화면(속성 없는 것, T-10-009 · T-10-058 · T-10-077 · T-10-090 · T-10-096 · T-11-015 · T-11-080 · T-11-145 · T-11-310 ·
  // T-11-418 · T-11-826 · T-11-860 등). 한 번 받은 화면은 기억해 다시 열 때 바로 그린다. 화면마다 상태 · effect를 따로 두면
  // 첫 화면 번들이 화면 수만큼 커져 표 하나로 모았다(T-11-860e).
  const LAZY: Partial<Record<string, () => Promise<{ default: Component<Record<string, never>> }>>> = {
    create: () => import('./Create.svelte'),
    settings: () => import('./Settings.svelte'),
    owner: () => import('./Owner.svelte'),
    players: () => import('./owner/OwnerPlayers.svelte'),
    tour: () => import('./owner/SquadTour.svelte'),
    guild: () => import('./guild/Guild.svelte'),
    team: () => import('./team/Team.svelte'),
    market: () => import('./Market.svelte'),
    funds: () => import('./FundsHistory.svelte'),
    shop: () => import('./Shop.svelte'),
    manager: () => import('./Manager.svelte'),
    cup: () => import('./Cup.svelte'),
    league: () => import('./League.svelte'),
    hof: () => import('./Hof.svelte'),
    dex: () => import('./EventDex.svelte'),
    chat: () => import('./Chat.svelte'),
    firsts: () => import('./firsts/Firsts.svelte'),
    admin: () => import('./Admin.svelte'),
    shared: () => import('./SharedCareer.svelte'),
    retired: () => import('./Retired.svelte'),
    legend: () => import('./Legend.svelte'),
  };
  let loaded = $state.raw<Partial<Record<string, Component<Record<string, never>>>>>({});
  $effect(() => {
    const s = appState.screen;
    const load = LAZY[s];
    if (load && !loaded[s]) void load().then((m) => (loaded = { ...loaded, [s]: m.default }));
  });
  const Lazy = $derived(loaded[appState.screen]);
  let OwnerHonors = $state<Component<{ visitTeam?: string | null }> | null>(null);
  $effect(() => {
    if ((appState.screen === 'honors' || appState.screen === 'recap') && !OwnerHonors) void import('./owner/OwnerHonors.svelte').then((m) => (OwnerHonors = m.default));
  });
  // T-11-128: 시즌 결산도 처음 열 때 불러온다.

  // T-10-011: 소식(게시판)도 같은 방식으로 처음 열 때 불러온다.
  let Board = $state<Component<Record<string, never>> | null>(null);
  $effect(() => {
    if (appState.screen === 'board' && !Board) void import('./Board.svelte').then((m) => (Board = m.default));
  });
  // T-11-865 오늘의 커리어 소개 · 결과(한 청크, 처음 열 때 불러온다).
  let Daily = $state<Component<Record<string, never>> | null>(null);
  $effect(() => {
    if (appState.screen.startsWith('daily') && !Daily) void import('./daily/DailyScreen.svelte').then((m) => (Daily = m.default));
  });
  // T-10-076: 영구결번 알림 — 첫 소식이 올 때 불러온다.
  let RnAlert = $state<Component<Record<string, never>> | null>(null);
  $effect(() => {
    if (rnAlert.item && !RnAlert) void import('./RetiredNumberAlert.svelte').then((m) => (RnAlert = m.default));
  });
  // T-11-473 첫 커리어 따라가기 안내. 남은 단계가 있을 때만 말풍선 청크를 받는다.
  // T-11-895e 없는 주소(워커가 셸 <html>에 data-not-found를 단다)면 홈 대신 없는 화면을 그린다. 다른 화면으로 가면 지운다.
  let notFound = $state(globalThis.document?.documentElement.dataset.notFound === '1');
  $effect(() => {
    if (appState.screen !== 'home') notFound = false;
  });
  let Coachmark = $state<Component<Record<string, never>> | null>(null);
  $effect(() => {
    if (coach.i !== null && !Coachmark) void import('./Coachmark.svelte').then((m) => (Coachmark = m.default));
  });
</script>

<!-- 화면 전환 모션(T-10-003 goal 3, T-10-119): 화면이 바뀔 때만 새로 마운트해 들어오는 트랜지션을 건다.
     방향·방식은 motion.ts screenIn. 감속 모션이면 duration 0.
     T-10-004: 래퍼를 <main> 랜드마크로 둬 모든 화면 콘텐츠가 랜드마크 안에 들어가게 한다(axe region). -->
<!-- T-11-389 화면 코드를 받는 동안의 뼈대(제목 · 카드 두 장, style.css .sk-wait). 첫 화면 번들에 들어가 요소 하나로 그린다. -->
{#snippet waiting()}<div class="sk-wait" role="status" aria-busy="true"><span class="sr-only">{shellText.loading}</span></div>{/snippet}
{#key screenKey}
  <main in:screenIn={{ dir: enter.dir }}>
    {#if appState.screen === 'home' && notFound}
      {#await import('./NotFound.svelte') then { default: NotFound }}<NotFound onhome={() => ((notFound = false), history.replaceState(history.state, '', '/'))} />{/await}
    {:else if appState.screen === 'home'}
      <Home />
    {:else if appState.screen in LAZY}
      {#if Lazy}<Lazy />{:else}{@render waiting()}{/if}
    {:else if appState.screen === 'honors'}
      {#if OwnerHonors}{#key appState.honorsVisit}<OwnerHonors visitTeam={appState.honorsVisit} />{/key}{:else}{@render waiting()}{/if}
    {:else if appState.screen === 'recap'}
      {#if OwnerHonors}<OwnerHonors />{:else}{@render waiting()}{/if}
    {:else if appState.screen === 'board'}
      {#if Board}{#key appState.board}<Board />{/key}{:else}{@render waiting()}{/if}
    {:else if appState.screen.startsWith('daily')}
      {#if Daily}<Daily />{:else}{@render waiting()}{/if}
    {:else}
      {#if Game}<Game />{:else}{@render waiting()}{/if}
    {/if}
  </main>
{/key}
<!-- T-11-417 동의를 묻는 창은 화면이 바뀌어도 다시 그리지 않게 화면 밖에 둔다(환경설정에서는 그 화면 카드가 대신한다).
     T-11-437 선수 생성 · 게임 등 다른 화면에서는 띄우지 않고 홈으로 돌아올 때까지 미룬다. 고르기 전에는 동의하지 않은 것과
     같아 이용 분석 · 유입 연결을 하나도 보내지 않는다(analytics/browser.ts · acquisition.ts가 동의를 확인한다). -->
{#if AnalyticsConsent && consentHere(appState.screen)}<AnalyticsConsent />{/if}
<!-- 홈 하단 메뉴는 화면 전환 래퍼 밖에 둬 화면이 바뀔 때 다시 그려지지 않게 한다. -->
{#if hasMainNav(appState.screen)}<MainNav />{/if}
<UpdateBanner />
<NewsBanner />
{#if RnAlert}<RnAlert />{/if}
{#if Coachmark && coach.i !== null}<Coachmark />{/if}
