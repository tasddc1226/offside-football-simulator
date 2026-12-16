<script lang="ts">
  // T-10-005 은퇴 선수 상세 — 명예의 전당 · 구단주의 내 선수에서 언제든 다시 들어온다.
  import { appState } from './state.svelte.js';
  import { go } from './nav.js';
  import { goBack } from './history.svelte.js';
  import { shellMoreText } from '@offside/app-core/i18n/ko/shellMore';
  import Topbar from './Topbar.svelte';
  import LegendReport from './LegendReport.svelte';
  import OwnHofCards from './OwnHofCards.svelte';
  import ShareBar from './ShareBar.svelte';
  import NameReport from './NameReport.svelte';
  import NameReports from './NameReports.svelte';
  import { motionOK } from './motion.js';
  import { rollCredits } from './creditRoll.js';
  import { retiredText as L } from '@offside/app-core/i18n/ko/retired';

  const v = $derived(appState.legend);
  let root: HTMLDivElement;

  // T-10-129 커리어 재생: 누르면 크레딧처럼 흘러가고, 다시 누르거나 화면을 만지면 멈춘다. 감속 모션이면 버튼이 없다.
  let rolling = $state(false);
  let stopRoll: (() => void) | null = null;
  function toggleRoll() {
    if (stopRoll) return stopRoll();
    rolling = true;
    stopRoll = rollCredits(root, () => {
      rolling = false;
      stopRoll = null;
    });
  }
  $effect(() => () => stopRoll?.());
</script>

<div class="wrap" bind:this={root}>
  <Topbar />
  {#if v?.shareId}
    <ShareBar inline id={v.shareId} home={false} />
  {/if}
  {#if v}
    <LegendReport {v} />
    {#if v.own?.id}<OwnHofCards {v} />{/if}
    {#if v.reportId}<NameReports><NameReport kind="career" id={v.reportId} name={v.name} /></NameReports>{/if}
  {/if}
  {#if motionOK && v}
    <button class="career-play" class:on={rolling} data-act="career-play" aria-pressed={rolling} onclick={toggleRoll}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {#if rolling}<path d="M8 6h3v12H8zM13 6h3v12h-3z" />{:else}<path d="M8 5.5v13l10.5-6.5z" />{/if}
      </svg>
      {rolling ? L.stop : L.play}
    </button>
  {/if}
  <button class="legend-back" data-act="legend-back" onclick={() => goBack(() => go(appState.legendBack))}>{shellMoreText.back}</button>
</div>

<style>
  /* T-11-968 커리어 재생과 같은 줄 왼쪽에 띄운다. 본문 높이를 줄이지 않는다. */
  .legend-back {
    position: fixed;
    bottom: calc(var(--tabbar-h) + var(--safe-b) + 12px);
    left: max(var(--pad-l, 16px), calc(50% - 240px + 16px));
    z-index: 6;
    min-height: 40px;
    padding: 8px 16px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line);
    background: color-mix(in srgb, var(--bg) 94%, transparent);
    color: var(--ink);
    font-weight: 700;
    font-size: var(--fs-body2);
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.35);
  }
  .career-play {
    position: fixed;
    bottom: calc(var(--tabbar-h) + var(--safe-b) + 12px);
    right: max(var(--pad-r, 16px), calc(50% - 240px + 16px));
    z-index: 6;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 8px 16px 8px 12px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--accent);
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 700;
    font-size: var(--fs-body2);
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.35);
  }
  .career-play.on {
    background: color-mix(in srgb, var(--bg) 88%, transparent);
    color: var(--ink);
    border-color: var(--line);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
  }
  .career-play svg {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }
</style>
