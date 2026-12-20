<script lang="ts">
  // T-11-545 선수 만들기에서 외형(피부 · 머리색 · 머리 모양)을 무료로 고른다. 고르지 않은 항목은 커리어 ID로 정하는 기본 모습이고,
  // 미리보기는 만들 커리어의 ID(draftCid)로 그려 시작한 선수와 같은 얼굴이다. 만들기 화면 청크에만 실린다.
  import { createAvatarSpec } from '@offside/game/avatar';
  import type { CreateLookItem } from '@offside/game/look';
  import { createLookRows, withCreateLook } from '@offside/app-core/createLook';
  import { createText as L } from '@offside/app-core/i18n/ko/create';
  import { avatarLookText as A } from '@offside/app-core/i18n/ko/avatarLook';
  import { appState, draftCid } from './state.svelte.js';
  import Portrait from './Portrait.svelte';
  import StyleEditor from './StyleEditor.svelte';
  import PixelAvatar from './PixelAvatar.svelte';

  import {playerStyleText as P} from '@offside/app-core/i18n/ko/playerStyle';
  import PortraitExample from './PortraitExample.svelte';
  let {compact=false}:{compact?:boolean}=$props();
  function show(){opened=true;editor.showModal()}
  let editor: HTMLDialogElement;
  let opened = $state(false);
  const C = appState.C;
  const cid = draftCid(C);
  const spec = $derived(createAvatarSpec(cid, C.look));
  const rows = $derived(createLookRows(C.look));
  const set = (item: CreateLookItem, value: number | null) => (C.look = withCreateLook(C.look, item, value));
</script>

{#if compact}
 <PortraitExample open={show}/>
{:else}
<div class="field create-look" data-create-look>
  <span class="lbl">{L.lookTitle}</span>
  <div class="cl-wrap">
    <button type="button" class="cl-preview" data-act="create-photo" aria-label={P.photo} aria-haspopup="dialog"
      onclick={show}>
      <Portrait {cid}><PixelAvatar {spec} /></Portrait>
      <span>{P.photo}</span>
    </button>
    <div class="cl-rows">
      {#each rows as r (r.item)}
        <div class="cl-row" data-look-item={r.item}>
          <b>{r.name}</b>
          <div class="cl-opts" role="group" aria-label={r.name}>
            <button type="button" class="cl-opt" aria-pressed={r.current === null} aria-label={L.lookAutoAria({ item: r.name })} data-look-opt="auto" onclick={() => set(r.item, null)}>{L.lookAuto}</button>
            {#each r.options as o (o.value)}
              <button type="button" class="cl-opt" class:swatch={!!o.swatch} aria-pressed={r.current === o.value} data-look-opt={o.value}
                aria-label={o.label ?? A.pickAria({ item: r.name, n: o.value + 1 })} onclick={() => set(r.item, o.value)}>
                {#if o.swatch}<span style:background={o.swatch}></span>{:else}{o.label}{/if}
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </div>
  <p class="muted fs-sm cl-note">{L.lookNote}</p>
</div>
{/if}
  <dialog bind:this={editor} aria-label={P.photo} onclose={()=>opened=false}>
    <header><b>{P.photo}</b><button type="button" class="btn" onclick={()=>editor.close()}>{A.close}</button></header>
    {#if opened}
      <div class="selected"><Portrait {cid}><PixelAvatar {spec} /></Portrait></div>
      <StyleEditor {cid} creating expanded={compact}/>
    {/if}
  </dialog>

<style>
  dialog {width:min(94vw,440px);max-height:88dvh;background:var(--surface);color:var(--ink);padding:0 14px;border:0;border-radius:var(--radius-lg);overscroll-behavior:contain;margin:auto}
  dialog::backdrop {background:rgb(0 0 0 / 62%)}
  header {display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:1;background:var(--surface);padding:12px 0}
  .selected {text-align:center;padding-top:10px}
  .cl-preview {border:0;cursor:pointer;width:88px;display:grid;justify-items:center;gap:6px}
  .cl-preview span {display:block;color:var(--on-pitch);font-weight:700;font-size:var(--fs-label);line-height:1.2}
  .cl-wrap {display:flex;gap:12px;align-items:flex-start;}
  .cl-preview {flex:none;padding:8px;border-radius:var(--radius-md);background:var(--pitch);position:sticky;top:8px;}
  .cl-rows {flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;}
  .cl-row {display:flex;flex-direction:column;gap:2px;font-size:var(--fs-caption);}
  /* T-11-605 항목마다 한 줄로 두고 옆으로 넘긴다(더 꾸미기가 한 화면에 들어오게). */
  .cl-opts {display:flex;gap:6px;overflow-x:auto;padding:2px;scrollbar-width:none;}
  .cl-opt {flex:none;}
  @media (max-height: 700px) { .cl-note {display:none;} }
  .cl-opt {min-height:32px;min-width:32px;padding:0 10px;border:1px solid transparent;border-radius:var(--radius-pill);background:var(--surface-2);color:var(--ink);font:inherit;font-size:var(--fs-label);cursor:pointer;}
  .cl-opt.swatch {padding:4px;display:grid;place-items:center;}
  .cl-opt.swatch span {display:block;width:22px;height:22px;border-radius:50%;box-shadow:inset 0 0 0 1px #0003;}
  .cl-opt[aria-pressed='true'] {border-color:var(--accent);box-shadow:0 0 0 2px var(--accent);font-weight:700;}
</style>
