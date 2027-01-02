<script lang="ts">
 import type {GuildMember} from '@offside/contracts';
 import {practiceStore,practiceOptions} from '@offside/app-core/guildPractice';
 import {guildText as L} from '@offside/app-core/i18n/ko/guild';
 const {members,mine}:{members:GuildMember[];mine:string}=$props();
 const store=practiceStore();
 const info=$derived($store.info);
 const options=$derived(info?practiceOptions(members,mine,info):[]);
 let opened=$state(false);
 function toggle(){opened=!opened;if(opened&&!info)void store.open()}
</script>
<div class="practice">
 <button class="btn" aria-expanded={opened} onclick={toggle}>⚽ {L.practice} {opened?'−':'+'}</button>
 {#if opened}
 {#if info}
 <small>{L.practiceHint}</small>
 <strong>{L.practiceQuota} {info.left} / 10</strong>
 {#if !info.mine}<span>{L.practiceNoTeam}</span>
 {:else if !options.length}<span>{L.practiceEmpty}</span>
 {:else}
 <select aria-label={L.practice} disabled={$store.busy} onchange={e=>store.select(e.currentTarget.value)}>
  {#each options as m (m.key)}<option value={m.key} selected={m.key===($store.selected??options[0]?.key)}>{m.team?.name} · OVR {m.team?.ovr}</option>{/each}
 </select>
 <button class="btn btn-primary" disabled={$store.busy||!info.left} onclick={()=>store.send({action:'play',key:$store.selected??options[0]!.key})}>{L.practicePlay}</button>
 {/if}
 {#if $store.result}
 <strong role="status">{$store.result.score}</strong>
 <button class="btn" disabled={$store.busy||$store.shared} onclick={()=>store.send({action:'share',id:$store.result!.id})}>{$store.shared?L.practiceShared:L.practiceShare}</button>
 {/if}
 <button class="btn" disabled={$store.busy} onclick={()=>store.send({action:'allow',value:!info.allow})}>{info.allow?L.practiceStop:L.practiceAllow}</button>
 {#if members.length>=5}
 <button class="btn" aria-expanded={$store.war??false} onclick={store.war}>{L.practiceWar} {info.ready}/5 · {info.active}/5</button>
 {#if $store.war}<b>{L.practiceCounts} · {info.ready}/5 · {info.active}/5</b><small>{L.practiceRules} {!info.age?L.practiceAge:info.eligible?L.practiceEligible:L.practicePending}</small>{/if}
 {/if}
 {/if}
 {#if $store.busy}<span role="status">…</span>{/if}
 {#if $store.error}<span role="alert">{L.practiceError}</span><button class="btn" onclick={()=>store.open()}>{L.retry}</button>{/if}
 {/if}
</div>
<style>
.practice{display:grid;gap:8px;grid-template-columns:minmax(0,1fr);overflow-wrap:anywhere}
button,select{min-height:44px;max-width:100%;white-space:normal}
select{background: var(--surface-2);color:var(--ink);border:1px solid transparent;border-radius: var(--radius-sm);padding:8px}
small{line-height:1.5}
strong{text-align:center;background:var(--surface-2);padding:10px;border-radius: var(--radius-sm)}
</style>
