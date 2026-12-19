<script lang="ts">
 import FirstCareer from '../ui/FirstCareer.svelte';
 import type { ImpactReport,KpiReport } from '@offside/contracts';
 import { loader } from '../load.svelte.ts';
 import Load from '../ui/Load.svelte';
 import {engagement,compare,daily,kst,align,releases,type Line} from '../impact.ts';
 let {tick}: {days:number;tick:number}=$props();
 const now=Date.now();
 const versions=releases(import.meta.env.VITE_RELEASES,now);
 let at=$state(versions[0]?.at??Math.floor((now-14400000)/300000)*300000);
 let custom=$state(kst(at));
 const live=loader<ImpactReport>(()=>'/v1/admin/impact?at='+at,()=>tick);
 const metrics=loader<KpiReport>(()=>'/v1/admin/kpi?days=90',()=>tick);
 const topic:Record<string,string>={ads:'광고',pay:'결제',growth:'성장',injury:'부상',bug:'오류',other:'기타'};
 const fmt=(n:number|null,unit:string)=>n===null?'—':n.toLocaleString('ko-KR',{maximumFractionDigits:unit==='%'?2:1})+unit;
 const inputAt=$derived(align(Date.parse(custom+':00+09:00')));
</script>
{#snippet table(rows:Line[])}
 <table><thead><tr><th>지표</th><th>이전</th><th>이후</th><th>차이</th></tr></thead>
 <tbody>{#each rows as row (row.label)}
 {@const diff=row.after===null||row.before===null?null:row.after-row.before}
 <tr><th scope="row">{row.label}</th><td>{fmt(row.before,row.unit)}</td><td><strong>{fmt(row.after,row.unit)}</strong></td><td>{diff!==null&&diff>0?'+':''}{fmt(diff,row.unit==='%'?'%p':row.unit)}</td></tr>
 {/each}</tbody></table>
{/snippet}
<div class="page">
 <div class="panel">
 <header><h2>비교 기준 · 한국시간</h2><strong>{kst(at).replace('T',' ')}</strong></header>
 <div class="pick">
 <select aria-label="운영 릴리스" value={at} onchange={e=>{at=Number(e.currentTarget.value);custom=kst(at)}}>
 {#if !versions.some(x=>x.at===at)}<option value={at}>직접 지정</option>{/if}
 {#each versions as x (x.version)}<option value={x.at}>{x.version} · {kst(x.at).slice(5).replace('T',' ')}</option>{/each}
 </select>
 <input type="datetime-local" aria-label="기준 시각" bind:value={custom} min={kst(now-26*86400000)} max={kst(now)}/>
 <button disabled={!(inputAt<=Date.now()&&inputAt>=Date.now()-26*86400000)} onclick={()=>at=inputAt}>적용</button>
 </div>
 <p class="note">릴리스 게시 시각을 5분 단위로 올려요. 목록에 없는 배포는 직접 지정하세요. 모든 버전의 활동이 섞여 있어요.</p>
 </div>
 <Load r={live.r}>
 {#snippet children(r)}
 {#if r.windows[0]}
 {@const w=r.windows[0]}
 <section class="panel">
 <header><h2>첫 {r.minutes}분 · 재플레이</h2><span>직전 7일 같은 시간대와 비교</span></header>
 <div class="hero"><strong>{fmt(w.eligible?w.restarted/w.eligible*100:null,'%')}</strong><span>은퇴 후 30분 내 재시작<br/>{w.restarted} / {w.eligible}명</span></div>
 {@render table([compare(r.windows,'restarted','재시작률','eligible'),compare(r.windows,'joined','첫 구단 생성률','noClub'),compare(r.windows,'signups','신규 가입'),compare(r.windows,'starts','새 커리어'),compare(r.windows,'retired','은퇴')])}
 <p class="note">최대 4시간을 봐요. 각 구간의 첫 은퇴 뒤 30분을 관찰한 계정만 세요. 첫 구단은 은퇴 당시 구단이 없던 {w.noClub}명 중 {w.joined}명이 만들었어요. 건수는 하루 평균, 비율은 합산 기준이에요.</p>
 </section>
 <div class="cols">
 <section class="panel"><h2>API 응답</h2>
 {@render table([compare(r.windows,'ms','평균 시간','requests'),compare(r.windows,'slow','1초 이상','requests'),compare(r.windows,'errors','5xx 오류'),compare(r.windows,'requests','요청')])}
 <a href="#/service">느린 경로 확인 →</a></section>
 <section class="panel"><h2>게임 내 반응</h2>
 {@render table([compare(r.windows,'feedback','의견 보내기'),compare(r.windows,'comments','게시판·구단 댓글')])}
 <p class="note">게임 내 의견 · 첫 일치 키워드 기준</p>
 {#each r.topics as x (x.topic)}<span class="tag">{topic[x.topic]} {x.n}</span>{:else}접수된 의견이 없어요.{/each}
 </section></div>
 {:else}<p>첫 5분 집계가 끝난 뒤 새로고침하세요.</p>{/if}
 {/snippet}
 </Load>
 <Load r={metrics.r}>
 {#snippet children(rep)}
 {@const m=daily(rep,at)}
 {@const detail=engagement(rep,now)}
 <FirstCareer report={rep}/>
 <div class="cols">
 <section class="panel"><h2>재방문과 행동 · 일별</h2>
 {@render table([m('d1_retained','D1','retention_cohort'),m('d7_retained','D7','retention_cohort'),m('impact_goal_view','은퇴 목표 노출'),m('impact_goal_met','목표 달성','impact_goal_checked'),m('impact_goal_pick','목표 선택','impact_goal_offer'),m('impact_academy_pick','유스 선택','impact_academy_offer'),m('impact_reward_ad_earned','광고 보상','impact_reward_ad_press')])}
 <p class="note">GA4 동의 이용자 기준이에요. 선택은 버튼을 보여준 생성 화면 대비 누른 화면, 광고는 누른 횟수 대비 보상 횟수예요. 달성률은 같은 실행 중 추천 포지션으로 시작해 은퇴한 경우만 세요. D7은 8일 뒤부터 채워져요.</p></section>
 <section class="panel"><h2>유저 반응 · 하루 평균</h2>
 {@render table([m('chat','라운지'),m('store_reviews_new','스토어 리뷰'),m('support_mails','문의 메일'),m('voice_new','새 주제')])}
 <h2>새 주제와 리뷰 · 키워드별</h2>
 {@render table(Object.entries(topic).filter(([k])=>k!=='other').map(([key,label])=>m('theme_'+key,label)))}
 <p class="note">라운지·댓글 등에서 정리한 새 주제와 스토어 리뷰를 분류해요. 문의 메일은 건수만 집계해요.</p>
 <a href="#/game">게임·커뮤니티 추이 →</a></section>
 </div>
 <p class="note">배포일은 빼고 전후 최대 7일을 비교해요. 양쪽에 수집된 날짜 쌍만 쓰며 이전 자료가 없으면 이후 값만 보여요. — 표시는 미수집 또는 분모 없음이에요.</p>
 <div class="cols">
 <section class="panel">
 <h2>목표 선택 후 재방문 · 최근 14일</h2>
 <table><thead><tr><th>시작 기준</th><th>D1</th><th>D7</th></tr></thead>
 <tbody>{#each detail.groups as g (g.label)}
 <tr><th>{g.label}<br/>{g.enrolled??"—"}건</th>{#each [g.d1,g.d7] as r,i (i)}
 <td>{#if r}<strong>{r.pct}%</strong><br/>{r.returns} / {r.total}{:else}대기{/if}</td>
 {/each}</tr>{/each}</tbody></table>
 <p class="note">첫 열은 아직 관찰 중인 시작까지 합친 수예요. 추천을 본 뒤 기기별 하루 첫 시작을 세요. 버튼으로 선택한 포지션을 유지한 경우와 나머지를 비교해요. 해당 날짜의 화면 방문 수 / 시작 수이며, 관찰일이 지난 자료만 포함해요. 선택에 따른 차이가 인과관계를 뜻하지는 않아요.</p>
 </section>
 <section class="panel">
 <h2>최근 일별 행동 · {detail.last??'수집 대기'}</h2>
 {#each detail.sections as s (s.title)}
 <h3>{s.title}</h3>
 {#each s.items as item (item.label)}<span class="tag">{item.label} <strong>{item.count??'—'}</strong></span>{/each}
 {/each}
 <h3>광고 위치별 결과</h3>
 {#if detail.slots.length}
 <table><thead><tr><th>위치</th><th>누름</th><th>보상</th><th>닫기</th><th>실패</th><th>60초+</th></tr></thead>
 <tbody>{#each detail.slots as s (s.label)}
 <tr><th>{s.label}</th><td>{s.press??'—'}</td><td>{s.earned??'—'}</td><td>{s.closed??'—'}</td><td>{s.failed??'—'}</td><td>{s.timed?s.long+'/'+s.timed:'—'}</td></tr>
 {/each}</tbody></table>
 {:else}<p class="note">위치별 기록을 기다리고 있어요.</p>{/if}
 <p class="note">닫기는 보상 없이 닫은 횟수예요. 1분 이상은 체류 시간을 확인한 건 중 60초 이상인 건수예요. 앱 종료는 포함되지 않을 수 있어요.</p>
 <p class="note">새 커리어는 화면을 열고 각 단계를 처음 본 횟수예요. 기본값으로 건너뛸 수 있고 제출 재시도는 따로 세요.</p>
 <p class="note">GA4 동의 기기의 이벤트 건수예요. 홈 노출과 소개는 실행당 한 번만 세요. 광고는 새 앱 코드가 보낸 분류만 세며 체류는 SDK 열림부터 닫힘까지예요. 두 표는 배포일 선택과 무관해요.</p>
 </section>
 </div>
 {/snippet}
 </Load>
</div>
<style>
 .pick,.hero{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
 .pick>*{min-height:44px;min-width:0;max-width:100%;padding:8px;border:1px solid var(--grid);border-radius:8px;background:var(--bg);color:var(--text);font:inherit}
 button{cursor:pointer}button:disabled{opacity:.5}
 .hero{margin:20px 0}.hero strong{font-size:36px;letter-spacing:-.04em;color:var(--s1)}
 .hero span,header span,.note{color:var(--text-2);font-size:13px;line-height:1.6}
 table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;margin:12px 0}
 th,td{padding:12px 3px;text-align:right;border-bottom:1px solid var(--grid);font-size:14px}
 th:first-child{text-align:left;word-break:keep-all}thead th{color:var(--text-2);font-size:12px}
 .tag{display:inline-block;padding:6px;background:var(--bg);margin:4px}
 a{color:var(--s1);display:inline-flex;align-items:center;min-height:44px}
 @media(max-width:520px){.panel{padding:12px}.pick select{width:100%}th,td{font-size:12px;padding:10px 1px}th:first-child{max-width:75px}td{overflow-wrap:anywhere}table{table-layout:fixed}th:first-child{width:30%}}
</style>
