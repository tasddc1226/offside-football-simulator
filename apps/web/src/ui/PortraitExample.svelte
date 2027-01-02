<script lang="ts">
 import {playerStyleText as L} from '@offside/app-core/i18n/ko/playerStyle';
 import {milestone} from '@offside/app-core/featureMilestones';
 import {onMount} from 'svelte';
 const {open}:{open?:()=>void}=$props();
 let pair:HTMLSpanElement;
 onMount(()=>{
   const observer=new IntersectionObserver(entries=>{
    if(entries.some(e=>e.isIntersecting)){milestone('portrait_view');observer.disconnect()}
   });
   observer.observe(pair);
   return ()=>observer.disconnect();
 });
</script>
{#snippet sample()}
 <span class="sample" bind:this={pair}>
  <span class="faces" aria-hidden="true"><img width="48" height="48" src="/brand/forward.jpg" alt=""/><span>→</span><img width="48" height="48" src="/brand/forward-pixel.png" alt=""/></span>
  <span class="copy"><strong>{L.discover}</strong><small>{L.discoverHint}</small></span>
 </span>
{/snippet}
{#if open}
 <button class="offer" type="button" aria-haspopup="dialog" data-act="discover-portrait" onclick={open}>{@render sample()}<span aria-hidden="true">›</span></button>
{:else}
 {@render sample()}
{/if}
<style>
 .offer,.sample,.faces{display:flex;align-items:center;gap:10px;min-width:0}
 .offer{justify-content:space-between;width:100%;border:1px solid #39765f;background:linear-gradient(110deg,#113829,#183028);border-radius: var(--radius-md);text-align:start;color:#f4fff9;padding:12px;cursor:pointer}
 .sample{flex-wrap:wrap}
 .copy{display:grid;gap:4px;flex:1 0 132px;line-height:1.4;word-break:keep-all;overflow-wrap:anywhere}
 strong{font-size:.92rem}
 small{font-size:.78rem;color:var(--muted)}
 .offer small{color:#bfe8d4}
 .faces{gap:3px;font-weight:800;color:#f8bd44}
 img{border-radius: var(--radius-sm);box-shadow:0 0 0 1px #ffffff38}
 .offer>span:last-child{font-size:1.45rem;color:#ffd477}
</style>
