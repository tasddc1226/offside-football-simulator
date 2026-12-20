<script lang="ts">
 import {milestone} from '@offside/app-core/featureMilestones';
 import {onMount} from 'svelte';
 import {createVault} from '@offside/app-core/portraitVault';
 import {playerStyleText as L} from '@offside/app-core/i18n/ko/playerStyle';
 import PortraitProgress from './PortraitProgress.svelte';
 import WebPayPacks from './cup/WebPayPacks.svelte';
 const {image,apply,expanded=false}:{expanded?:boolean;image:string;apply:(url:string)=>void}=$props();
 const vault=createVault();
 let deleting=$state('');
 let opened=$state(false);
 onMount(()=>{if(expanded)toggle()});
 const page=$derived($vault.page);
 function toggle(){opened=!opened;if(opened)milestone('portrait_open');if(opened&&!page&&!$vault.busy)void vault.refresh()}
</script>
{#if $vault.preview}
 <PortraitProgress preview={$vault.preview} close={vault.dismissPreview} {apply}/>
{/if}
<button type="button" class="btn btn-block"  aria-expanded={opened} onclick={toggle}>{L.createPortrait} {opened?'−':'+'}</button>
{#if opened}
 <section aria-label={L.vault} class="vault">
  {#if $vault.status!=='ready' && !$vault.preview}<b role="status">{L[$vault.status]}</b>{/if}
  {#if page}
   <strong>{L.balance({g:page.gift,p:Math.max(0,page.paid)})}</strong>
   {#if $vault.confirmation && $vault.confirmation.image===image}
    <div class="confirm">
     <img src={image} alt={L.photo}/>
     <b>{L[$vault.confirmation.kind]}</b>
     <small>{L.transfer}</small>
     <small>{L.consent}</small>
     <button class="btn btn-primary" type="button" onclick={()=>vault.confirm(image)}>{L.agree}</button>
     <button class="btn" type="button" onclick={vault.cancel}>{L.cancel}</button>
    </div>
   {:else}
    <small>{L.grants}</small>
    {#if !page.enabled}<small>{L.paused}</small>
    {:else if !page.busy}
     <small>{image?L.cost:L.addFirst}</small>
     {#if image && (page.gift>0||page.paid>0)}
      <button class="btn btn-primary" type="button" onclick={()=>vault.prepare(image)}>{page.gift?L.gift:L.paid}</button>
     {/if}
    {/if}
    {#if page.sales || page.entries.some(e=>e.canRetry)}<small>{L.retryNote}</small>{/if}
    {#each page.entries as e (e.id)}
      <div class="entry">
       <img src={e.image} alt={L.photo}/>
       <div class="actions">
        <button type="button" class="btn" aria-pressed={image===e.image} onclick={()=>apply(e.image)}>{image===e.image?'✓ ':''}{L.apply}</button>
        {#if e.canRetry && page.enabled && !page.busy && image && image!==e.image}
         <button class="btn" type="button" onclick={()=>vault.prepare(image,e.id)}>{L.retry}</button>
        {/if}
        {#if deleting===e.id}
          <small role="status">{L.eraseHint}</small>
          <button type="button" class="btn" onclick={()=>{deleting='';void vault.erase(e.id)}}>{L.eraseConfirm}</button>
          <button type="button" class="btn" onclick={()=>deleting=''}>{L.cancel}</button>
        {:else}
        <button type="button" class="btn" disabled={$vault.flag?.state==='sending'} onclick={()=>deleting=e.id}>{L.erase}</button>
        {#if $vault.flag?.id===e.id}
          {@const state=$vault.flag.state}
          <small role="status">{state==='flagDone'||state==='flagFailed'?L[state]:L.flagHint}</small>
          {#if state!=='flagDone'}
            <button class="btn" type="button" disabled={state==='sending'} onclick={()=>vault.sendFlag()}>{L.flagSend}</button>
            <button class="btn" type="button" disabled={state==='sending'} onclick={vault.cancelFlag}>{L.cancel}</button>
          {/if}
        {:else}
          <button type="button" class="btn" onclick={()=>vault.flag(e.id)}>{L.flag}</button>
        {/if}
        {/if}
       </div>
      </div>
    {/each}
    {#if $vault.offset}<button class="btn" type="button" onclick={()=>vault.refresh($vault.offset-6)}>{L.prev}</button>{/if}
    {#if page.more}<button class="btn" type="button" onclick={()=>vault.refresh($vault.offset+6)}>{L.next}</button>{/if}
    {#if page.sales && !page.busy}<WebPayPacks item="portrait"/>{/if}
   {/if}
  {/if}
  {#if !$vault.confirmation}<button class="btn" type="button" disabled={$vault.busy} onclick={()=>vault.refresh()}>{$vault.busy?'…':L.refresh}</button>{/if}
 </section>
{/if}
<style>
.vault,.actions,.confirm{display:grid;gap:10px;min-width:0;grid-template-columns:minmax(0,1fr)}
.vault{padding:12px;border:1px solid var(--line);border-radius:14px;text-align:left;overflow-wrap:anywhere}
.vault small{line-height:1.55}
.vault button{min-height:44px;white-space:normal}
.entry{display:grid;grid-template-columns:64px minmax(0,1fr);gap:10px;align-items:center}
img{width:64px;height:64px;object-fit:cover;border-radius:12px}
.confirm img{width:104px;height:104px;justify-self:center}
</style>
