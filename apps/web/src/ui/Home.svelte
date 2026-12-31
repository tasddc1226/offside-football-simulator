<script lang="ts" module>
  // T-11-360 출석 창은 페이지를 연 뒤 처음 그린 홈에서만 저절로 띄운다(로그아웃 뒤 · 다른 화면에서 돌아올 때는 아니다).
  const homeShown = { seen: false };
</script>

<script lang="ts">
  import { updateState } from './update.svelte.js';
  import { tn } from '@offside/game/i18n/names';
  // ui.ts renderHome() 포트 (156~182줄)
  import { PHASES, LAST_PHASE, posLabel } from '@offside/game/data';
  import { ovr } from '@offside/game/attributes';
  import { appState } from './state.svelte.js';
  import { chatState } from './chat-state.svelte.js';
  import { goNew, goContinue, go, warmGame } from './nav.js';
  import Topbar from './Topbar.svelte';
  import HomeAppStrip from './HomeAppStrip.svelte';
  import HomeFirsts from './firsts/HomeFirsts.svelte';
  import HomeLive from './HomeLive.svelte';
  import HomeNews from './HomeNews.svelte';
  import ClubBadge from './ClubBadge.svelte';
  import HomeTicker from './HomeTicker.svelte';
  import { adoptCareer, keepOnDevice } from './ownerConflict.js';
  import { DC_GALLERY_URL } from '@offside/app-core/links';
  import { homeText as L } from '@offside/app-core/i18n/ko/home';
  import { dailyTileOff } from '@offside/app-core/dailyTileOff';
  import { homeOrder, NO_HOME_TODO, type HomeBlock, type HomeTodo } from '@offside/app-core/homeOrder';
  import { onboardLikely } from '@offside/app-core/onboardSlot';

  // Share the module promise across the cards. One failed download reports once;
  // the career controls still work and the reload remains the player's choice.
  function unavailable(error: unknown) {
    updateState.failed = updateState.ready = true;
    window.reportError?.(error);
    return null;
  }
  const homeCards = import('./homeCards.js').catch(error => {
    onboardHold = false;
    return unavailable(error);
  });
  const homePrompts = import('./homePrompts.js').catch(unavailable);

  const firstHome = !homeShown.seen;
  homeShown.seen = true;
  const live = $derived(!!appState.G && !appState.G.retired);
  // T-11-435 받을 선물 · 오늘 출석. 선물 · 출석 블록이 부르는 것과 같은 메모 조회라 새 요청이 없다(불러오기는 첫 화면 번들 밖).
  let todo = $state<HomeTodo>(NO_HOME_TODO);
  // 커리어가 없으면 시즌 · 대회 소식보다 서버 현황을 먼저 보여 준다(받을 것 바로 아래, 앱과 같은 homeOrder).
  const order = $derived<HomeBlock[]>(homeOrder(todo, live));
  // T-11-900 안내 카드 자리(첫 화면에서 한 번만 센다). 카드가 안내를 불러오면(있든 없든) 자리를 놓는다.
  let onboardHold = $state(onboardLikely());
  $effect(() => {
    void import('@offside/app-core/homeTodo').then(({ loadHomeTodo }) => loadHomeTodo()).then((t) => (todo = t)).catch(unavailable);
  });
</script>

<div class="wrap">
  <Topbar />
  <!-- T-10-115 카톡·인스타 같은 앱 안 브라우저에서만 한 번 보이는 외부 브라우저 안내 -->
  <!-- T-11-604 인앱 브라우저 안내는 인앱에서만 보이므로 첫 화면 청크 밖에서 받는다(PartnerPopup과 같다). -->
  {#await import('./InAppBanner.svelte') then { default: InAppBanner }}<InAppBanner />{/await}
  <!-- T-11-506 휴대폰 웹에서 맨 위 한 줄 앱 안내(자세한 카드는 아래 타일 밑 AppConversion). 첫 화면에서 바로 정해 화면을 밀지 않는다. -->
  <HomeAppStrip />
  {#if live && appState.G}
    {@const G = appState.G}
    <!-- 진행 중인 커리어가 있으면 첫 카드를 '이번 커리어'로 바꿔 이어하기를 가장 먼저 보여 준다. -->
    <section class="hero-home hero-current" data-home-current>
      <div class="chalk"></div>
      <!-- T-11-412 오른쪽에 선수 그림과 마지막 계약서 사인(첫 화면 번들 밖 지연 청크). -->
      {#await import('./HeroFigure.svelte') then { default: HeroFigure }}<HeroFigure {G} />{/await}
      <div class="eyebrow">Current career</div>
      <h1><span>{L.currentSub}</span><b><strong>{G.name}</strong></b></h1>
      <!-- T-11-412 소속 앞에 구단 엠블럼. 두 줄은 한 줄로 두고 넘치면 말줄임(오른쪽 선수 그림은 이 줄 위에서 끝난다). -->
      <p class="hero-line"><ClubBadge club={G.club} size={18} /><span>{L.currentLine({ club: tn(G.club.name), age: G.age, pos: posLabel(G) })}</span></p>
      <p class="hero-meta num">{L.currentMeta({ year: G.year, phase: tn(PHASES[Math.min(G.phase, LAST_PHASE + 1)] ?? ''), ovr: ovr(G) })}</p>
      <!-- T-11-221 이어하기를 전폭 한 줄로(이름은 위 제목에 있어 버튼에서 뺀다 — 긴 이름이 잘리지 않게), 새 커리어는 아래 글자 버튼. -->
      <div class="hero-actions">
        <button class="btn btn-accent" data-act="continue" aria-label={L.continueCareer({ name: G.name })} onclick={goContinue} onpointerenter={warmGame} onfocus={warmGame}>
          <svg class="hero-play" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m10 7.8 6 4.2-6 4.2Z" /></svg>
          <span>{L.continueBtn}</span>
        </button>
        <button class="hero-new" data-act="new" data-coach="new" onclick={goNew} onpointerenter={warmGame} onfocus={warmGame}>{L.newCareer}</button>
      </div>
    </section>
  {:else}
    <section class="hero-home">
      <div class="chalk"></div>
      <div class="eyebrow">Kick-off · 0′</div>
      <h1>{L.kickoffLine1}<br />{L.kickoffLine2}<br />{L.kickoffLine3}</h1>
      {#await import('./homeGoal.js')}
        <p>{L.kickoffSub}</p>
      {:then mod}
        <p>{mod.homeGoal()?.text ?? L.kickoffSub}</p>
      {:catch}
        <p>{L.kickoffSub}</p>
      {/await}
      <button class="btn btn-accent btn-block" data-act="new" data-coach="new" onclick={goNew} onpointerenter={warmGame} onfocus={warmGame}>{L.kickoffBtn}</button>
    </section>
  {/if}
  <!-- T-11-865 · T-11-970 오늘의 커리어(열려 있을 때만 보인다)는 히어로 바로 아래. 첫 화면 번들 밖 지연 청크, 불러오는 동안 같은 높이의 뼈대를 둔다(CLS, 지난번에 닫혀 있었으면 두지 않는다). -->
  {#await homeCards}{#if !dailyTileOff()}<div class="sk-block" style="height:80px"></div>{/if}{:then widgets}{#if widgets}<widgets.HomeRecap /><widgets.HomeDaily />{/if}{/await}
  <!-- T-11-435 히어로 아래 블록 순서는 app-core homeOrder 한 곳에서 정한다(앱과 같다). 받을 선물 · 오늘 출석이 있으면 그 블록이
       히어로 바로 아래로 올라온다. 키 있는 each라 순서가 바뀌어도 블록을 다시 만들지 않고 옮기기만 한다. -->
  {#each order as block (block)}
    {#if block === 'ownerConflict'}
      {#if live && appState.G && appState.ownerConflict}
        <section class="card owner-conflict" data-owner-conflict>
          <b>{L.conflictTitle}</b>
          <p class="muted">{L.conflictBody({ name: appState.G.name })}</p>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn btn-accent" data-act="adopt-career" onclick={adoptCareer}>{L.conflictAdopt}</button>
            <button class="icon-btn" data-act="keep-on-device" onclick={keepOnDevice}>{L.conflictKeep}</button>
          </div>
        </section>
      {/if}
    {:else if block === 'managerResume'}
      <!-- T-11-338 진행 중인 감독 커리어 이어 하기(기기 세이브가 있을 때만). 첫 화면 번들 밖 지연 청크. -->
      {#await import('./ManagerResume.svelte') then { default: ManagerResume }}<ManagerResume />{/await}
    {:else if block === 'seasonGauge'}
      <!-- 시즌 진행 게이지: 유저들이 끝까지 뛴 커리어로 시즌이 차고, 90%면 마감 카운트다운. 첫 화면 번들 밖(지연 청크). -->
      {#await import('./SeasonGauge.svelte') then { default: SeasonGauge }}<SeasonGauge />{/await}
    {:else if block === 'onboarding'}
      <!-- T-11-864b 가입 3일 안 '오늘 할 3가지'(작은 카드, 출석과 같은 메모 조회). 첫 화면 번들 밖 지연 청크. -->
      <!-- T-11-900 맨 위라 늦게 들어오면 아래를 민다 — 안내 기간일 것 같은 기기는 자리를 먼저 비워 둔다(style.css .onboard-slot). -->
      <div class="onboard-wrap" class:onboard-slot={onboardHold} class:tall={onboardHold && live}>
        {#await homeCards then widgets}{#if widgets}<widgets.HomeOnboarding onsettled={() => (onboardHold = false)} />{/if}{/await}
      </div>
      <!-- 진행 중이면 이어 하기 안내 뒤, 새 방문이면 미리 그린 라이브와 안내 뒤에 이벤트를 둔다.
           늦게 받은 이벤트 카드가 첫 화면을 밀거나 이어 하기 동선을 가리지 않게 한다. -->
      {#await homeCards then widgets}{#if widgets}<widgets.HomeXmasGate />{/if}{/await}
    {:else if block === 'cup'}
      <!-- T-11-145 · T-11-418 컵 · 리그 소식은 한 줄 두 칸으로(하나만 있으면 한 칸). 신청은 각 대회 화면. 첫 화면 번들 밖 지연 청크. -->
      <div class="home-events">
        {#await import('./cup/CupBanner.svelte') then { default: CupBanner }}<CupBanner onopen={() => go('cup')} />{/await}
        {#await import('./league/LeagueBanner.svelte') then { default: LeagueBanner }}<LeagueBanner onopen={() => go('league')} />{/await}
      </div>
    {:else if block === 'gift'}
      <!-- 홈 선물 칸 · 시즌 업적 보상(T-11-386, 받으면 사라진다. T-11-472 구단주 선물은 없앴다). 첫 화면 번들 밖 지연 청크. -->
      {#await homeCards then widgets}{#if widgets}<widgets.HomeGift />{/if}{/await}
    {:else if block === 'attendance'}
      <!-- T-11-360 출석 체크 한 줄 입구 + 하루 한 번 뜨는 출석 창(보상은 로그인한 구단주만). 첫 화면 번들 밖 지연 청크. -->
      {#await homeCards}<div class="card" style="min-height:52px;box-sizing:border-box" aria-hidden="true"></div>{:then widgets}{#if widgets}<widgets.HomeAttendance auto={firstHome} />{/if}{/await}
    {:else if block === 'teamRank'}
      <!-- T-11-864a 내 팀 구간 순위 한 줄(출석과 같은 메모 조회, 팀이 없으면 없다). 첫 화면 번들 밖 지연 청크. -->
      {#await homeCards then widgets}{#if widgets}<widgets.HomeTeamRank />{/if}{/await}
    {:else if block === 'live'}
      <!-- T-10-122 이적 · 서버 최초 기록 전광판은 같은 서버 소식인 라이브 현황 바로 위에 둔다. -->
      <HomeTicker />
      <HomeLive />
    {/if}
  {/each}
  <!-- T-11-860f 길드 추천 카드 노출 실험(기본 꺼짐, 신규 로그인 구단주 반씩). 첫 화면 번들 밖 지연 청크. -->
  {#if import.meta.env.VITE_PORTRAITS==='1' && live && appState.G && !appState.G.daily && !appState.ownerConflict}
    {#await import('./PortraitIntro.svelte') then {default: Intro}}<Intro cid={appState.G.cid} trophy={appState.G.trophies.length>0}/>{/await}
  {/if}
  {#await homeCards then widgets}{#if widgets}<widgets.HomeGuildPromo />{/if}{/await}
  <!-- T-11-290 오프사이드 컵 우승 팝업 — 웹을 열어 홈에 왔을 때 한 번(결승 뒤 일주일, 기기마다 '다시 보지 않기'). 배너와 같은 응답. -->
  {#await homePrompts then widgets}{#if widgets}<widgets.CupChampionPopup />{/if}{/await}
  {#await homePrompts then widgets}{#if widgets}<widgets.PartnerPopup />{/if}{/await}
  <div class="tiles">
    <!-- T-11-080f 구단주 화면을 거치지 않고 이적시장으로 바로 간다(뒤로 가기는 홈으로). 홈에서는 서버를 부르지 않는다. -->
    <button class="tile tile-link" data-act="home-market" onclick={() => go('market')}>
      <span class="eyebrow">Transfer market</span><b>{L.marketTitle}</b><span class="muted fs-sm">{L.marketSub}</span>
    </button>
    <HomeFirsts />
    <button class="tile tile-link" data-act="dex" onclick={() => go('dex')}>
      <span class="eyebrow">Events</span><b>{L.dexTitle}</b><span class="muted fs-sm">{L.dexSubWeb}</span>
    </button>
    <!-- T-11-009 디시인사이드 마이너 갤러리로 가는 커뮤니티 타일. -->
    <a class="tile tile-link" data-act="dc-gallery" href={DC_GALLERY_URL} target="_blank" rel="noopener noreferrer">
      <span class="eyebrow">Community</span><b>{L.galleryTitle}</b><span class="muted fs-sm">{L.gallerySub}</span>
    </a>
    <!-- T-11-175 친구 초대 이벤트는 구단주 → 경기 → 친구까지 들어가야 보여서 홈에서 바로 친구 화면(이벤트 카드가 맨 위)으로 간다. 첫 화면 번들 밖 지연 청크. -->
    {#await import('./HomeInvite.svelte') then { default: HomeInvite }}<HomeInvite />{/await}
  </div>
  <!-- T-11-235 앱 안내 카드는 늦게 뜨는 지연 청크라 타일 위에 끼면 첫 화면이 밀린다(CLS) — 타일 아래에 둔다. -->
  {#await import('./AppConversion.svelte') then { default: AppConversion }}<AppConversion context="home" />{/await}
  <!-- 공지 · 릴리즈 노트를 합친 최근 글. 새 소식 확인과 같은 요청을 함께 쓰도록 홈과 같이 그린다. 순위는 하단 기록실에서 본다. -->
  <HomeNews />
  <!-- T-11-802 의견 보내기 한 줄(소식 아래 · 푸터 위). 문구 · 시트는 첫 화면 번들 밖 지연 청크, 불러오는 동안 같은 높이를 잡는다(CLS). -->
  {#await homePrompts}<div class="card" style="min-height:64px;box-sizing:border-box" aria-hidden="true"></div>{:then widgets}{#if widgets}<widgets.HomeVoice />{/if}{/await}
  <!-- 푸터는 홈 맨 아래라 첫 화면 번들 밖 지연 청크로(소식은 앱 시작 때 새 글 점과 같은 요청을 함께 써야 해서 그대로 둔다). -->
  {#await import('./SiteFooter.svelte') then { default: SiteFooter }}<SiteFooter />{/await}
  <!-- T-11-015 라운지 채팅으로 가는 떠 있는 버튼(하단 메뉴 위). -->
  <button class="chat-fab" data-act="chat" aria-label={chatState.unread ? L.chatLabelUnread({ n: chatState.unread }) : L.chatLabel} onclick={() => go('chat')}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z" fill="currentColor"/></svg>
    {#if chatState.unread}<span class="chat-unread num" data-chat-unread aria-hidden="true">{chatState.unread > 99 ? '99+' : chatState.unread}</span>{/if}
    <span class="visually-hidden" role="status" aria-atomic="true">{chatState.unread ? L.chatStatusUnread({ n: chatState.unread }) : ''}</span>
  </button>
</div>

<style>
  .home-events {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
    gap: 10px;
  }
  .home-events:not(:has(> *)) {
    display: none;
  }
</style>
