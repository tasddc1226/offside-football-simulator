<script lang="ts">
 import ShareFormat from './share/ShareFormat.svelte';
 import {exportCard,download} from './share/exportCard.js';
 import {shareStep,shareFailure} from '@offside/app-core/shareActions';
 const kind='numbers' as const;
 let story=$state(false);
 import {rankCaption,rankRecord} from '@offside/app-core/shareArt';
 import {accountCache} from './account-state.svelte.js';
 let improved=$state(false),busy=$state(false);

 import type {RnBoard,RnBook} from '@offside/contracts';
 import {getRnBoard,getRnBook} from '@offside/app-core/api/client';
 import {rnMedal,rnTrophy,rnBadge,rnAwards,rnItemClub,rnDay,rnCollection,rnSeasons} from '@offside/app-core/retiredWall';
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
 if(r.ok){book=r.data;improved=!!(mine&&r.data&&rankRecord(accountCache.value,r.data.owner.rank))}else error=r.error.code==='PROFILE_REQUIRED'?L.rnLogin:L.loadFailed;
 });
 else void getRnBoard(page,season<0?null:season).then(r=>{
 if(!live)return;
 if(r.ok)board=r.data;else error=L.loadFailed;
 });
 return ()=>{live=false};
 });
 async function share(b:RnBook){
 if(busy)return;
 busy=true;shareError=false;shareStep(kind,'click');let made=false;
 try{
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext('2d')!;
 const bg=ctx.createLinearGradient(0,0,960,1080);bg.addColorStop(0,'#175a42');bg.addColorStop(1,'#071610');
 ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1080);
 ctx.strokeStyle='#caa25a';ctx.lineWidth=4;ctx.strokeRect(40,40,1000,1000);
 ctx.textAlign='center';
 function line(text:string,y:number,size:number,color='#fff'){
 ctx.fillStyle=color;ctx.font='bold '+size+'px sans-serif';ctx.fillText(text,540,y,880)}
 line('OFFSIDE   /   '+L.rnName,140,44);
 ctx.save();ctx.translate(380,145);ctx.scale(8,8);
 for(const [color,path] of rnTrophy){ctx.fillStyle=color;ctx.fill(new Path2D(path))}
 ctx.restore();
 line(b.owner.nickname||L.guest,518,58);
 line(String(b.owner.lifetime),714,205,'#ffce66');line('★ '+rnBadge(b.owner.lifetime),796,49,'#ffce66');
 line(L.lifetime+' #'+b.owner.rank+'   ·   '+L.sumClubs+' '+rnCollection(b).progress,890,40);
 line('offside-lab.com',968,32);
 const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done));
 if(!blob)throw new Error();
 const file=await exportCard(new File([blob],'offside-record.png',{type:'image/png'}),kind,story,rankCaption(b.owner.lifetime,improved));made=true;
 if(navigator.canShare?.({files:[file]})){
 try {shareStep(kind,'sheet');await navigator.share({files:[file]});shareStep(kind,'returned');return}
 catch(e){shareFailure(kind,e);if(e instanceof Error&&e.name==='AbortError')return}
 }
 {const url=URL.createObjectURL(file);download(kind,url,file.name,true);setTimeout(()=>URL.revokeObjectURL(url),30000)}
 }catch{if(!made)shareStep(kind,'make_fail');shareError=true}finally{busy=false}
 }
</script>
{#snippet cup()}
 <svg aria-hidden="true" viewBox="0 0 40 40" width="92" height="92" shape-rendering="crispEdges">
 {#each rnTrophy as [fill,d] (d)}<path {fill} {d}/>{/each}
 </svg>
{/snippet}
{#snippet awards(total:number)}
 {@const all=rnAwards()}
 {@const next=all.find(a=>a.n>total)}
 <div class="awards">
 <div class="split"><h3>{L.rnAwards}</h3><b>{all.filter(a=>a.n<=total).length} / {all.length}</b></div>
 <div class="badges">{#each all as a (a.n)}
 <span class:earned={total>=a.n} class:next={a.n===next?.n}>{total>=a.n?'★':'☆'} {a.n} · {a.title}</span>
 {/each}</div>
 {#if next}
 <div class="split"><span>{L.rnNext} · <b>{next.title}</b></span><b>{total} / {next.n}</b></div>
 <div class="rn-progress"><div style:width={100*total/next.n+'%'}></div></div>
 {:else}<b>{L.rnDone}</b>{/if}
 </div>
{/snippet}
<div class="book" bind:this={top}>
{#if !details}
 <label class="split"><b>{L.board}</b> <select aria-label={L.season} bind:value={season} onchange={()=>page=1}>{#each rnSeasons(now) as opt (opt.value)}<option value={opt.value}>{opt.label}</option>{/each}</select></label>
 <p class="muted">{L.rnLead}</p>
{:else if !mine}
 <button class="btn" onclick={()=>{anchor=null;move()}}>‹ {L.rnBack}</button>
{/if}
{#if error}<p role="alert">{error}</p>
{:else if board}
 <div>
 {#each board.rows as row, idx (row.anchor ?? idx)}
 {@const medal=rnMedal(row.rank)}
 <button class="entry owner" class:podium={!!medal} style:--medal={medal} disabled={!row.anchor} onclick={()=>{anchor=row.anchor;move()}}>
 <strong class="rank">{row.rank}</strong><span><b>{row.nickname||L.guest}</b><small>★ {rnBadge(row.lifetime)}</small></span>
 <div class="score"><b>{row.count}</b><small>{L.sumRetired}</small></div>{row.anchor?'›':''}
 </button>
 {:else}<p>{L.noRows}</p>{/each}
 </div>
 {#if board.pages>1}<div class="pages"><button class="btn" disabled={page===1} onclick={()=>{page--;move()}}>{L.rnPrev}</button>{page} / {board.pages}<button class="btn" disabled={page>=board.pages} onclick={()=>{page++;move()}}>{L.rnForward}</button></div>{/if}
{:else if book && collection}
 {@const owner=book.owner}
 <div class="hero">
 <div class="split"><b>OFFSIDE</b><b>{L.lifetime} #{owner.rank}</b></div>
 <div class="feature">
 <div><h3>{owner.nickname||L.guest}</h3>
 <strong>{owner.lifetime}</strong> {L.rnName}
 <div class="title">★ {rnBadge(owner.lifetime)}</div></div>
 {@render cup()}
 </div>
 <div class="split foot"><span>{L.firstRn}</span><b>{collection.first}</b></div>
 </div>
  {#if mine}<b>★ {rankCaption(owner.lifetime,improved)}</b><ShareFormat {busy} {story} change={(v)=>story=v}/><button class="btn btn-primary" disabled={busy} onclick={()=>book&&share(book)}>{L.rnShare}</button>{#if shareError}<p role="alert">{L.shareFailed}</p>{/if}{/if}
 {@render awards(owner.lifetime)}
 <div class="split"><h3>{L.rnClubs}</h3><b>{collection.progress}</b></div>
 <select aria-label={L.rnClubs} bind:value={league}><option value="">{L.rnAll}</option>
 {#each collection.leagues as g (g.league)}<option value={g.league}>{g.league} · {g.clubs.filter(c=>c.count).length}/{g.clubs.length}</option>{/each}</select>
 {#each collection.leagues.filter(g=>g.league===league) as g (g.league)}
 <div class="grid">{#each g.clubs as c (c.clubId)}<span class:earned={c.count>0}><ClubMark name={rnItemClub(c.clubId)} id={c.clubId} size={20}/><span>{rnItemClub(c.clubId)}</span><b>{c.count}</b></span>{/each}</div>
 {/each}
 <div>{#each collection.seasons as [s,n] (s)}<div class="season">{teamSeasonLabel(s)} · {n}</div>
 {#each book.items.filter(i=>i.season===s) as i (i.clubId+'-'+i.number)}
 <button class="entry" disabled={!i.careerId} onclick={()=>i.careerId&&openPublicLegendById(i.careerId)}>
 <ClubMark name={rnItemClub(i.clubId)} id={i.clubId} size={28}/><span>{i.name||L.anonymous}<small>{rnItemClub(i.clubId)} · {rnDay(i.grantedAt)}</small></span><strong>#{i.number}</strong>{i.careerId?'›':''}
 </button>{/each}{/each}</div>
{:else if book===null}<p>{mine?L.noBook:L.noRows}</p>
 {#if mine}<div class="empty-cup">{@render cup()}</div>{@render awards(0)}{/if}
{:else}<Skeleton rows={4}/>{/if}
</div>
<style>
.book{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;scroll-margin-top:110px;overflow-wrap:anywhere;font-size:var(--fs-body2)}
button,select{min-height:44px}select{background:var(--surface-2);border:1px solid transparent;font:inherit;color:inherit;border-radius: var(--radius-sm);padding:8px;max-width:100%}
p,h3{margin:0;line-height:1.5}
.entry,.pages{display:flex;align-items:center;gap:10px}
.entry{width:100%;padding:12px 2px;border:0;border-bottom:1px solid var(--line);background:none;color:inherit;font:inherit;text-align:left}
.entry:disabled{opacity:1;cursor:default}.entry span{flex:1;min-width:0}
small{display:block;color:var(--muted);margin-top:3px}.pages{justify-content:space-between}

label.split select{width:55%}.split,.feature,.grid>span{display:flex;align-items:center;justify-content:space-between;gap:8px}
.split>b:last-child{flex-shrink:0;font-variant-numeric:tabular-nums}
.hero{padding:16px;border-radius: var(--radius-md);display:grid;gap:14px;background:radial-gradient(circle at 84% 53%,#25765780,transparent 40%),repeating-linear-gradient(115deg,#ffffff04 0 18px,transparent 18px 38px),linear-gradient(135deg,#114735,#08211b);color:#fff;border:1px solid #bd994e}
.hero>.split:first-child{color:#ffdb82;font-size:13px}.hero>.split:first-child b:first-child{letter-spacing:2px;font-style:italic}
.hero strong{font:700 48px var(--display);color:#ffdc78}
.feature h3{font-size:18px}.feature :global(svg){flex-shrink:0;width:35%;height:auto;max-width:116px}
.title{color:#ffdc78;font-weight:700}.foot{border-top:1px solid #ffffff38;padding-top:11px;font-size:12px}
.awards{display:grid;gap:10px;padding-block:8px 16px;border-bottom:1px solid var(--line)}
.badges{display:flex;flex-wrap:wrap;gap:6px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(138px,100%),1fr));gap:6px}
.badges span,.grid>span,.season{background:var(--surface-2);padding:8px;border-radius: var(--radius-sm);font-size:var(--fs-caption)}
.grid>span span{flex:1}.grid>span>*{min-width:0}.grid>span b{flex-shrink:0}
span.earned{background:#154634;color:#ffdf91}.season{font-weight:bold;margin-top:12px}
span.next{box-shadow:inset 0 0 0 1px #b5893b}
.rn-progress{height:7px;background:var(--line);border-radius:5px;overflow:hidden}
.rn-progress div{background:linear-gradient(90deg,#cb8933,#ffda75);height:100%;border-radius:5px}
.rank{width:32px;height:32px;display:grid;place-items:center;font-variant-numeric:tabular-nums}
.owner{padding:10px 8px}.owner.podium{border:1px solid color-mix(in srgb,var(--medal) 44%,var(--line));background:linear-gradient(110deg,color-mix(in srgb,var(--medal) 13%,var(--surface)),var(--surface));border-radius: var(--radius-sm);margin-bottom:7px}
.podium .rank{border-radius:50%;background:var(--medal);color:#312315;box-shadow:inset 0 0 0 2px #0002,inset 0 0 0 4px #fff5}
.score{text-align:right;max-width:32%}.score b{font:700 22px var(--display)}.score small{margin:0}
.empty-cup{text-align:center;order:-1}
.entry:enabled:hover{background-color:var(--surface-2)}
</style>
