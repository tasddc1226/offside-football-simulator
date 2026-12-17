<script lang="ts">
  // T-11-865 홈 '오늘의 커리어' 칸. 열려 있을 때만 보인다(밸런스 dailyOpen). 홈을 열 때 today를 부른다(1분 메모 · 엣지 캐시).
  // T-11-970 히어로 바로 아래에 두고, 누르면 순위표를 거치지 않고 소개(진행 중이면 그 판, 끝냈으면 결과)로 간다. 포지션은 시드에서
  // 가볍게 뽑는다(daily-pos) — 홈 칸은 선수를 만드는 엔진을 불러오지 않는다.
  import type { DailyTodayResponse } from '@offside/contracts';
  import { fetchDailyToday } from '@offside/app-core/api/daily';
  import { dailyStateFor, pruneDaily } from '@offside/app-core/dailyStore';
  import { dailyTileOff, rememberDailyTile } from '@offside/app-core/dailyTileOff';
  import { dailyLeftText, dailyTileText } from '@offside/app-core/dailyClock';
  import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
  import { trackFunnel } from '../../analytics/index.js';
  import Skeleton from '../Skeleton.svelte';
  import { go } from '../nav.js';
  import { openDailyTile } from './dailyNav.js';

  // 지난날 판(받는 시간이 지난 것)은 홈을 열 때 지운다.
  pruneDaily();
  // undefined = 아직 모름(같은 높이의 뼈대를 둔다 — 히어로 바로 아래라 늦게 들어오면 홈 전체가 밀린다). null = 불러오지 못함: 잡아 둔
  // 자리에 안내를 보이고, 누르면 소개 화면이 다시 불러온다. 지난번에 닫혀 있었으면(off) 자리를 잡지 않는다.
  const off = dailyTileOff();
  let t = $state<DailyTodayResponse | null | undefined>(undefined);
  let busy = $state(false);
  $effect(() => {
    void fetchDailyToday().then((r) => {
      t = r.ok ? r.data : null;
      if (r.ok) rememberDailyTile(r.data.open);
    });
  });
  const local = $derived(t ? dailyStateFor(t.day) : 'none');

  async function press() {
    if (!t || busy) return;
    trackFunnel({ kind: 'daily', action: 'tile_press', state: local });
    busy = true;
    try {
      await openDailyTile(t);
    } finally {
      busy = false;
    }
  }
  /** 칸이 절반 넘게 화면에 들어왔을 때 노출로 센다. */
  function seen(el: HTMLElement) {
    const view = () => trackFunnel({ kind: 'daily', action: 'tile_view', state: local });
    if (typeof IntersectionObserver === 'undefined') return view();
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        view();
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }
</script>

{#if t === undefined}
  {#if !off}<Skeleton height={80} />{/if}
{:else if t === null}
  {#if !off}
    <button class="card home-daily" data-act="home-daily-retry" onclick={() => go('daily')}>
      <b>{L.title}</b>
      <span class="muted fs-sm">{L.loadFailed}</span>
    </button>
  {/if}
{:else if t.open}
  <button class="card home-daily" data-act="home-daily" disabled={busy} onclick={press} {@attach seen}>
    <span class="row" style="justify-content:space-between;gap:8px">
      <b>{L.title}</b>
      {#if local !== 'none'}<span class="pill fs-sm">{local === 'playing' ? L.resume : L.seeResult}</span>{/if}
      <span class="muted fs-sm num">{L.left({ t: dailyLeftText(t.endsAt) })}</span>
    </span>
    <span class="muted fs-sm" data-home-daily-line>{dailyTileText(t)}</span>
  </button>
{/if}

<style>
  .home-daily {
    display: grid;
    gap: 4px;
    width: 100%;
    /* 뼈대(80px + 위아래 여백 4px)와 같은 높이. */
    min-height: 88px;
    border: 0;
    box-sizing: border-box;
    align-content: center;
    text-align: left;
    font: inherit;
    color: inherit;
  }
  button.home-daily {
    cursor: pointer;
  }
</style>
