<script lang="ts">
  // 은퇴 리포트의 엔딩 이름과 한 문장(등급 배지 아래). LegendReport가 따로 불러온다 — 엔딩 표와 문구가 커서 첫 화면
  // 번들에 넣지 않는다. 못 불러오면 아무것도 그리지 않고 리포트는 그대로 뜬다.
  import { countSeenEndings, endingOf, loadEndings } from '@offside/app-core/careerEnding';
  import { legendText as L } from '@offside/app-core/i18n/ko/legend';
  import type { LegendView } from './state.svelte.js';

  // fresh: 방금 은퇴한 화면 — 지금까지 본 엔딩 수를 함께 보여 준다.
  const { v, fresh, playing }: { v: LegendView; fresh: boolean; playing: boolean } = $props();
  let ready = $state(false);
  void loadEndings().then((pick) => (ready = !!pick));
  const e = $derived(ready ? endingOf(v) : null);
  const seen = $derived(ready && fresh ? countSeenEndings() : 0);
</script>

{#if e}
  <div class="ending" class:in={playing} data-legend-ending={e.id ?? 'none'}>
    {#if e.name}<h2>{e.name}</h2>{/if}
    <p>{e.line}</p>
    {#if seen}<small data-endings-seen>{L.endingsSeen({ n: seen })}</small>{/if}
  </div>
{/if}

<style>
  .ending {
    max-width: 34ch;
    margin: 14px auto 6px;
    text-align: center;
    word-break: normal;
  }
  h2 {
    margin: 0;
    font-size: var(--fs-title2);
    line-height: 1.35;
    color: var(--film-gold);
    text-wrap: balance;
  }
  p {
    margin: 6px 0 0;
    font-size: var(--fs-body2);
    line-height: 1.6;
    color: var(--film-ink);
    text-wrap: balance;
  }
  :global(:lang(ko)) .ending {
    word-break: keep-all;
  }
  small {
    display: block;
    margin-top: 6px;
    font-size: var(--fs-caption);
    color: var(--film-muted);
  }
  .in {
    animation: ending-in 0.6s ease both 1.7s;
  }
  @keyframes ending-in {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .in {
      animation: none;
    }
  }
</style>
