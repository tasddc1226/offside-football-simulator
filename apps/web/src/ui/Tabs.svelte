<script lang="ts" generics="K extends string">
  // T-11-895d 화면 안 탭 한 벌(밑줄 탭, 앱 ui/Tabs.tsx). 높이 44, 이름 body2, 고른 탭은 잉크 글자 + 2px --tab-on 밑줄.
  // 다섯 개까지는 칸을 나눠 채우고, 그보다 많으면 줄바꿈 없이 가로로 넘기고 고른 탭이 보이게 맞춘다. 화살표 · Home · End로 옮긴다.
  // activate='manual'(기본)이면 화살표는 포커스만 옮기고 Enter · Space로 고른다(탭마다 청크 · 조회가 있는 화면).
  // 'auto'는 화살표로 바로 고른다. 같은 데이터를 다르게 보는 전환은 세그먼트(.seg), 거르기 · 정렬은 칩(.hof-sort)으로 따로 둔다.
  let {
    tabs,
    value,
    label,
    onpick,
    data = 'tab',
    idPrefix,
    panelId,
    cls = '',
    activate = 'manual',
  }: {
    tabs: readonly { key: K; label: string; badge?: number; badgeLabel?: string }[];
    value: K;
    label: string;
    onpick: (k: K) => void;
    /** 탭마다 붙는 data-<data>={key}(e2e · 집계). */
    data?: string;
    /** 주면 탭 id를 `${idPrefix}-${key}`로 두고 aria-controls={panelId}를 건다. */
    idPrefix?: string;
    panelId?: string;
    cls?: string;
    activate?: 'manual' | 'auto';
  } = $props();

  let bar: HTMLDivElement | undefined = $state();
  const scroll = $derived(tabs.length > 5);
  function onKey(e: KeyboardEvent, i: number) {
    let next: number;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    if (activate === 'auto') onpick(tabs[next]!.key);
    const el = bar?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next];
    el?.focus();
    if (el) reveal(el);
  }
  // 세로 페이지 스크롤은 건드리지 않고 탭 줄만 가로로 맞춘다.
  function reveal(el: HTMLElement) {
    if (!bar || !scroll) return;
    const l = el.offsetLeft - bar.offsetLeft;
    if (l < bar.scrollLeft) bar.scrollLeft = l - 16;
    else if (l + el.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = l + el.offsetWidth - bar.clientWidth + 16;
  }
  $effect(() => {
    const i = tabs.findIndex((t) => t.key === value);
    const el = bar?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[i];
    if (el) reveal(el);
  });
</script>

<div
  class="hof-tabs {cls}"
  class:scroll
  role="tablist"
  aria-label={label}
  bind:this={bar}
  style:grid-template-columns={scroll ? undefined : `repeat(${tabs.length}, minmax(0, 1fr))`}
>
  {#each tabs as t, i (t.key)}
    <button
      type="button"
      role="tab"
      id={idPrefix ? `${idPrefix}-${t.key}` : undefined}
      aria-controls={panelId}
      aria-selected={value === t.key}
      tabindex={value === t.key ? 0 : -1}
      {...{ [`data-${data}`]: t.key }}
      onclick={() => onpick(t.key)}
      onkeydown={(e) => onKey(e, i)}
    >
      <span class="tab-label" data-label={t.label}>{t.label}</span>{#if t.badge}<span class="tab-badge num" {...{ [`data-${data}-badge`]: '' }}>{t.badge}<span class="sr-only">{t.badgeLabel ?? ''}</span></span>{/if}
    </button>
  {/each}
</div>
