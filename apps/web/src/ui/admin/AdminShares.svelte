<script lang="ts">
 import type {ShareReport} from '@offside/contracts';
 import {cachedGet} from '@offside/app-core/api/transport';
 import {shareText as L} from '@offside/app-core/i18n/ko/share';
 type Action=ShareReport['actions'][number];
 let days=$state(28), platform=$state<Action['platform']>('all'), report=$state.raw<ShareReport>(), failed=$state(false),retry=$state(0);
 const kinds=['career','player','numbers','team','recap','daily','friend','guild','lounge'] as const;
 const trafficKeys=['sessions','reached','fresh','starts','retired','store'] as const;
 const stages=['made','story','make_fail','sheet','returned','cancel','copy','save','posted','fail','fail_link','fail_native','fail_copy'] as const;
 const fmt=(v:number)=>v.toLocaleString();
 $effect(()=>{
  const attempt=retry;
  let current=true;
  report=undefined;failed=false;
  void cachedGet<ShareReport>('/v1/admin/share-report?days='+days,300000).then(r=>{
   if(!current||attempt!==retry)return;
   if(r.ok)report=r.data;else failed=true;
  });
  return ()=>{current=false};
 });
 const groups=$derived.by(()=>kinds.map(kind=>{
 const rows=report?.actions.filter(a=>a.kind===kind&&a.platform===platform)??[];
 const clicks=rows.find(a=>a.step==='click');
 const values=stages.map(s=>{
 const key=kind!=='career'?s:({sheet:'preview',returned:'native_success',copy:'copy_success',fail:'failure'} as Record<string,string>)[s]??s;
 return {s,value:rows.find(a=>a.step===key)?.count??0};
 }).filter(x=>x.value);
 return {kind,clicks:clicks?.count??0,users:clicks?.users??0,values};
 }).filter(g=>g.clicks||g.values.length).sort((a,b)=>b.clicks-a.clicks));
</script>
<section class="shares" aria-label={L.sminsight}>
 <div class="row"><h2>{L.sminsight}</h2><select aria-label={L.sminsight} bind:value={days}><option value={7}>{L.smseven}</option><option value={28}>{L.smmonth}</option></select></div>
 {#if failed}<button class="btn" onclick={()=>retry++}>{L.smretry}</button>
 {:else if !report}<p role="status">{L.smloading}</p>
 {:else}
 <div class="muted">{report.start} – {report.end} · KST / GA4</div>
 <div class="totals"><div>{L.smtaps}<strong>{fmt(report.clicks)}</strong></div><div>{L.smpeople}<strong>{fmt(report.users)}</strong></div></div>
 <p>{L.smdelayed}</p>
 {#if report.limited}<b>{L.smlimited}</b>{/if}
 <div class="row"><h3>{L.smactions}</h3><select aria-label={L.smplatform} bind:value={platform}><option value="all">{L.small}</option><option value="web">Web</option><option value="android">Android</option><option value="ios">iOS</option></select></div>
 {#each groups as g (g.kind)}
 <details open={g.kind==='career'}>
 <summary><b>{L[`sm${g.kind}`]}</b> · {L.smtaps} {fmt(g.clicks)} · {L.smpeople} {fmt(g.users)}</summary>
 <dl>{#each g.values as item (item.s)}<div><dt>{L[`sm${item.s}`]}</dt><dd>{fmt(item.value)}</dd></div>{/each}</dl>
 </details>
 {:else}<p>{L.smnone}</p>{/each}
 <p>{L.smcaution}</p>
 <h3>{L.smincoming} · {L.small}</h3>
 {#each report.traffic as t (t.kind)}
 <article><b>{L[`sm${t.kind}`]}</b>
 <dl>{#each trafficKeys as k (k)}
 <div><dt>{L[`sm${k}`]}</dt><dd>{fmt(t[k==='reached'?'users':k])}</dd></div>
 {/each}</dl></article>
 {:else}<p>{L.smnone}</p>{/each}
 <p>{L.smshareVisit}</p>
 {/if}
</section>
<style>
.shares{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;overflow-wrap:anywhere;font-size:var(--fs-body2)}
.row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
p,h2,h3,dd,dl{margin:0}p,dt{color:var(--muted);line-height:1.6;font-size:var(--fs-caption)}
h3{margin-top:8px}
select{max-width:100%;font:inherit;color:inherit;min-height:44px;padding:8px;background:var(--surface-2);border-radius:10px;border:1px solid var(--line)}
.totals,dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.totals div{border-radius:14px;background:#123e33;color:#eafff5;padding:14px}
strong{display:block;font:700 30px var(--display);color:#ffda83;margin-top:6px}
details,article{border:1px solid var(--line);border-radius:12px;padding:0 12px}
article{padding-top:12px}summary{cursor:pointer;min-height:46px;padding:14px 0}
dl{grid-template-columns:repeat(auto-fit,minmax(min(98px,100%),1fr));padding:12px 0}
dd{font-weight:bold;font-variant-numeric:tabular-nums;font-size:18px}
</style>
