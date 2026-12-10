<script lang="ts">
  // T-11-330 선수 플레이의 시트(Sheet.svelte)와 같은 모양으로 아래에서 올라오는 창. 선수 시트는 게임 진행(sheetState)에
  // 묶여 있어서, 감독 커리어처럼 화면이 직접 내용을 그리는 곳은 이 틀만 쓴다. 고르거나 다음으로 넘어가야 닫히는 창이라
  // 배경 누르기 · 끌어 내리기로 닫지 않는다. step이 바뀌면(다음 이벤트 등) 맨 위로 올리고 첫 버튼에 초점을 둔다.
  // 올라올 때만 움직인다 — 닫히는 동안 지난 단계 버튼이 남아 눌리지 않게 닫힐 때는 바로 없앤다.
  // T-11-344 onclose를 주면(채팅 사용자 창처럼 골라도 그만인 창) 배경 누르기 · Esc로 닫는다.
  // T-11-895c 닫기 규칙 한 벌: onclose가 있는 정보 · 입력 시트는 손잡이 줄 오른쪽 위에 ×를 둔다(closeX={false}면 빼고
  // 시트가 머리나 폼 버튼 줄에 따로 둔 닫기 · 뒤로를 쓴다). onclose가 없는 진행 중 결정 시트는 바깥 · Esc · ×로 닫히지 않는다.
  import type { Snippet } from 'svelte';
  import { fly } from 'svelte/transition';
  import { dur } from './motion.js';
  import { lockScroll } from './scrollLock.js';
  import { shellMoreText } from '@offside/app-core/i18n/ko/shellMore';

  let {
    label,
    step = '',
    onclose,
    closeX = true,
    closeAct,
    cls = '',
    children,
  }: {
    label: string;
    step?: string;
    onclose?: () => void;
    /** onclose가 있을 때 오른쪽 위 ×를 그릴지. 머리에 닫기 · 뒤로가 따로 있는 시트만 false. */
    closeX?: boolean;
    /** ×의 data-act(e2e · 집계). */
    closeAct?: string;
    /** .sheet에 더할 클래스(높이 고정 · 안쪽 여백 없음 등 시트별 모양). */
    cls?: string;
    children: Snippet;
  } = $props();
  let el = $state<HTMLDivElement | null>(null);
  let shown = $state(false);

  $effect(() => {
    // 다음 프레임에 붙여야 배경이 0 → 1로 서서히 나타난다(Sheet.svelte와 같다).
    const id = requestAnimationFrame(() => (shown = true));
    const unlock = lockScroll();
    return () => {
      cancelAnimationFrame(id);
      unlock();
    };
  });
  $effect(() => {
    void step;
    if (!el) return;
    el.scrollTop = 0;
    // 첫 초점은 본문 첫 버튼(주 행동). 본문에 버튼이 없을 때만 오른쪽 위 ×.
    // tabindex=-1 버튼(Tabs의 고르지 않은 탭 등 Tab 키로 닿지 않는 버튼)은 건너뛴다. 탭 줄이면 골라진 탭에 간다.
    (el.querySelector<HTMLButtonElement>('button:not(.sheet-x):not([tabindex="-1"])') ?? el.querySelector<HTMLButtonElement>('button'))?.focus({ preventScroll: true });
  });
</script>

<svelte:window onkeydown={(e) => { if (onclose && e.key === 'Escape') onclose(); }} />
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="modal" class:modal-in={shown} onclick={(e) => { if (onclose && e.target === e.currentTarget) onclose(); }}>
  <div class="sheet {cls}" role="dialog" aria-modal="true" aria-label={label} tabindex="-1" bind:this={el} in:fly={{ y: 60, duration: dur(220) }}>
    {#if onclose && closeX}
      <div class="sheet-top">
        <div class="sheet-handle" aria-hidden="true"></div>
        <button type="button" class="sheet-x" aria-label={shellMoreText.close} data-act={closeAct} onclick={onclose}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
        </button>
      </div>
    {:else}
      <div class="sheet-handle" aria-hidden="true"></div>
    {/if}
    {@render children()}
  </div>
</div>
