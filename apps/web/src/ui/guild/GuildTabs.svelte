<script lang="ts" generics="K extends string">
  // T-11-860 길드 화면 탭(찾기 · 만들기 / 채팅 · 길드원 · 정보). 기록실 탭(Hof.svelte)과 같은 tablist 줄 — 화살표 · Home · End로 옮긴다.
  // 정렬 · 필터는 칩(hof-sort)으로 따로 둔다. badge가 있으면 숫자 배지를 붙인다(가입 신청 수).
  let { tabs, value, label, onpick }: {
    tabs: readonly { key: K; label: string; badge?: number; badgeLabel?: string }[];
    value: K;
    label: string;
    onpick: (k: K) => void;
  } = $props();

  let bar: HTMLDivElement | undefined = $state();
  function onKey(e: KeyboardEvent, i: number) {
    let next: number;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    onpick(tabs[next]!.key);
    bar?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }
</script>

<div class="hof-tabs guild-tabs" role="tablist" aria-label={label} bind:this={bar} style:grid-template-columns={`repeat(${tabs.length}, minmax(0, 1fr))`}>
  {#each tabs as t, i (t.key)}
    <button type="button" role="tab" aria-selected={value === t.key} tabindex={value === t.key ? 0 : -1} data-guild-tab={t.key} onclick={() => onpick(t.key)} onkeydown={(e) => onKey(e, i)}>
      {t.label}{#if t.badge}<span class="guild-tab-badge num" data-guild-tab-badge>{t.badge}<span class="sr-only">{t.badgeLabel ?? ''}</span></span>{/if}
    </button>
  {/each}
</div>

<style>
  .guild-tabs {margin-bottom:0;}
  .guild-tab-badge {display:inline-grid;place-items:center;min-width:18px;height:18px;margin-left:4px;padding:0 5px;border-radius:9px;background:color-mix(in srgb, var(--bad) 78%, #000);color:#fff;font-size:11px;font-weight:700;vertical-align:1px;}
</style>
