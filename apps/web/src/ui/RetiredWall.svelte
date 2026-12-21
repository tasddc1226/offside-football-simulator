<script lang="ts" module>
  import type { CareerPos } from '@offside/contracts';
  import type { DetailPos } from '@offside/contracts/positions';
  // 시즌·화면·정렬·조건은 선수 상세에 다녀와도 그대로 둔다.
  // season이 null이면 지금 시즌(개막 전이면 프리시즌).
  const view = $state<{ season: number | null; screen: 'home' | 'club' | 'recent'; clubId: string | null; pos: CareerPos | null; dpos: DetailPos | null; wallOpen: boolean }>({ season: null, screen: 'home', clubId: null, pos: null, dpos: null, wallOpen: false });
</script>

<script lang="ts">
  import OwnerLegends from './OwnerLegends.svelte';
  import {rnSections} from '@offside/app-core/retiredWall';
  let section=$state('clubs');
  import SeasonSelect from './SeasonSelect.svelte';
  import Skeleton from './Skeleton.svelte';
  import { tick } from 'svelte';
  import { hofText as H } from '@offside/app-core/i18n/ko/hof';
  import { tn } from '@offside/game/i18n/names';
  // T-10-076 기록실 '영구결번' 탭. 타일은 구단 홈 유니폼 도트 액자(RnFrame), 바탕은 구단 엠블럼 색(rnStyle), 누르면 그 선수의 은퇴 상세.
  // 결번은 시즌마다 따로 — 프리시즌 선수가 찬 번호도 시즌 1에서는 새로 받을 수 있다.
  // T-11-101 첫 화면은 요약(구단별 결번 수·최근 결번 8개)만 받는다. 결번 타일은 구단을 고르거나 최신순 전체를 열 때 받는다.
  import type { RetiredNumbersResponse, RetiredNumbersSummary } from '@offside/contracts';
  import { PRESEASON, SERVICE_SEASONS, displaySeasonAt, seasonById } from '@offside/contracts/service-seasons';
  import { kstMonthDayHour } from '@offside/app-core/boardText';
  import { POS_GROUPS, FILTER_DETAILS_OF, DETAIL_LABEL } from '@offside/contracts/positions';
  import { getRetiredNumbersOfClub, getRetiredNumbersPage, getRetiredNumbersSummary } from '@offside/app-core/api/client';
  import { POS } from '@offside/game/data';
  import { loadHOF } from '@offside/game/hof-store';
  import ClubMark from './ClubMark.svelte';
  import Laurel from './Laurel.svelte';
  import { seasonNow } from './seasonNow.svelte.js';
  import { playerName } from '@offside/app-core/format';
  import { openPublicLegendById } from './legend.js';
  import { rnStyle } from '@offside/app-core/rnStyle';
  import RnFrame from './RnFrame.svelte';
  import { rnByLeague, rnClubName, rnDay as day, rnFreeNumbers, rnLeagueName } from '@offside/app-core/retiredWall';

  import { hofRnText as L } from '@offside/app-core/i18n/ko/hofRn';
  import { seasonLabel, teamSeasonLabel } from '@offside/app-core/seasonName';
  import ResultState from './ResultState.svelte';
  type Item = RetiredNumbersResponse['items'][number];
  type Wall = NonNullable<RetiredNumbersSummary['wall']>[number];

  const clock = seasonNow();
  const now = $derived(clock.now);
  const seasons = [PRESEASON, ...SERVICE_SEASONS];
  const season = $derived(view.season ?? displaySeasonAt(now));
  const selectedSeason = $derived(seasonById(season));
  const upcoming = $derived(selectedSeason && selectedSeason.startsAt > now ? selectedSeason : undefined);

  // 요약은 60초 메모라 첫 화면으로 돌아와도 요청이 다시 나가지 않는다.
  let summary = $state<RetiredNumbersSummary | null>(null);
  let items = $state<Item[] | null>(null);
  let next = $state<number | null>(null);
  let clubWallRaw = $state<Wall[] | null>(null);
  let more = $state(false);
  let failed = $state(false);
  let listFailed = $state(false);

  $effect(() => {
    if(section!=='clubs')return;
    const se = season;
    summary = null;
    failed = false;
    if (upcoming) return;
    void getRetiredNumbersSummary(se).then((r) => {
      if (se !== season) return; // 더 늦게 고른 시즌의 응답만 쓴다.
      if (r.ok) summary = r.data;
      else failed = true;
    });
  });
  // 구단 화면·최신순 화면의 결번 타일.
  $effect(() => {
    const key = `${season}|${view.screen}|${view.clubId}`;
    if(section!=='clubs')return;
    const se = season;
    const club = view.clubId;
    items = null;
    next = null;
    clubWallRaw = null;
    listFailed = false;
    if (upcoming || view.screen === 'home') return;
    const req = view.screen === 'club' && club ? getRetiredNumbersOfClub(se, club) : getRetiredNumbersPage(se, 0);
    void req.then((r) => {
      if (key !== `${season}|${view.screen}|${view.clubId}`) return;
      if (!r.ok) return void (listFailed = true);
      items = r.data.items;
      next = r.data.next ?? null;
      clubWallRaw = r.data.wall ?? null;
    });
  });
  async function loadMore() {
    if (next === null || more) return;
    if(section!=='clubs')return;
    const se = season;
    more = true;
    const r = await getRetiredNumbersPage(se, next);
    more = false;
    if (se !== season || view.screen !== 'recent' || !r.ok) return;
    items = [...(items ?? []), ...r.data.items];
    next = r.data.next ?? null;
  }

  const myIds = new Set(loadHOF().map((h) => h.id).filter(Boolean));
  // 구단 화면 머리(이름·결번 수)는 받은 목록에서 — 서버가 그 구단 결번을 모두 준다.
  const pickedClub = $derived(items?.[0] && view.screen === 'club' ? { clubId: items[0].clubId, club: items[0].club, count: items.length } : undefined);
  const free = $derived(rnFreeNumbers(items ?? []));
  const shown = $derived((items ?? []).filter((it) => (!view.pos || it.pos === view.pos) && (!view.dpos || it.dpos === view.dpos)));
  const leagues = $derived(rnByLeague(summary?.clubs ?? []));
  // T-11-121 명예의 벽은 요약에 다 실려 온다 — 구단 화면은 그중 그 구단 몫만.
  const wall = $derived(summary?.wall ?? []);
  // T-11-234 구단 화면은 구단 응답의 명예의 벽(요약은 최근 몇백 명까지라 잘린다). 옛 캐시 응답이면 요약에서 고른다.
  const clubWall = $derived((clubWallRaw ?? wall.filter((w) => w.clubId === view.clubId)).filter((w) => (!view.pos || w.pos === view.pos) && (!view.dpos || w.dpos === view.dpos)));

  function pickSeason(id: number) {
    view.season = id;
    goHome();
  }
  function goHome() {
    view.screen = 'home';
    view.clubId = null;
    view.pos = null;
    view.dpos = null;
  }
  async function openClub(clubId: string) {
    view.screen = 'club';
    view.clubId = clubId;
    view.pos = null;
    view.dpos = null;
    await tick();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
</script>

{#snippet tile(it: Item, withClub: boolean)}
  <button class="rn-tile" style={rnStyle(it.clubId)} data-rn-tile={it.seq} onclick={() => void openPublicLegendById(it.careerId)}>
    <RnFrame class="rn-tile-frame" clubId={it.clubId} number={it.number} /><span class="sr-only">{it.number}</span>
    <b class="rn-tile-name">{playerName(it.name, it.pos, it.number)}</b>
    {#if withClub || !view.pos}
      <span class="muted fs-xs">
        {#if withClub}<ClubMark name={it.club} id={it.clubId} size={14} /> {rnClubName(it)}{:else}{POS[it.pos].label}{/if}
      </span>
    {/if}
    <span class="muted fs-xs num">{L.tileSeq({ seq: it.seq, day: day(it.grantedAt) })}</span>
    {#if myIds.has(it.careerId)}<span class="pill rn-tile-mine">{L.mine}</span>{/if}
  </button>
{/snippet}

{#snippet plaques(list: Wall[], withClub: boolean)}
  <div class="rn-plaques">
    {#each list as w (w.careerId)}
      {@const name = playerName(w.name, w.pos, w.number)}
      <button class="rn-plaque medal brass" style={rnStyle(w.clubId)} data-rn-wall-of-honor={w.careerId} aria-label={L.wallLabel({ name, club: rnClubName(w), number: w.number, day: day(w.grantedAt) })} onclick={() => void openPublicLegendById(w.careerId)}>
        <span class="rn-plaque-medal" aria-hidden="true"><Laurel /><b class="num">{w.number}</b></span>
        <span class="rn-plaque-body">
          <span class="rn-plaque-top"><b class="rn-tile-name">{name}</b><span class="muted fs-xs num">{day(w.grantedAt)}</span></span>
          {#if withClub}<span class="muted fs-xs"><ClubMark name={w.club} id={w.clubId} size={14} /> {rnClubName(w)}</span>{/if}
        </span>
        {#if myIds.has(w.careerId)}<span class="pill rn-plaque-mine">{L.mine}</span>{/if}
      </button>
    {/each}
  </div>
{/snippet}

{#snippet clubRow(c: RetiredNumbersSummary['clubs'][number], withLeague: boolean)}
  <button class="rn-club-row" data-rn-club={c.clubId} onclick={() => openClub(c.clubId)}>
    <ClubMark name={c.club} id={c.clubId} size={22} />
    <b>{rnClubName(c)}</b>
    {#if withLeague}<span class="muted fs-xs">{rnLeagueName(c.clubId)}</span>{/if}
    <span class="num rn-club-count">{c.count}</span>
    <span class="rn-club-go" aria-hidden="true">›</span>
  </button>
{/snippet}

<section class="card" data-rn-wall data-rn-screen={view.screen}>
  <div class="rn-tabs">
    {#each rnSections() as tab (tab.key)}
      <button class="btn" class:btn-primary={section===tab.key} aria-pressed={section===tab.key} onclick={()=>section=tab.key}>{tab.label}</button>
    {/each}
  </div>
  {#if section!=='clubs'}
   {#key section}<OwnerLegends mine={section==='mine'} {now}/>{/key}
  {:else}
  <div class="hof-toolbar">
    <SeasonSelect caption={L.season} label={L.seasonAria} value={season} {seasons} onpick={(v) => pickSeason(Number(v))} data-rn-season-select />
  </div>

  {#if upcoming || view.screen === 'home'}
    <p class="muted fs-sm rn-wall-lead">{L.lead}</p>
  {/if}
  {#if upcoming}
    <div class="empty hof-season-note" data-rn-upcoming><b>{L.opens({ name: seasonLabel(upcoming.id, upcoming.name), when: kstMonthDayHour(upcoming.startsAt) })}</b></div>
  {:else if failed || (view.screen !== 'home' && listFailed)}
    <ResultState variant="error" title={L.loadFailed} compact />
  {:else if view.screen === 'home'}
    {#if summary === null}
      <Skeleton rows={5} />
    {:else if summary.total}
      <div class="rn-wall-sum">
        <div><b class="num">{summary.total}</b><small>{L.sumRetired}</small></div>
        <div><b class="num">{summary.clubs.length}</b><small>{L.sumClubs}</small></div>
        <div><b class="num">{day(summary.recent[0]!.grantedAt)}</b><small>{L.sumRecent}</small></div>
      </div>
      <div class="rn-sec-head">
        <h2>{L.recentTitle}</h2>
        <button class="link-btn" data-rn-recent-all onclick={() => (view.screen = 'recent')}>{L.seeAll}</button>
      </div>
      <div class="rn-tiles">
        {#each summary.recent as it (it.seq)}{@render tile(it, true)}{/each}
      </div>
      {#if wall.length}
        <!-- T-11-193 명판이 수백 개라 구단 목록이 한참 아래로 밀려 접어 둔다. -->
        <div class="rn-sec-head" data-rn-wall-section>
          <h2>{L.wallTitle} <span class="num rn-club-count">{summary?.wallTotal ?? wall.length}</span></h2>
          <button class="link-btn" data-rn-wall-toggle aria-expanded={view.wallOpen} onclick={() => (view.wallOpen = !view.wallOpen)}>{view.wallOpen ? L.wallClose : L.wallOpen}</button>
        </div>
        {#if view.wallOpen}
          <p class="muted fs-xs rn-plaque-lead">{L.wallLead}</p>
          {@render plaques(wall, true)}
        {/if}
      {/if}
      <div class="rn-sec-head">
        <h2>{L.clubsTitle}</h2>
      </div>
      {#each leagues as g (g.league)}
        <p class="rn-league-head" data-rn-league={g.league}><span>{tn(g.league)}</span> <span class="num">{g.count}</span></p>
        <div class="rn-club-list">
          {#each g.clubs as c (c.clubId)}{@render clubRow(c, false)}{/each}
        </div>
      {/each}
    {:else}
      <ResultState body={L.empty({ season: teamSeasonLabel(season) })} compact />
    {/if}
  {:else}
    <button class="link-btn rn-back" data-rn-back onclick={goHome}>{L.backWeb}</button>
    {#if view.screen === 'club'}
      <div class="rn-club-head rn-club-title">
        {#if pickedClub}
          <ClubMark name={pickedClub.club} id={pickedClub.clubId} size={28} />
          <b>{rnClubName(pickedClub)}</b>
          <span class="muted fs-xs">{rnLeagueName(pickedClub.clubId)}</span>
          <span class="num rn-club-count">{pickedClub.count}</span>
        {/if}
      </div>
      {#if items !== null && !listFailed}
        <!-- T-11-356 이 구단에서 아직 결번되지 않은 번호. 받은 결번 목록에서 센다(따로 묻지 않는다). -->
        <div class="rn-free" data-rn-free={free.length}>
          <h2 class="rn-recent-title">{L.freeTitle({ n: free.length })}</h2>
          <p class="muted fs-xs">{free.length ? L.freeLead : L.freeNone}</p>
          {#if free.length}
            <ul class="rn-free-list" aria-label={L.freeLabel({ n: free.length })}>
              {#each free as n (n)}<li class="num">{n}</li>{/each}
            </ul>
          {/if}
        </div>
      {/if}
      <div class="hof-sorts" role="group" aria-label={L.positionLabel}>
        <button class="hof-sort" aria-pressed={view.pos === null} data-rn-pos="all" onclick={() => { view.pos = null; view.dpos = null; }}>{L.all}</button>
        {#each POS_GROUPS as pos (pos)}<button class="hof-sort" aria-pressed={view.pos === pos} data-rn-pos={pos} onclick={() => { view.pos = pos; view.dpos = null; }}>{POS[pos].label}</button>{/each}
      </div>
      {#if season > 0 && view.pos && FILTER_DETAILS_OF[view.pos].length > 1}
        <p class="hof-filter-label">{H.detailPositionGroup}</p>
        <div class="seg hof-pos" role="group" aria-label={H.detailPositionGroup}>
          <button class="hof-sort" data-rn-dpos="all" aria-pressed={view.dpos === null} onclick={() => (view.dpos = null)}>{L.all}</button>
          {#each FILTER_DETAILS_OF[view.pos] as dp (dp)}
            <button class="hof-sort" data-rn-dpos={dp} aria-label={tn(DETAIL_LABEL[dp])} aria-pressed={view.dpos === dp} onclick={() => (view.dpos = dp)}>{dp}</button>
          {/each}
        </div>
      {/if}
    {:else}
      <h2 class="rn-recent-title">{L.recentAll}</h2>
    {/if}
    {#if items === null}
      <Skeleton rows={5} />
    {:else if shown.length}
      <div class="rn-tiles">
        {#each shown as it (it.seq)}{@render tile(it, view.screen === 'recent')}{/each}
      </div>
      {#if view.screen === 'recent' && next !== null}
        <button class="btn btn-block rn-more" data-rn-more disabled={more} onclick={() => void loadMore()}>{more ? L.loading : L.more}</button>
      {/if}
    {:else}
      <p class="empty">{L.noMatchWeb}</p>
    {/if}
    {#if view.screen === 'club' && clubWall.length}
      <h2 class="rn-recent-title" data-rn-club-wall>{L.wallClubTitle}</h2>
      {@render plaques(clubWall, false)}
    {/if}
  {/if}
{/if}
</section>
<style>
 .rn-tabs{display:flex;gap:8px;margin-bottom:12px}
 .rn-tabs button{flex:1 1 auto;min-width:0;white-space:normal;min-height:44px;padding:6px;font-size:var(--fs-body2)}
</style>
