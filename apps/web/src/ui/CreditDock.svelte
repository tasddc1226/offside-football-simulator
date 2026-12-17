<script lang="ts">
  // 크레딧 화면 아래에 떠 있는 '← 이전으로' · 커리어 재생(은퇴 선수 상세 · 감독 엔딩 크레딧 T-11-971).
  import { motionOK } from './motion.js';
  import { rollCredits } from './creditRoll.js';
  import { retiredText as L } from '@offside/app-core/i18n/ko/retired';
  import { shellMoreText } from '@offside/app-core/i18n/ko/shellMore';

  /** root: 크레딧을 담은 화면(마지막 휘슬 자리를 잰다). play: 보여 줄 크레딧이 있을 때만 재생 버튼을 둔다. */
  const { root, play, onback }: { root: HTMLElement | undefined; play: boolean; onback: () => void } = $props();

  // T-10-129 커리어 재생: 누르면 크레딧처럼 흘러가고, 다시 누르거나 화면을 만지면 멈춘다. 감속 모션이면 버튼이 없다.
  let rolling = $state(false);
  let stopRoll: (() => void) | null = null;
  function toggleRoll() {
    if (stopRoll) return stopRoll();
    if (!root) return;
    rolling = true;
    stopRoll = rollCredits(root, () => {
      rolling = false;
      stopRoll = null;
    });
  }
  $effect(() => () => stopRoll?.());
</script>

{#if motionOK && play}
  <button class="career-play" class:on={rolling} data-act="career-play" aria-pressed={rolling} onclick={toggleRoll}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {#if rolling}<path d="M8 6h3v12H8zM13 6h3v12h-3z" />{:else}<path d="M8 5.5v13l10.5-6.5z" />{/if}
    </svg>
    {rolling ? L.stop : L.play}
  </button>
{/if}
<button class="legend-back" data-act="legend-back" onclick={onback}>{shellMoreText.back}</button>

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
