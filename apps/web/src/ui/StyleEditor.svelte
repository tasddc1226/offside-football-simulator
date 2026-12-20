<script lang="ts">
  import {milestone} from '@offside/app-core/featureMilestones';
  import PortraitVault from './PortraitVault.svelte';
  import { onMount } from 'svelte';
  import { clubMemberNow } from '@offside/app-core/account';
  import { playerStyleText as L } from '@offside/app-core/i18n/ko/playerStyle';
  import {
    frames,
    rings,
    permitted,
    readPortrait,
    writePortrait,
    frequency,
    setFrequency,
    modes,
    signature,
    moveName,
    type Portrait,
  } from '@offside/app-core/playerStyle';
  import { accountCache, ensureAccount } from './account-state.svelte.js';
  import { hasSessionHint } from '@offside/app-core/api/client';
  let {
    cid,
    expanded = false,
    creating = false,
    trophy = false,
    counts = [],
  }: { cid: string; expanded?:boolean; creating?: boolean; trophy?: boolean; counts?: number[] } = $props();
  let p = $derived(readPortrait(cid));
  const sig = $derived(signature(counts));
  let mode = $state(frequency());
  let file: HTMLInputElement;
  let source = $state<HTMLImageElement | null>(null);
  let zoom = $state(1),
    x = $state(0),
    y = $state(0);
  let loading = $state(false),
    error = $state(false);
  let member = $derived(clubMemberNow(accountCache.value));
  onMount(() => {
    if (hasSessionHint()) ensureAccount();
  });
  function update(next: Portrait) {
    error = !writePortrait(cid, next, creating);
    if (!error) {
      p = next;
      source = null;
    }
  }
  async function open() {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    error = false;
    loading = true;
    const url = URL.createObjectURL(f);
    try {
      if (f.size > 12 * 1024 * 1024 || !/^image\/(jpeg|png|webp|avif)$/i.test(f.type)) throw Error();
      const img = new Image();
      img.src = url;
      await img.decode();
      zoom = 1;
      x = y = 0;
      milestone('portrait_pick');
      source = img;
    } catch {
      error = true;
    } finally {
      URL.revokeObjectURL(url);
      loading = false;
    }
  }
  let canvas = $state<HTMLCanvasElement>();
  let drag: { x: number; y: number } | null = null;
  function pan(e: PointerEvent) {
    if (!drag || !canvas) return;
    x += (e.clientX - drag.x) / canvas.clientWidth;
    y += (e.clientY - drag.y) / canvas.clientWidth;
    drag = { x: e.clientX, y: e.clientY };
  }
  $effect(() => {
    const img = source;
    if (!canvas || !img) return;
    const scale = (512 * zoom) / Math.min(img.width, img.height);
    const w = img.width * scale,
      h = img.height * scale;
    const pos = (v: number, n: number) => Math.min(0, Math.max(512 - n, (512 - n) / 2 + 512 * v));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#14251c';
    ctx.fillRect(0, 0, 512, 512);
    ctx.drawImage(img, pos(x, w), pos(y, h), w, h);
  });
  function crop() {
    if (!canvas) return;
    let image = '';
    for (const q of [0.86, 0.72, 0.55, 0.4]) {
      image = canvas.toDataURL('image/jpeg', q);
      if (image.length <= 210000) break;
    }
    update({ ...p, image });
    if(!error)milestone('portrait_crop');
  }
</script>
<div class="custom">
 <div class="row">
  <strong>{L.photo}</strong>
  <input hidden type="file" accept="image/png,image/jpeg,image/webp,image/avif" bind:this={file} onchange={open}/>
  <button type="button" class="btn" disabled={loading} onclick={()=>file.click()}>{p.image?L.change:L.add}</button>
  {#if p.image}<button type="button" class="link-btn" onclick={()=>update({...p,image:''})}>{L.remove}</button>{/if}
 </div>
 <small>{L.local}</small>
 {#if import.meta.env.VITE_PORTRAITS==='1' && !source}
   {#key cid+':'+p.image.slice(-64)}
    <PortraitVault expanded={expanded || !!p.image} image={p.image} apply={image=>{update({...p,image});if(!error)milestone('portrait_apply')}}/>
   {/key}
 {/if}
 {#if error}<small role="alert">{L.error}</small>{/if}
 {#if source}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (arrow keys move the crop) -->
  <canvas width="512" height="512" bind:this={canvas} tabindex="0" aria-label={L.photo}
   onpointerdown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY}}}
   onpointermove={pan} onlostpointercapture={()=>drag=null}
   onkeydown={e=>{if(e.key.startsWith('Arrow')){e.preventDefault();x+=e.key==='ArrowLeft'?-.05:e.key==='ArrowRight'?.05:0;y+=e.key==='ArrowUp'?-.05:e.key==='ArrowDown'?.05:0}}}></canvas>
  <input aria-label={L.zoom} type="range" min="1" max="3" step="0.05" bind:value={zoom}/>
  <div class="row"><button type="button" class="btn btn-primary" onclick={crop}>{L.use}</button><button class="btn" type="button" onclick={()=>source=null}>{L.cancel}</button></div>
 {/if}
 <strong>{L.frame}</strong>
 <div class="row">{#each frames as f (f)}
  {#if f!=='champ'||trophy}
  <button type="button" disabled={!permitted(f,member,trophy)} aria-pressed={p.frame===f&&permitted(f,member,trophy)} onclick={()=>{if(permitted(f,clubMemberNow(accountCache.value),trophy))update({...p,frame:f})}}><i style:--rim={rings[f]}></i>{f==='gold'||f==='mint'?'★ ':''}{L[f]}</button>
  {/if}
 {/each}</div>
 <small>★ {L.club} · {L.detail}</small>
 <strong>{L.goal}</strong>
 <div class="row">{#each modes as m (m)}<button type="button" aria-pressed={mode===m} onclick={()=>{if(setFrequency(m))mode=m}}>{L[m]}</button>{/each}</div>
 <small>{sig>=0?L.signature+' · '+moveName(sig)+' × '+counts[sig]:L.unlock}</small>
</div>
<style>
  .custom {
    display: grid;
    gap: 9px;
    min-width: 0;
    margin: 14px 0;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--ink);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .row strong {
    margin-right: auto;
  }
  .row button {
    min-height: 44px;
  }
  .row button[aria-pressed] {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    background: var(--surface);
    color: inherit;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    font-size: var(--fs-body2);
    font-weight: 600;
  }
  .row button[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .row button:disabled {
    opacity: 0.65;
  }
  small {
    font-size: var(--fs-body2);
    line-height: 1.5;
    color: var(--muted);
  }
  i {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 3px solid var(--rim);
  }
  canvas {
    width: min(100%, 240px);
    margin: auto;
    touch-action: none;
    border-radius: 12px;
    cursor: grab;
  }
  input[type='range'] {
    width: 100%;
    min-height: 44px;
    accent-color: var(--accent);
  }
</style>
