<script lang="ts">
  import type { KpiReport } from '@offside/contracts';
  import { indexRows } from '../kpi.ts';
  import { firstCareer, type Path } from '../firstCareer.ts';
  let { report }: { report: KpiReport } = $props();
  const idx = $derived(indexRows(report));
  const days = $derived(report.days.slice().reverse());
  let picked = $state('');
  let platform = $state('all');
  let path = $state<Path>('first_run');
  const day = $derived(days.includes(picked) ? picked : days[0] ?? '');
  const result = $derived(firstCareer(idx,day,path,platform));
  const pct=(x:number|null)=>x===null?'—':(x*100).toFixed(1)+'%';
  const modes = [{key:'first_run',name:'첫 실행부터'},{key:'first_build',name:'선수 생성 상세'}] as const;
</script>
<section class="panel funnel" data-first-path>
 <header><h2>신규 유저 · 첫 시즌까지</h2><span>GA4 일별 · 한국시간</span></header>
 <div class="filters">
  <select aria-label="첫 방문 날짜" value={day} onchange={e=>picked=e.currentTarget.value}>
   {#each days as d (d)}<option value={d}>{d}</option>{/each}
  </select>
  <select aria-label="플랫폼" bind:value={platform}>
   <option value="all">전체 플랫폼</option><option value="web">웹</option><option value="ios">iOS</option><option value="android">Android</option>
  </select>
 </div>
 <div class="modes">
  {#each modes as m (m.key)}<button aria-pressed={path===m.key} onclick={()=>path=m.key}>{m.name}</button>{/each}
 </div>
 {#if path==='first_build'}
  <p>포지션 화면을 거친 신규 유저만 봅니다. 생성 이벤트가 없는 앱 버전은 빠져요. 기본값으로 후보를 볼 수 있어 주력·특성 단계는 제외했어요.</p>
 {/if}
 {#if !result}
  <p role="status">이 날짜의 단계별 집계가 아직 없거나 불완전합니다. 다른 날짜를 선택해 주세요.</p>
 {:else if !result.base}
  <p role="status">{result.first?'첫 방문·실행 '+result.first+'명 중 포지션 화면까지 연결된 기록이 없어요. 수집 여부를 확인하세요.':'첫 방문·실행 기록이 없어요.'}</p>
 {:else}
  <div class="summary" aria-live="polite">
   <strong>{pct(result.done/result.base)}</strong>
   <div>첫 시즌 완료 <b>{result.done} / {result.base}명</b>
    {#if result.largest}<span>가장 많이 멈춘 곳 · {result.largest.label} 전 {result.largest.lost}명</span>{/if}
   </div>
  </div>
  <table aria-label="첫 시즌 단계별 전환">
   <thead><tr><th>단계</th><th>도달</th><th>직전 대비</th><th>미진행</th></tr></thead>
   <tbody>
   {#each result.steps as s (s.label)}
    <tr class:largest={s===result.largest}>
     <th scope="row">{s.label}<i aria-hidden="true"><em style:width={s.share*100+'%'}></em></i></th>
     <td>{s.n}명</td><td>{pct(s.rate)}</td><td>{s.lost===null?'—':s.lost+'명'}</td>
    </tr>
   {/each}
   </tbody>
  </table>
  {#if result.base<30}<p>대상이 30명 미만입니다. 한두 명의 행동으로 비율이 크게 달라질 수 있어요.</p>{/if}
 {/if}
 <p>같은 날 같은 GA4 사용자가 각 단계를 30분 안에 차례로 거친 경우입니다. 미진행에는 자정 경과와 측정 누락도 포함돼요. 같은 선수인지까지는 구분하지 않습니다.</p>
 <p>위 배포 시각과 별개로 매일 어제와 그제를 갱신합니다. 최근 수치는 바뀔 수 있어요.</p>
</section>
<style>
 .funnel{font-variant-numeric:tabular-nums;scroll-margin-top:70px}
 header,.filters,.summary,.modes{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
 header{justify-content:space-between}
 header span,p,.summary span{color:var(--text-2);font-size:13px;line-height:1.55}
 p{margin:12px 0 0}
 .filters,.modes{margin:14px 0 0}
 select,button{flex:1;min-width:0;min-height:44px;padding:6px;border-radius:9px;border:1px solid var(--grid);background:var(--surface);color:var(--text);font:inherit;font-size:14px;cursor:pointer}
 .modes{background:var(--bg);border-radius:12px;padding:4px;gap:4px}
 button{border:0;background:transparent;font-weight:650}
 button[aria-pressed=true]{background:var(--text);color:var(--surface)}
 .summary{margin:18px 0;gap:8px 20px}
 .summary strong{font-size:34px;letter-spacing:-.04em}
 .summary div{font-size:14px}
 .summary span{display:block;margin-top:4px}
 table{width:100%;border-collapse:collapse;font-size:14px}
 td,th{border-bottom:1px solid var(--grid);text-align:right;padding:11px 0}
 th:first-child{text-align:left;width:40%}
 thead{color:var(--text-2);font-size:12px}
 i,em{display:block;height:5px;border-radius:8px;background:var(--grid)}
 i{margin-top:6px;width:95%}
 em{background:var(--s1)}
 .largest td:last-child{font-weight:800}
 .largest em{background:var(--s2)}
 @media(max-width:520px){.funnel{padding:12px}table,select,button{font-size:13px}th:first-child{width:36%}.filters{gap:4px}}
</style>
