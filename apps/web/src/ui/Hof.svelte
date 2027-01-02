<script lang="ts">
  // 기록실(하단 메뉴) — 명예의 전당 전체 보기(100명씩 페이지)와 영구결번(T-10-076), 라이브 랭킹(팀 랭킹, T-10-092)을
  // 탭으로 오간다. T-11-028 구단주 랭킹(구단주 시즌 업적 점수)을 더했다. T-11-463 시즌 BEST 11. T-11-723 오늘의 랭킹. T-11-865c 데일리 탭은 오늘의 커리어(같은 선수)와 오늘의 랭킹(자유 커리어) 두 칸.
  import { go } from './nav.js';
  import { firstsText } from '@offside/app-core/i18n/ko/firsts';
  import HallOfFame from './HallOfFame.svelte';
  import RetiredWall from './RetiredWall.svelte';
  import AchievementRanking from './team/AchievementRanking.svelte';
  import TeamRanking from './team/TeamRanking.svelte';
  import Topbar from './Topbar.svelte';
  import { shellText as S } from '@offside/app-core/i18n/ko/shell';
  import { appState, type HofTab } from './state.svelte.js';
  import { hofText as L } from '@offside/app-core/i18n/ko/hof';
  import { best11Text as B } from '@offside/app-core/i18n/ko/best11';
  import Best11 from './Best11.svelte';
  import Tabs from './Tabs.svelte';

  // 문구는 그릴 때 읽어야 해서(언어 등록 뒤) 함수로 둔다.
  const tabs = (): Record<HofTab, string> => ({
    legends: L.tabLegends,
    daily: L.tabDaily,
    best11: B.tab,
    rn: L.tabRn,
    teams: L.tabTeams,
    ach: L.tabAch,
  });

</script>

<div class="wrap">
  <Topbar title={S.navHof} />
  <Tabs
    tabs={Object.entries(tabs()).map(([key, label]) => ({ key: key as HofTab, label }))}
    value={appState.hof.tab}
    label={L.tabsLabel}
    onpick={(k) => (appState.hof.tab = k)}
    data="hof-tab"
    idPrefix="hof-tab"
    panelId="hof-tab-panel"
  />
  <div id="hof-tab-panel" role="tabpanel" aria-labelledby="hof-tab-{appState.hof.tab}" tabindex="0">
    {#if appState.hof.tab === 'rn'}
      <RetiredWall />
    {:else if appState.hof.tab === 'daily'}
      {#await import('./daily/DailyTab.svelte') then { default: DailyTab }}<DailyTab />{/await}
    {:else if appState.hof.tab === 'best11'}
      <Best11 />
    {:else if appState.hof.tab === 'teams'}
      <TeamRanking />
    {:else if appState.hof.tab === 'ach'}
      <AchievementRanking />
    {:else}
      <div class="record-links">
        <b>{L.playerRanks}</b>
        <button class="btn" data-act="hof-mine" onclick={() => { appState.playersView = 'records'; go('players'); }}>{L.myRecords}</button>
        <button class="btn" data-act="hof-firsts" onclick={() => go('firsts')}>{firstsText.title}</button>
      </div>
      <HallOfFame />
    {/if}
  </div>
</div>

<style>
  .record-links {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0;}
  .record-links b {grid-column:1/-1;}
  .record-links button {min-height:44px;white-space:normal;overflow-wrap:anywhere;}
</style>
