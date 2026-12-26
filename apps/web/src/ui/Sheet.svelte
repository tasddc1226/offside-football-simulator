<script lang="ts">
  // ───────── 모달 시트 호스트 ─────────
  // index.html의 정적 `<div id="modal" class="modal" hidden><div class="sheet" id="sheet">` 구조를
  // 그대로 유지한다(SEO 프리렌더 스크립트가 `#app` 뒤에 이어지는 `#modal`을 정규식으로 찾는다).
  // 이 컴포넌트는 #modal에 마운트되어(main.ts) 그 자리에 `.sheet#sheet`를 다시 그리고, 부모
  // #modal의 hidden 속성과 배경 클릭-닫기 동작을 이펙트로 관리한다(원본 ui.ts의
  // `$modal.addEventListener` 포트).
  import { canTapOutsideSheet } from '@offside/app-core/sheet-controller';
  import { fly } from 'svelte/transition';
  import {
    dismissSheet,
    registerSheetEl,
    sheet,
    sheetState,
    type SheetView,
  } from './sheetState.svelte.js';
  import SheetBody from './sheets/SheetBody.svelte';
  import { sheetLabel } from '@offside/app-core/sheets';
  import { appState } from './state.svelte.js';
  import { buzz, dur } from './motion.js';
  import { lockScroll } from './scrollLock.js';

  // T-10-003: 진입/퇴장은 Svelte transition(패널: fly, 배경: opacity 클래스)이 맡는다. #modal은
  // index.html에 정적으로 있는 노드(SEO 정규식 대상)라 계속 hidden 속성으로 보이기/숨기기를
  // 하되, 퇴장 애니메이션(dur(220)ms) 동안은 hidden을 늦춰 배경이 함께 사라지게 한다.
  const SHEET_MS = 220;

  // 이 컴포넌트의 루트(display:contents) — 항상 마운트돼 있어 #modal 참조를 안정적으로 얻는다.
  let hostRoot = $state<HTMLDivElement | null>(null);
  let sheetEl = $state<HTMLDivElement | null>(null);
  let dragY = $state(0);
  let dragging = $state(false);

  // T-11-447 닫기는 open · view를 함께 비우지만 시트는 SHEET_MS 동안 내려가며 그대로 그려진다. 그 사이 도착한 지연 청크
  // (업적 · 경기 평점)나 프레임 콜백(비행)이 빈 view를 읽지 않게, 닫히는 동안은 마지막 view를 그대로 넘긴다.
  let lastView: SheetView | null = null;
  const view = $derived.by(() => {
    if (sheetState.view || sheetState.open) lastView = sheetState.view;
    return lastView;
  });

  // T-11-895c 배경 누르기 · 끌어 내리기는 진행 중 결정이 없는 시트만 닫는다. 이벤트 · 이적 제안은 "잠시 닫기" · × · Esc로만
  // 잠시 닫는다(실수로 닫히지 않게).
  const dismissible = $derived(canTapOutsideSheet(sheetState, appState.G?.pending));

  $effect(() => {
    registerSheetEl(sheetEl);
    return () => registerSheetEl(null);
  });

  $effect(() => {
    const modal = hostRoot?.parentElement;
    if (!modal) return;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    if (sheetState.open) {
      modal.hidden = false;
      // 다음 프레임에 클래스를 붙여야 opacity 0 → 1 트랜지션이 실제로 걸린다(같은 프레임에
      // hidden 해제 + 클래스 추가를 하면 트랜지션 없이 바로 1로 그려진다).
      requestAnimationFrame(() => modal.classList.add('modal-in'));
    } else {
      modal.classList.remove('modal-in');
      hideTimer = setTimeout(() => {
        modal.hidden = true;
      }, dur(SHEET_MS));
      dragY = 0;
      dragging = false;
    }
    return () => clearTimeout(hideTimer);
  });

  // 경기 중계 · 프리시즌 · 시즌 결산 연출을 넘길 수 있는 동안은 시트 어디를 눌러도 건너뛴다. 장면을 고를 때는 skip이 비어 눌리지 않는다.
  function tapSkip(e: MouseEvent) {
    if ((view?.kind !== 'block' && view?.kind !== 'steps') || !view.skip) return;
    if (!(e.target as Element).closest('button, a')) view.skip();
  }

  // T-11-479 구간 진행 중계는 배경을 불투명하게 덮는다. 진행 결과(맡김)가 먼저 상태에 들어가 뒤 화면(순위표 · 대회 결과 · 기록)이
  // 결정적 장면을 고르기 전에 결과를 보여 줬다.
  $effect(() => {
    const modal = hostRoot?.parentElement;
    if (!modal) return;
    modal.classList.toggle('modal-solid', view?.kind === 'block');
  });

  // T-10-117 시트가 열려 있는 동안 뒤 페이지 스크롤을 잠근다(스크롤 위치는 그대로).
  $effect(() => {
    if (!sheetState.open) return;
    return lockScroll();
  });

  $effect(() => {
    const modal = hostRoot?.parentElement;
    if (!modal) return;
    const onClick = (e: MouseEvent) => {
      if (e.target === modal && dismissible && !sheetState.hold) dismissSheet();
    };
    modal.addEventListener('click', onClick);
    return () => modal.removeEventListener('click', onClick);
  });

  // 스와이프-다운으로 닫기: 이벤트·계약 확정 등 필수 선택 시트에서는 동작하지 않는다
  // (dismissible === false). 드래그 핸들이나 시트 상단 여백에서 시작한 터치만 처리해, 내부
  // 스크롤 영역(예: 타임라인 리스트)의 제스처와 충돌하지 않게 한다.
  let startY = 0;
  let startedAtTop = false;
  function onTouchStart(e: TouchEvent) {
    if (!dismissible || !sheetEl) return;
    startY = e.touches[0]!.clientY;
    startedAtTop = sheetEl.scrollTop <= 0;
    dragging = true;
  }
  function onTouchMove(e: TouchEvent) {
    if (!dragging || !startedAtTop) return;
    const dy = e.touches[0]!.clientY - startY;
    if (dy > 0) {
      dragY = dy;
      if (e.cancelable) e.preventDefault();
    }
  }
  // T-10-117 Svelte 5는 on:touchmove를 passive로 등록해 preventDefault가 무시됐다 — 끌어 내리는 동안 시트·뒤 페이지가
  // 같이 스크롤되지 않게 non-passive 리스너를 직접 붙인다(드래그 동작은 그대로).
  $effect(() => {
    const el = sheetEl;
    if (!el) return;
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  });
  function onTouchEnd() {
    if (!dragging) return;
    dragging = false;
    if (dragY > 90) dismissSheet();
    dragY = 0;
  }

  function clickButton(i: number) {
    buzz();
    sheet.pressButton(i);
  }
</script>

<!-- display:contents인 안정된 래퍼: #modal(정적 DOM, index.html)의 자식 위치를 유지하면서도
     {#if}로 조건부 마운트되는 .sheet와 별개로 hostRoot 참조를 항상 얻을 수 있게 한다. -->
<div class="modal-host" bind:this={hostRoot}>
  {#if sheetState.open}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (키보드는 건너뛰기 버튼을 쓴다) -->
    <div
      class="sheet"
      class:dragging
      class:hold={sheetState.hold}
      id="sheet"
      role="dialog"
      aria-modal="true"
      aria-label={sheetState.view ? sheetLabel(sheetState.view) : undefined}
      tabindex="-1"
      bind:this={sheetEl}
      style={dragY ? `transform:translateY(${dragY}px)` : undefined}
      transition:fly={{ y: 60, duration: dur(SHEET_MS) }}
      onclick={tapSkip}
      ontouchstart={onTouchStart}
      ontouchend={onTouchEnd}
      ontouchcancel={onTouchEnd}
    >
      <div class="sheet-handle" aria-hidden="true"></div>
      {#if view}<SheetBody v={view} />{/if}
      {#each sheetState.buttons as b, i (i)}
        {#if view?.kind === 'market' && i === 0}<hr style="width:100%;border:0;border-top:1px solid var(--line);margin:4px 0 0" />{/if}
        <button class="btn {b.cls || ''} btn-block" data-sheet={i} onclick={() => clickButton(i)}>{b.label}</button>
      {/each}
    </div>
  {/if}
</div>

