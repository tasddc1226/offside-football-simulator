<script lang="ts">
 import {loader} from '../load.svelte.ts';
 import Load from '../ui/Load.svelte';
 import {post,clearApiCache} from '../api.ts';
 type Report={profile:string;id:string;reported:string};
 const labels={view:'소개 노출',open:'만들기 열기',pick:'사진 선택',crop:'사진 편집 완료',consent:'전송 동의',request:'생성 요청',success:'생성 성공',failure:'생성 실패·거절',apply:'선수에 적용'};
 type Data={steps?:Record<string,number>;purchases?:number;daily:{day:string;total:number;generated:number;failed:number;blocked:number;invalid:number;sensitive:number;unsafe:number;face:number;limited:number;mills:number}[];reports:Report[];actors:{profile:string;attempts:number;blocked:number}[];stops:string[];spent:number;limit:number;configured:boolean;sales:boolean;web:boolean};
 let {days,tick}:{days:number;tick:number}=$props();
 let revision=$state(0), busy=$state(false), message=$state(''), preview=$state<{id:string;image:string}>();
 const path='/v1/admin/portraits';
 const res=loader<Data>(()=>path+'?days='+days,()=>tick+revision);
 const usd=(n:number)=>'$'+(n/1000).toFixed(3);
 async function run(body:Record<string,unknown>,question?:string){
  if(busy||(question&&!window.confirm(question)))return;
  busy=true;message='';preview=undefined;
  const r=await post<{image?:string}>(path,body);
  busy=false;
  if(!r.ok){message='처리하지 못했습니다. 새로고침 후 다시 시도하세요. ('+r.status+')';return}
  if(r.data.image){preview={id:String(body.profile)+body.id,image:r.data.image};return}
  message='반영했습니다.';clearApiCache();revision++;
 }
</script>
{#snippet control(d:Data,scope:string,name:string)}
 {@const paused=d.stops.includes(scope)}
 {@const action=paused?'제한 해제':'중지'}
 <button disabled={busy} class:danger={!paused} onclick={()=>run({action:'stop',scope,paused:!paused},(name==='계정'?scope:name)+' '+action+' 처리를 할까요?')}>{name} {action}</button>
{/snippet}
<div class="ops">
 {#if message}<strong role="status">{message}</strong>{/if}
 <Load r={res.r}>
 {#snippet children(d)}
 {@const full=d.spent+56>d.limit}
 {@const active=d.configured&&!full&&!d.stops.includes('generation')}
 {@const selling=active&&d.sales&&!d.stops.includes('sales')}
 {#if d.steps}
 <section>
 <h2>AI 초상화 이용 · 최근 {days}일</h2>
 <small>분석에 동의한 이용자의 단계별 고유 계정 수입니다. 기존 사진과 보관함을 통해 중간 단계부터 시작할 수 있어요.</small>
 {#each Object.entries(labels) as [key,label] (key)}
 <div class="row"><span>{label}</span><b>{d.steps['portrait_'+key]??0}명</b></div>
 {/each}
 <div class="row"><span>전체 구매 · 테스트 및 환불 제외</span><b>{d.purchases??0}건</b></div>
 </section>
 {/if}
 <section>
 <h2>이번 달 예상 비용 · UTC</h2>
 <b>{usd(d.spent)} / ${d.limit/1000}</b>
 <progress max={d.limit} value={d.spent} aria-label="예상 비용 사용률"></progress>
 {#if d.spent>=d.limit/2}<strong class:danger={full||d.spent>=d.limit*.8} role="alert">{full?'잔여 예산 부족 · 생성과 판매 자동 중지':d.spent>=d.limit*.8?'예산 80% 이상 사용':'예산 50% 이상 사용'}</strong>{/if}
 <small>집계 시작 이후 검사 $0.002, 생성 시도 $0.054를 더합니다. 진행 중인 예약을 포함하며 실제 청구액과 다를 수 있습니다.</small>
 <div class="row"><b>생성 {active?'허용':'중지'}</b>{@render control(d,'generation','생성')}</div>
 <div class="row"><b>앱 판매 {selling?'허용':'중지'} · 웹 판매 {selling&&d.web?'허용':'중지'}</b>{@render control(d,'sales','판매')}</div>
 <small>생성을 중지하면 새 판매도 막습니다. 이미 시작한 결제와 생성은 완료될 수 있습니다. 제한 해제 후에도 서버 설정과 예산 한도가 적용됩니다.</small>
 </section>
 <section>
 <h2>신고 검토 · 최대 50건</h2>
 <small>신고된 결과만 열 수 있습니다. 열람과 처리 기록이 남습니다.</small>
 {#each d.reports as r (r.profile+r.id)}
 <article>{r.profile}<small>{new Date(r.reported).toLocaleString('ko-KR')}</small>
 {#if preview?.id===r.profile+r.id}<img src={preview.image} alt="신고된 도트 초상화" width="160" height="160"/><button onclick={()=>preview=undefined}>닫기</button>
 {:else}<button disabled={busy} onclick={()=>run({action:'review',profile:r.profile,id:r.id,decision:'view'})}>결과 보기</button>{/if}
 <div class="row">
 <button disabled={busy} onclick={()=>run({action:'review',profile:r.profile,id:r.id,decision:'dismiss'},'결과를 유지하고 신고를 종결할까요?')}>신고 종결</button>
 <button class="danger" disabled={busy} onclick={()=>run({action:'review',profile:r.profile,id:r.id,decision:'delete'},'이 보관함 결과를 영구 삭제할까요? 복구할 수 없습니다.')}>결과 삭제</button>
 {@render control(d,r.profile,'계정')}
 </div></article>
 {:else}대기 중인 신고가 없습니다.{/each}
 </section>
 <section><h2>일별 처리 · 한국 시간</h2>
 {#each d.daily as row (row.day)}
 <article>
 <div class="row"><b>{row.day} · {row.total}건</b>{usd(row.mills)}</div>
 <div>성공 {row.generated} · 실패 {row.failed} · 차단 {row.blocked}</div>
 <small>형식 {row.invalid} · 얼굴 {row.face} · 개인정보 {row.sensitive} · 유해 {row.unsafe} · 제한 {row.limited}</small>
 </article>
 {:else}집계된 요청이 없습니다.{/each}
 </section>
 <section><h2>계정별 생성·판매 제한</h2>
 {#each d.stops.filter(s=>s.startsWith('prf_')) as id (id)}
 <article>{id}{@render control(d,id,'계정')}</article>
 {:else}제한한 계정이 없습니다.{/each}
 <h2>차단 횟수 순 · 최대 30명</h2>
 {#each d.actors as a (a.profile)}
 <article>{a.profile}<div class="row">시도 {a.attempts} · 차단 {a.blocked}{@render control(d,a.profile,'계정')}</div></article>
 {:else}기록이 없습니다.{/each}</section>
 {/snippet}
 </Load>
</div>
<style>
 .ops,section,article{display:grid;gap:12px;min-width:0;overflow-wrap:anywhere;align-content:start}
 section{padding:16px;border:1px solid var(--border);border-radius:16px;background:var(--surface)}
 article{border-top:1px solid var(--border);padding-top:12px;font-variant-numeric:tabular-nums}
 h2{font-size:17px;margin:0}
 .row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
 button{border:1px solid var(--border);border-radius:10px;padding:8px 14px;min-height:44px;color:var(--text);background:var(--surface);cursor:pointer;font-weight:600}
 button:disabled{opacity:.5}
 .danger{color:var(--bad)}
 small{color:var(--text-2);line-height:1.6}
 progress{width:100%;accent-color:var(--good)}
 @media(min-width:1000px){.ops{grid-template-columns:repeat(2,minmax(0,1fr))}.ops>strong{grid-column:1/-1}}
</style>
