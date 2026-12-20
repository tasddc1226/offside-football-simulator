<script lang="ts">
 import {onMount} from 'svelte';
 import {showIntro,hideIntro} from '@offside/app-core/portraitIntro';
 import {playerStyleText as L} from '@offside/app-core/i18n/ko/playerStyle';
 import PortraitExample from './PortraitExample.svelte';
 import PopSheet from './PopSheet.svelte';
 const {cid,trophy}:{cid:string;trophy:boolean}=$props();
 let visible=$state(false);
 let opened=$state(false);
 onMount(()=>{void showIntro().then(v=>visible=v)});
 function dismiss(){hideIntro();visible=false;opened=false}
</script>
{#if visible}
 <section class="intro">
  <PortraitExample open={()=>opened=true}/>
  <button class="btn" aria-label={L.closePreview} onclick={dismiss}>×</button>
 </section>
 {#if opened}
  <PopSheet label={L.photo} onclose={dismiss}>
   {#await import('./StyleEditor.svelte') then {default: Editor}}<Editor {cid} {trophy} expanded/>{/await}
  </PopSheet>
 {/if}
{/if}
<style>
 .intro{display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:start;gap:8px}
 button{min-height:44px}
</style>
