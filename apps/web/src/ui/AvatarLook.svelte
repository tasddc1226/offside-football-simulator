<script lang="ts">
  // T-11-191 도트 선수 꾸미기. 커리어 화면의 도트 선수를 누르면 열린다. 항목을 선수 자금으로 한 번 사면 이 커리어 동안
  // 언제든 바꿀 수 있고(무료), 은퇴 뒤에는 전용 외형 편집 화면을 쓴다. 사기 전에는 고른 모양을 미리보기로만 보여 준다.
  import { onMount } from 'svelte';
  import { avatarSpec } from '@offside/game/avatar';
  import { lookEditable } from '@offside/game/look';
  import type { LookRecord } from '@offside/game/look-shop';
  import { lookBuy, lookRecordBuy, lookRecordWear, lookSet } from '@offside/app-core/playerActions';
  import { fmtMoney } from '@offside/game/player';
  import type { GameState, LookItem } from '@offside/game/types';
  import { lookPreview, lookRecordPreview, lookRecordRows, lookRows } from '@offside/app-core/avatarLook';
  import { appFormatText as W } from '@offside/app-core/i18n/ko/appFormat';
  import { avatarLookText as L } from '@offside/app-core/i18n/ko/avatarLook';
  import { avatarRecordText as R } from '@offside/app-core/i18n/ko/avatarRecord';
  import Portrait from './Portrait.svelte';
  import StyleEditor from './StyleEditor.svelte';
  import PixelAvatar from './PixelAvatar.svelte';
  import { toastState } from './state.svelte.js';
  import { save, toast } from './helpers.js';

  const { s, onclose }: { s: GameState; onclose: () => void } = $props();
  let closeButton = $state<HTMLButtonElement>();
  // 사기 전에 고른 값(미리보기). 산 항목은 바로 바꾼다.
  let pending = $state<{ item: LookItem; value: number } | null>(null);
  // 사기 전에 입혀 본 기록 아이템.
  let pendingRec = $state<LookRecord | null>(null);
  let version = $state(0);
  const editable = $derived(lookEditable(s));
  // 세이브 상태(appState.G)를 바로 고치므로 version으로 다시 그리게 한다.
  const rows = $derived.by(() => (void version, lookRows(s)));
  const recRows = $derived.by(() => (void version, lookRecordRows(s)));
  const shown = $derived.by(
    () => (void version, pending ? lookPreview(s, pending.item, pending.value) : pendingRec ? lookRecordPreview(s, pendingRec) : s),
  );
  const spec = $derived(avatarSpec(shown));
  const pendingRow = $derived(pending ? rows.find((r) => r.item === pending!.item) : undefined);

  let dialog = $state<HTMLDialogElement>()!;
  onMount(() => {
    const trigger = document.querySelector<HTMLElement>('[data-act="avatar-look"]');
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    closeButton?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      trigger?.focus({ preventScroll: true });
    };
  });
  function cycleFocus(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    const buttons = dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([tabindex="-1"])');
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  function pick(item: LookItem, value: number, owned: boolean) {
    if (!editable) return;
    pendingRec = null;
    if (!owned) {
      pending = { item, value };
      return;
    }
    pending = null;
    if (lookSet(s, item, value)) {
      save();
      version++;
    }
  }
  function pickRec(r: LookRecord, owned: boolean, worn: boolean) {
    if (!editable) return;
    pending = null;
    if (!owned) {
      pendingRec = pendingRec?.id === r.id ? null : r;
      return;
    }
    pendingRec = null;
    if (lookRecordWear(s, r, !worn)) {
      save();
      version++;
    }
  }
  function buyRec(name: string) {
    if (!pendingRec || !lookRecordBuy(s, pendingRec)) return;
    save();
    toast(R.recBought({ item: name }));
    pendingRec = null;
    version++;
  }
  function buy() {
    if (!pending || !pendingRow) return;
    if (!lookBuy(s, pending.item, pending.value)) return;
    save();
    toast(L.bought({ item: pendingRow.name }));
    pending = null;
    version++;
  }
</script>

<svelte:window onkeydown={cycleFocus} />
<dialog bind:this={dialog} class="look" data-avatar-look aria-modal="true" aria-label={L.title} oncancel={(e) => { e.preventDefault(); onclose(); }}>
  <button class="look-backdrop" tabindex="-1" aria-hidden="true" onclick={onclose}></button>
  <div class="look-body">
    <div class="look-title">
      <h2>{L.title}</h2>
      <button class="btn btn-sm" bind:this={closeButton} onclick={onclose}>{L.close}</button>
    </div>
    <div class="look-scroll">
    <header class="look-head">
      <div class="look-preview"><Portrait cid={s.cid} trophy={s.trophies.length>0}><PixelAvatar {spec} /></Portrait></div>
      <div>
        <p class="look-money" data-look-money>{L.money({ money: W.won({ v: fmtMoney(s.money) }) })}</p>
        <p class="muted fs-sm">{editable ? L.intro : L.locked}</p>
      </div>
    </header>
    {#if !s.daily}<StyleEditor cid={s.cid} trophy={s.trophies.length>0} counts={s.celebrations?.counts??[]}/>{/if}
    <div class="look-rows">
      {#each rows as r (r.item)}
        <section class="look-row" data-look-item={r.item}>
          <div class="look-row-head">
            <b>{r.name}</b>
            <span class:look-owned={r.owned}>{r.owned ? L.owned : r.costText}</span>
          </div>
          <div class="look-opts" role="group" aria-label={r.name}>
            {#each r.options as o (o.value)}
              {@const on = pending?.item === r.item ? pending.value === o.value : r.current === o.value}
              <button class="look-opt" class:swatch={!!o.swatch} aria-pressed={on} disabled={!editable} data-look-opt={o.value}
                aria-label={o.label ?? L.pickAria({ item: r.name, n: o.value + 1 })} onclick={() => pick(r.item, o.value, r.owned)}>
                {#if o.swatch}<span style:background={o.swatch}></span>{:else}{o.label}{/if}
              </button>
            {/each}
          </div>
          {#if pending?.item === r.item && !r.owned}
            {#if s.money >= r.cost}
              <button class="btn btn-primary btn-block" data-act="look-buy" onclick={buy}>{L.buy({ item: r.name, cost: r.costText })}</button>
            {:else}
              <p class="look-short" role="alert">{L.short({ cost: r.costText })}</p>
            {/if}
          {/if}
        </section>
      {/each}
    </div>
    <section class="look-row look-recs" data-look-records>
      <div class="look-row-head"><b>{R.recTitle}</b></div>
      <p class="muted fs-sm">{R.recIntro}</p>
      {#each recRows as x (x.r.id)}
        {@const on = pendingRec?.id === x.r.id}
        <button class="look-rec" class:open={x.open} aria-pressed={x.owned ? x.worn : on} disabled={!editable} data-look-rec={x.r.id}
          onclick={() => pickRec(x.r, x.owned, x.worn)}>
          <span class="look-rec-swatch" style:background={x.swatch}></span>
          <span class="look-rec-text"><b>{x.name}</b><small>{x.owned ? (x.worn ? R.recWorn : L.owned) : x.open ? x.costText : x.need}</small></span>
          {#if x.owned}<span class="look-rec-act">{x.worn ? R.recOff : R.recWear}</span>{:else if !x.open}<span class="look-rec-act" aria-hidden="true">🔒</span>{/if}
        </button>
        {#if on && !x.owned && x.open}
          {#if s.money >= x.cost}
            <button class="btn btn-primary btn-block" data-act="look-rec-buy" onclick={() => buyRec(x.name)}>{R.recBuy({ cost: x.costText })}</button>
          {:else}
            <p class="look-short" role="alert">{L.short({ cost: x.costText })}</p>
          {/if}
        {/if}
      {/each}
    </section>
    </div>
  </div>
  {#if toastState.visible}<div class="toast" role="status">{toastState.text}</div>{/if}
</dialog>

<style>
  .look::backdrop {background:transparent;}
  .look {margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;color:inherit;background:transparent;position:fixed;inset:0;z-index:80;display:flex;align-items:flex-end;justify-content:center;}
  .look-backdrop {position:absolute;inset:0;border:0;padding:0;background:color-mix(in srgb,#000,transparent 45%);}
  .look-body {position:relative;width:100%;max-width:480px;max-height:88vh;max-height:88dvh;background:var(--surface);color:var(--ink);border-radius:var(--radius-lg) var(--radius-lg) 0 0;display:flex;flex-direction:column;}
  .look-title {flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line);}
  .look-title button {min-height:44px;flex:none;}
  .look-scroll {overflow:auto;overscroll-behavior:contain;padding:18px 16px calc(16px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:14px;}
  .look-head {display:flex;gap:14px;align-items:center;}
  .look-title h2 {margin:0 0 2px;font-size:var(--fs-title3);}
  .look-head p {margin:2px 0 0;}
  .look-preview {flex:none;padding:8px;border-radius:var(--radius-md);background:var(--pitch);}
  .look-money {font-weight:700;}
  .look-rows {display:flex;flex-direction:column;gap:12px;}
  .look-row {display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--line);border-radius:var(--radius-md);}
  .look-row-head {display:flex;justify-content:space-between;align-items:center;font-size:var(--fs-body1);}
  .look-row-head span {color:var(--muted);font-size:var(--fs-label);font-weight:600;}
  .look-row-head .look-owned {color:var(--good);}
  .look-opts {display:flex;flex-wrap:wrap;gap:8px;}
  .look-opt {min-height:36px;min-width:36px;padding:0 10px;border: 1px solid transparent;border-radius:var(--radius-pill);background:var(--surface-2);color:var(--ink);font:inherit;font-size:var(--fs-label);cursor:pointer;}
  .look-opt.swatch {padding:4px;display:grid;place-items:center;}
  .look-opt.swatch span {display:block;width:24px;height:24px;border-radius:50%;box-shadow:inset 0 0 0 1px #0003;}
  .look-opt[aria-pressed='true'] {border-color:var(--accent);box-shadow:0 0 0 2px var(--accent);font-weight:700;}
  .look-opt:disabled {cursor:default;opacity:.6;}
  .look-recs p {margin:0;}
  .look-rec {display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border: 1px solid transparent;border-radius:var(--radius-md);background:var(--surface-2);color:var(--ink);font:inherit;text-align:left;cursor:pointer;}
  .look-rec:not(.open) {opacity:.7;}
  .look-rec[aria-pressed='true'] {border-color:var(--accent);box-shadow:0 0 0 2px var(--accent);}
  .look-rec:disabled {cursor:default;}
  .look-rec-swatch {flex:none;width:28px;height:28px;border-radius:50%;box-shadow:inset 0 0 0 1px #0003, 0 0 8px #ffe36e88;}
  .look-rec-text {flex:1;min-width:0;display:flex;flex-direction:column;font-size:var(--fs-body2);}
  .look-rec-text small {color:var(--muted);font-size:var(--fs-caption);}
  .look-rec-act {flex:none;font-size:var(--fs-label);font-weight:700;color:var(--accent-text);}
  .look-short {margin:0;color:var(--bad);font-size:var(--fs-label);font-weight:600;}
</style>
