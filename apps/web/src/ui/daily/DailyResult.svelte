<script lang="ts">
  // T-11-865 오늘의 커리어 결과. 은퇴하면 이 기기에 굳힌 결과(레전드 점수 · 요약)를 바로 그리고, 서버에 올린 뒤 임시 순위를 붙인다.
  // 올리지 못했으면 다시 시도할 수 있다(서버는 처음 받은 결과만 쓴다). 이 기기에 결과가 없으면(다른 기기에서 뛴 경우) 서버 결과만 보인다.
  import type { DailyMeResponse } from '@offside/contracts';
  import { dailyDayOf } from '@offside/contracts/daily-challenge';
  import { fetchDailyMe } from '@offside/app-core/api/daily';
  import {trackFunnel} from '../../analytics/index.js';
  import { uploadDailyResult } from '@offside/app-core/dailyRun';
  import { loadDaily, type DailySaved } from '@offside/app-core/dailyStore';
  import { hasKey } from '@offside/game/storage';
  import { dailyDateLabel, dailyMeView, dailyRankShare, dailyResultView } from '@offside/app-core/dailyView';
  import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
  import Topbar from '../Topbar.svelte';
  import Skeleton from '../Skeleton.svelte';
  import DailyShare from './DailyShare.svelte';
  import { goHome } from '../nav.js';
  import { openDailyBoard } from './dailyNav.js';

  const first = loadDaily();
  let saved = $state<DailySaved | null>(first);
  let me = $state<DailyMeResponse | null>(first?.me ?? null);
  let status = $state<'uploading' | 'ready' | 'failed' | 'late'>('uploading');

  async function upload() {
    status = 'uploading';
    const local = loadDaily();
    if (local?.status === 'done' && local.result) {
      const r = await uploadDailyResult();
      if (!local.me) trackFunnel({kind:'daily', action:r.ok?'submitted':r.error.reason==='DAILY_LATE'?'submit_late':'submit_failed'});
      saved = r.saved;
      if (r.ok) {
        me = r.me;
        status = 'ready';
        // 이미 올린 결과면 지금 순위 · 확정 표식 · 연속 참여를 한 번 새로 받는다(1분 메모).
        if (first?.me) {
          const f = await fetchDailyMe(r.saved?.challenge.day ?? first.challenge.day);
          if (f.ok) me = f.data;
        }
      } else status = r.error.reason === 'DAILY_LATE' ? 'late' : 'failed';
      return;
    }
    // 이 기기에 결과가 없다: 서버에 남은 오늘 결과만 보인다.
    const r = await fetchDailyMe(dailyDayOf(new Date().toISOString()));
    if (r.ok) {
      me = r.data;
      status = 'ready';
    } else status = 'failed';
  }
  $effect(() => void upload());

  const view = $derived(
    saved?.result ? dailyResultView(saved.result, me) : me?.score != null ? { score: me.score.toLocaleString(), ...dailyMeView(me), stats: [] } : null,
  );
  const share = $derived(dailyRankShare(me));
  const day = $derived(saved?.challenge.day ?? me?.day ?? null);
</script>

<div class="wrap" data-daily-result>
  <Topbar />
  <section class="card stack">
    {#if day}<div class="eyebrow">{L.eyebrow({ date: dailyDateLabel(day) })}</div>{/if}
    <h1 class="daily-title">{L.resultTitle}</h1>
    {#if view}
      <div class="daily-score">
        <span class="fs-sm">{L.score}</span>
        <b class="num" data-daily-score>{view.score}</b>
      </div>
      {#if view.mark}<p class="daily-mark" data-daily-mark>{view.mark}</p>{/if}
      {#if view.rank}
        <div class="rank-line"><b class="num" data-daily-rank>{view.rank}</b>{#if share}<strong class="pill good" data-rank-share>{share}</strong>{/if}</div>
      {/if}
      {#if view.rankNote}<p class="muted fs-sm">{view.rankNote}</p>{/if}
      {#if view.streak}<p class="muted fs-sm num" data-daily-streak>{view.streak}</p>{/if}
      {#if view.stats.length}
        <dl class="daily-stats">
          {#each view.stats as s (s.label)}<div><dt class="muted fs-sm">{s.label}</dt><dd class="num">{s.value}</dd></div>{/each}
        </dl>
      {/if}
    {:else if status === 'uploading'}
      <!-- 이 기기에 결과가 없어 서버 결과를 기다린다. -->
      <Skeleton rows={3} />
    {/if}
    {#if status === 'uploading' && view}
      <p class="muted fs-sm" role="status">{L.uploading}</p>
    {:else if status === 'failed'}
      <div class="row" style="gap:8px;align-items:center">
        <p class="muted fs-sm" style="margin:0">{L.uploadFailed}</p>
        <button class="icon-btn" data-act="daily-retry" onclick={upload}>{L.retry}</button>
      </div>
    {:else if status === 'late'}
      <p class="muted fs-sm">{L.late}</p>
    {/if}
    {#if day && me}<button class="btn btn-block" data-act="daily-board" onclick={openDailyBoard}>{L.boardOpen}</button>{/if}
    {#if saved?.result}<DailyShare challenge={saved.challenge} result={saved.result} {me} />{/if}
    <p class="muted fs-sm">{L.tomorrow}</p>
    <button class="btn btn-accent btn-block" data-act="daily-back-career" onclick={goHome}>{hasKey('ft_save') ? L.back : L.homeOnly}</button>
  </section>
</div>

<style>
  .daily-title {
    margin: 0;
  }
  .rank-line {display:flex;align-items:center;flex-wrap:wrap;gap:8px;}
  .daily-score {
    background:var(--pitch);
    color:var(--on-pitch,white);
    border-radius:var(--radius-md);
    padding:16px;
    display: grid;
    gap: 2px;
  }
  .daily-score b {
    font-size: 2rem;
  }
  .daily-mark {
    margin: 0;
    font-weight: 700;
    color: var(--accent);
  }
  .daily-stats {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(90px, 1fr));
    gap: 8px;
    margin: 0;
  }
  .daily-stats dd {
    margin: 0;
    font-weight: 700;
  }
</style>
