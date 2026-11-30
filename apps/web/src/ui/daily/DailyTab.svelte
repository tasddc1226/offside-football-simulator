<script lang="ts">
  // T-11-865c 기록실 데일리 탭. 오늘의 커리어가 열려 있으면 '같은 선수'(오늘의 커리어 순위) · '자유 커리어'(오늘의 랭킹, T-11-723)
  // 두 칸으로 나눈다. 닫혀 있으면(dailyOpen 0) 칸 없이 오늘의 랭킹 그대로다. today는 홈 칸과 같은 메모(1분)를 쓴다.
  import type { DailyTodayResponse } from '@offside/contracts';
  import { fetchDailyToday } from '@offside/app-core/api/daily';
  import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
  import DailyRank from '../DailyRank.svelte';
  import { appState, type DailySeg } from '../state.svelte.js';
  import DailySame from './DailySame.svelte';

  // undefined = 아직 모름, null = 못 받음(닫힌 것처럼 그린다).
  let t = $state<DailyTodayResponse | null | undefined>(undefined);
  $effect(() => {
    void fetchDailyToday().then((r) => (t = r.ok ? r.data : null));
  });
  const seg = $derived<DailySeg>(appState.hof.dailySeg ?? 'same');
  const pick = (s: DailySeg) => (appState.hof = { ...appState.hof, dailySeg: s });
</script>

{#if t === undefined}
  <!-- today를 받기 전에는 아무것도 그리지 않는다(대개 홈에서 받은 메모라 바로 온다). -->
{:else if t?.open}
  <div class="stack" style="gap:12px" data-daily-tab>
    <div class="seg two" role="group" aria-label={L.segLabel}>
      <button class="opt" aria-pressed={seg === 'same'} data-daily-seg="same" onclick={() => pick('same')}>{L.segSame}</button>
      <button class="opt" aria-pressed={seg === 'free'} data-daily-seg="free" onclick={() => pick('free')}>{L.segFree}</button>
    </div>
    <p class="muted fs-sm dt-lead" data-daily-seg-lead>{seg === 'same' ? L.segSameLead : L.segFreeLead}</p>
    {#if seg === 'same'}<DailySame today={t} />{:else}<DailyRank />{/if}
  </div>
{:else}
  <DailyRank />
{/if}

<style>
  .dt-lead {
    margin: 0;
  }
</style>
