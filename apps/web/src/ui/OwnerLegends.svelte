<script lang="ts">
 import type {RnBoard,RnBook} from '@offside/contracts';
 import {getRnBoard,getRnBook} from '@offside/app-core/api/client';
 import {rnBadge,rnAwards,rnItemClub,rnDay,rnCollection,rnSeasons} from '@offside/app-core/retiredWall';
 import {teamSeasonLabel} from '@offside/app-core/seasonName';
 import {hofRnText as L} from '@offside/app-core/i18n/ko/hofRn';
 import {openPublicLegendById} from './legend.js';
 import Skeleton from './Skeleton.svelte';
 import ClubMark from './ClubMark.svelte';
 let {mine,now}:{mine:boolean;now:string}=$props();
 let page=$state(1),season=$state(-1),anchor=$state<string|null>(null),league=$state(''),shareError=$state(false);
 let board=$state.raw<RnBoard>(),book=$state.raw<RnBook|null>(),error=$state('');
 let details=$derived(mine||anchor!==null);
 let collection=$derived(book?rnCollection(book):null);
 let top:HTMLDivElement;
 function move(){top.scrollIntoView({block:'start'})}
 $effect(()=>{
 let live=true;
 error='';book=undefined;board=undefined;shareError=false;league='';
 if(details)void getRnBook(anchor).then(r=>{
 if(!live)return;
 if(r.ok)book=r.data;else error=r.error.code==='PROFILE_REQUIRED'?L.rnLogin:L.loadFailed;
 });
 else void getRnBoard(page,season<0?null:season).then(r=>{
 if(!live)return;
 if(r.ok)board=r.data;else error=L.loadFailed;
 });
 return ()=>{live=false};
 });
 async function share(b:RnBook){
 shareError=false;
 try{
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext('2d')!;
 const bg=ctx.createLinearGradient(0,0,960,1080);bg.addColorStop(0,'#175a42');bg.addColorStop(1,'#071610');
 ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1080);
 ctx.strokeStyle='#caa25a';ctx.lineWidth=4;ctx.strokeRect(40,40,1000,1000);
 ctx.textAlign='center';
 function line(text:string,y:number,size:number,color='#fff'){
 ctx.fillStyle=color;ctx.font='bold '+size+'px sans-serif';ctx.fillText(text,540,y,880)}
 line('OFFSIDE   /   '+L.rnName,160,46);line(b.owner.nickname||L.guest,320,72);
 line(String(b.owner.lifetime),610,290,'#ffce66');line('★ '+rnBadge(b.owner.lifetime),735,64,'#ffce66');
 line(L.lifetime+' #'+b.owner.rank+'   ·   '+L.sumClubs+' '+rnCollection(b).progress,865,42);
 line('offside-lab.com',969,34);
 const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done));
 if(!blob)throw new Error();
 const file=new File([blob],'offside-record.png',{type:'image/png'});
 if(navigator.canShare?.({files:[file]})){
 try {await navigator.share({files:[file]});return}
 catch(e){if(e instanceof Error&&e.name==='AbortError')return}
 }
 {const url=URL.createObjectURL(file);Object.assign(document.createElement('a'),{href:url,download:file.name}).click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
 }catch(e){if(!(e instanceof Error&&e.name==='AbortError'))shareError=true}
 }
</script>
<div class="book" bind:this={top}>
{#if !details}
 <label>{L.season} <select bind:value={season} onchange={()=>page=1}>{#each rnSeasons(now) as opt (opt.value)}<option value={opt.value}>{opt.label}</option>{/each}</select></label>
 <p class="muted">{L.rnLead}</p>
{:else if !mine}
 <button class="btn" onclick={()=>{anchor=null;move()}}>‹ {L.rnBack}</button>
{/if}
{#if error}<p role="alert">{error}</p>
{:else if board}
 <div>
 {#each board.rows as row, idx (row.anchor ?? idx)}
 <button class="entry" disabled={!row.anchor} onclick={()=>{anchor=row.anchor;move()}}>
 <strong>#{row.rank}</strong><span>{row.nickname||L.guest}<small>★ {rnBadge(row.lifetime)}</small></span>
 <b>{row.count} {L.sumRetired}</b>{row.anchor?'›':''}
 </button>
 {:else}<p>{L.noRows}</p>{/each}
 </div>
 {#if board.pages>1}<div class="pages"><button class="btn" disabled={page===1} onclick={()=>{page--;move()}}>{L.rnPrev}</button>{page} / {board.pages}<button class="btn" disabled={page>=board.pages} onclick={()=>{page++;move()}}>{L.rnForward}</button></div>{/if}
{:else if book && collection}
 {@const owner=book.owner}
 <div class="hero">
 <b>OFFSIDE · {L.lifetime} #{owner.rank}</b>
 <h3>{owner.nickname||L.guest}</h3>
 <div><strong>{owner.lifetime}</strong> {L.rnName}</div>
 <b>★ {rnBadge(owner.lifetime)}</b>
 <div>{L.firstRn} · {collection.first}</div>
 </div>
 {#if mine}<button class="btn btn-primary" onclick={()=>book&&share(book)}>{L.rnShare}</button>{#if shareError}<p role="alert">{L.shareFailed}</p>{/if}{/if}
 <h3>{L.rnAwards}</h3>
 <div class="badges">{#each rnAwards() as a (a.n)}<span class:earned={owner.lifetime>=a.n}>{owner.lifetime>=a.n?'★':'☆'} {a.n} · {a.title}</span>{/each}</div>
 <small>{collection.next?L.rnNext+' · '+owner.lifetime+' / '+collection.next.n:L.rnDone}</small>
 <h3>{L.rnClubs} · {collection.progress}</h3>
 <select aria-label={L.rnClubs} bind:value={league}><option value="">{L.rnAll}</option>
 {#each collection.leagues as g (g.league)}<option value={g.league}>{g.league} · {g.clubs.filter(c=>c.count).length}/{g.clubs.length}</option>{/each}</select>
 {#each collection.leagues.filter(g=>g.league===league) as g (g.league)}
 <div class="grid">{#each g.clubs as c (c.clubId)}<span class:earned={c.count>0}>{rnItemClub(c.clubId)} · {c.count}</span>{/each}</div>
 {/each}
 <div>{#each collection.seasons as [s,n] (s)}<div class="season">{teamSeasonLabel(s)} · {n}</div>
 {#each book.items.filter(i=>i.season===s) as i (i.clubId+'-'+i.number)}
 <button class="entry" disabled={!i.careerId} onclick={()=>i.careerId&&openPublicLegendById(i.careerId)}>
 <ClubMark name={rnItemClub(i.clubId)} id={i.clubId} size={28}/><span>{i.name||L.anonymous}<small>{rnItemClub(i.clubId)} · {rnDay(i.grantedAt)}</small></span><strong>#{i.number}</strong>{i.careerId?'›':''}
 </button>{/each}{/each}</div>
{:else if book===null}<p>{mine?L.noBook:L.noRows}</p>
 {#if mine}<h3>{L.rnAwards}</h3><div class="badges">{#each rnAwards() as a (a.n)}<span>☆ {a.n} · {a.title}</span>{/each}</div>{/if}
{:else}<Skeleton rows={4}/>{/if}
</div>
<style>
.book{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;scroll-margin-top:110px;overflow-wrap:anywhere;font-size:var(--fs-body2)}
button,select{min-height:44px}select{background:var(--surface-2);border:1px solid var(--line);font:inherit;color:inherit;border-radius:12px;padding:8px;max-width:100%}
p,h3{margin:0;line-height:1.5}
.entry,.pages{display:flex;align-items:center;gap:10px}
.entry{width:100%;padding:12px 2px;border:0;border-bottom:1px solid var(--line);background:none;color:inherit;font:inherit;text-align:left}
.entry:disabled{opacity:1;cursor:default}.entry span{flex:1;min-width:0}
small{display:block;color:var(--muted);margin-top:3px}.pages{justify-content:space-between}
.hero{padding:22px;border-radius:16px;display:grid;gap:7px;background:linear-gradient(135deg,#185941,#081a13);color:#fff;border:1px solid #bd994e}
.hero strong{font:700 48px var(--display)}.hero b,.hero strong{color:#ffcf70}
.badges{display:flex;flex-wrap:wrap;gap:6px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.badges span,.grid span,.season{background:var(--surface-2);padding:8px;border-radius:8px;font-size:var(--fs-caption)}
span.earned{background:#154634;color:#ffda85}.season{font-weight:bold;margin-top:12px}
</style>
