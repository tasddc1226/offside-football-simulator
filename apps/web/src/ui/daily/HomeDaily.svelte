<script lang="ts">
  // T-11-865 홈 '오늘의 커리어' 칸. 열려 있을 때만 보인다(밸런스 dailyOpen). 홈을 열 때 today를 부른다(1분 메모 · 엣지 캐시).
  // 그날 선수는 소개 화면에서 보인다(홈 칸은 선수를 만드는 엔진을 불러오지 않는다).
  import type { DailyTodayResponse } from '@offside/contracts';
  import { fetchDailyToday } from '@offside/app-core/api/daily';
  import { dailyStateFor, pruneDaily } from '@offside/app-core/dailyStore';
  import { dailyLeftText } from '@offside/app-core/dailyClock';
  import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
  import { openDailyBoard } from './dailyNav.js';

  // 지난날 판(받는 시간이 지난 것)은 홈을 열 때 지운다.
  pruneDaily();
  let t = $state<DailyTodayResponse | null>(null);
  $effect(() => {
    void fetchDailyToday().then((r) => (t = r.ok ? r.data : null));
  });
  const local = $derived(t ? dailyStateFor(t.day) : 'none');
</script>

{#if t?.open}
  <button class="card" style="display:grid;gap:4px;width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer" data-act="home-daily" onclick={openDailyBoard}>
    <span class="row" style="justify-content:space-between;gap:8px">
      <b>{L.title}</b>
      {#if local !== 'none'}<span class="pill fs-sm">{local === 'playing' ? L.resume : L.seeResult}</span>{/if}
      <span class="muted fs-sm num">{L.left({ t: dailyLeftText(t.endsAt) })}</span>
    </span>
    <span class="muted fs-sm">{t.challenge ? L.players({ n: t.players.toLocaleString() }) : L.preparing}</span>
  </button>
{/if}

