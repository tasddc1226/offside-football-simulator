<script lang="ts">
 import {loader} from '../load.svelte.ts';
 import Load from '../ui/Load.svelte';
 let {days,tick}:{days:number;tick:number}=$props();
 const res=loader<Record<string,number>>(()=>'/v1/admin/guild-practice?days='+days,()=>tick);
 const labels={games:'연습경기',people:'직접 경기한 구단주',guilds:'참여 길드',shares:'채팅 공유'};
</script>
<Load r={res.r}>
 {#snippet children(d)}
 <section>
 <h2>연습경기 · 최근 {days}일</h2>
 {#each Object.entries(labels) as [key,label] (key)}
 <div><span>{label}</span><strong>{d[key]??0}</strong></div>
 {/each}
 <h2>대항전 준비 · 현재</h2>
 <div>5명 이상 길드 <strong>{d.candidates}</strong></div>
 <div>참가 조건 충족 <strong>{d.eligible}</strong></div>
 <p>창설 14일 이상, 가입 14일과 선발 8명을 채운 대표 후보 5명 이상, 7일 활동 인원 5명 이상</p>
 <h2>관심도 · 최근 {days}일</h2>
 <div>연습경기 열기 <strong>{d.guild_view??0}명</strong></div>
 <div>대항전 조건 열기 <strong>{d.guild_war??0}명</strong></div>
 <p>관심도는 분석에 동의한 계정만 중복을 제외하고 집계합니다.</p>
 </section>
 {/snippet}
</Load>
<style>
section{max-width:48rem;line-height:1.6}
section div{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #8884}
h2{font-size:1.05rem;margin:1.3rem 0 .5rem}
p{font-size:.875rem}
</style>
