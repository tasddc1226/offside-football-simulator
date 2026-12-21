<script lang="ts">
 import {shareText as L} from '@offside/app-core/i18n/ko/share';
 let {story,change,busy}:{story:boolean;change:(v:boolean)=>void;busy:boolean}=$props();
</script>
<div class="formats" role="group" aria-label={L.smformat}>
 {#each [false,true] as mode (mode)}
 <button class="btn" class:btn-primary={story===mode} disabled={busy} aria-pressed={story===mode} onclick={()=>{if(story!==mode)change(mode)}}>{mode?L.smstoryBtn:L.smfeed}</button>
 {/each}
</div>
<style>
.formats{display:flex;gap:8px;margin:8px 0;flex-wrap:wrap}.formats button{flex:1 1 100px;min-height:44px;padding:8px;white-space:normal}
</style>
