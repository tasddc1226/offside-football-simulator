<script lang="ts">
  import { onMount } from 'svelte';
  import { portraitGrids, watchPortraitSweep, type PortraitPreview } from '@offside/app-core/portraitVault';
  import { playerStyleText as L } from '@offside/app-core/i18n/ko/playerStyle';
  import { dur } from './motion.js';

  const { preview, close, apply }: {preview: PortraitPreview;close:()=>void;apply:(image:string)=>void}=$props();
  let dialog: HTMLDialogElement;
  let canvas = $state<HTMLCanvasElement>();
  function useResult(){
    const image=preview.result;
    if(!image)return;
    close();
    apply(image);
  }
  onMount(()=>{
    const node=dialog;
    node.showModal();
    return ()=>node.close();
  });
  $effect(()=>{
    if(preview.result || !dur(1)) return;
    const target=canvas; if(!target)return;
    const ctx=target.getContext('2d');
    if(!ctx) return;
    const source=new Image();
    let stop:(()=>void)|undefined;
    source.onload=()=>{
      const layers=portraitGrids.map(n=>{
        const tile=document.createElement('canvas');
        tile.width=tile.height=n;
        const c=tile.getContext('2d')!;
        c.imageSmoothingQuality='high';
        c.drawImage(source,0,0,n,n);
        return tile;
      });
      const size=target.width;
      ctx.imageSmoothingEnabled=false;
      stop=watchPortraitSweep(({before,after,line,upward})=>{
        const y=Math.round(size*line);
        ctx.clearRect(0,0,size,size);
        if(before>=0)ctx.drawImage(layers[before]!,0,0,size,size);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0,upward?y:0,size,upward?size-y:y);
        ctx.clip();
        ctx.drawImage(layers[after]!,0,0,size,size);
        ctx.restore();
        ctx.save();
        ctx.shadowBlur=22;
        ctx.shadowColor='#f0b437';
        ctx.fillStyle='#ffe39a';
        ctx.fillRect(0,y-2,size,5);
        ctx.restore();
      });
    };
    source.src=preview.source;
    return ()=>{source.onload=null;stop?.()};
  });
</script>

<dialog bind:this={dialog} aria-labelledby="portrait-title" oncancel={close} onkeydown={e=>e.stopPropagation()}>
  <div class="stage">
    <h2 id="portrait-title" role="status">{preview.result?L.drawn:L.drawing}</h2>
    <div class="frame" class:done={!!preview.result}>
      <img alt={L.photo} src={preview.result??preview.source}/>
      {#if !preview.result}<canvas aria-hidden="true" width="480" height="480" bind:this={canvas}></canvas>{/if}
    </div>
    <p>{preview.result?L.drawnHint:L.drawHint}</p>
    {#if preview.result}
      <button type="button" class="btn btn-primary" onclick={useResult}>{L.usePortrait}</button>
    {/if}
    <button type="button" class="btn" onclick={close}>{L.closePreview}</button>
  </div>
</dialog>
<style>
  dialog{margin:auto;padding:0;color:var(--ink);background:var(--surface);width:min(360px,calc(100vw - 32px));max-height:90dvh;overflow:auto;border:1px solid var(--line);border-radius:24px;overscroll-behavior:contain}
  dialog::backdrop{background:rgb(3 14 10 / .79)}
  .stage{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;text-align:center;padding:20px;overflow-wrap:anywhere}
  h2,p{margin:0;text-wrap:balance}
  h2{font-size:1.12rem;line-height:1.4}
  p{font-size:.9rem;line-height:1.55;color:var(--muted)}
  .frame{width:min(100%,216px,38dvh);aspect-ratio:1;position:relative;justify-self:center;background:var(--pitch);border-radius:18px;overflow:hidden}
  img,canvas{display:block;position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .done{box-shadow:0 0 0 2px var(--pitch-accent)}
  .stage button{min-height:46px;white-space:normal}
</style>
