<script lang="ts">
  // T-11-860f 길드 운영: 최근 활동순(이름 앞부분으로 찾으면 이름순) 50개씩 보고 열린 신고 수를 본다. 길드를 열면 길드원 · 역할을 보고 해산하거나
  // 길드장을 바꾼다. 이름 · 소개 신고는 이름 신고, 채팅 줄 신고는 채팅 신고(방 길드)에서 처리한다.
  import { onMount } from 'svelte';
  import * as api from '@offside/app-core/api/admin';
  import type { AdminGuildDetail, AdminGuildList } from '@offside/app-core/api/admin';
  import { kstDateTime as kst } from '@offside/app-core/boardText';
  import { toast } from '../helpers.js';
  import LoadState, { type LoadStatus } from '../LoadState.svelte';

  const ROLE = { leader: '길드장', officer: '부길드장', member: '길드원' } as const;
  let q = $state('');
  let page = $state(0);
  let shown = ''; // 지금 목록을 만든 검색어 — 쪽 넘기기 · 새로고침은 입력칸이 아니라 이것으로
  let list = $state<AdminGuildList>({ items: [], more: false });
  let status = $state<LoadStatus>('loading');
  let open = $state<AdminGuildDetail | null>(null);
  let busy = $state(false);

  onMount(() => void load());

  async function load(p = 0, query = shown) {
    status = 'loading';
    const r = await api.fetchAdminGuilds(query, p);
    if (!r.ok) return (status = 'error');
    list = r.data;
    page = p;
    shown = query;
    status = 'ready';
  }
  async function show(id: string) {
    busy = true;
    const r = await api.fetchAdminGuild(id);
    busy = false;
    if (!r.ok) return toast(r.error.message);
    open = r.data;
  }
  async function disband() {
    if (!open || !confirm(`'${open.guild.name}' 길드를 해산할까요? 길드원 ${open.guild.members}명이 모두 나가고 되돌릴 수 없어요.`)) return;
    busy = true;
    const r = await api.disbandGuildAsAdmin(open.guild.id);
    busy = false;
    if (!r.ok) return toast(r.error.message);
    toast('해산했어요.');
    open = null;
    void load(page);
  }
  async function leader(profileId: string, name: string) {
    if (!open || !confirm(`${name}님을 길드장으로 바꿀까요? 지금 길드장은 길드원이 돼요.`)) return;
    busy = true;
    const r = await api.setGuildLeaderAsAdmin(open.guild.id, profileId);
    busy = false;
    if (!r.ok) return toast(r.error.message);
    toast('길드장을 바꿨어요.');
    void show(open.guild.id);
  }
</script>

<div class="stack" style="gap:12px" data-admin="guilds">
  <div class="row" style="justify-content:space-between">
    <h2 style="margin:0">길드</h2>
    <button class="icon-btn" onclick={() => load(page)}>새로고침</button>
  </div>
  <form class="row" style="gap:6px" onsubmit={(e) => (e.preventDefault(), load(0, q))}>
    <input class="input" style="flex:1" placeholder="길드 이름 앞부분" maxlength="40" bind:value={q} data-admin-guild-q />
    <button class="btn" type="submit">찾기</button>
  </form>

  {#if open}
    {@const g = open.guild}
    <section class="card stack" style="gap:8px" data-admin-guild={g.id}>
      <div class="row" style="justify-content:space-between">
        <b>{g.name}</b>
        <button class="icon-btn" onclick={() => (open = null)}>닫기</button>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <span class="pill">{g.lang}</span>
        <span class="pill">{g.members}명</span>
        <span class="pill">코드 {g.code}</span>
        {#if g.hidden}<span class="pill warn">이름 가림</span>{/if}
        {#if g.disbandedAt}<span class="pill bad">해산 {kst(g.disbandedAt)}</span>{/if}
        {#if g.chatReports}<span class="pill warn">채팅 신고 {g.chatReports}</span>{/if}
        {#if g.nameReports}<span class="pill warn">이름 신고 {g.nameReports}</span>{/if}
      </div>
      {#if g.intro}<p style="margin:0;white-space:pre-wrap;overflow-wrap:anywhere">{g.intro}</p>{/if}
      <ul class="admin-guild-list">
        {#each open.members as m (m.profileId)}
          <li data-admin-guild-member={m.profileId}>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <b>{m.nickname ?? '(닉네임 없음)'}</b>
              <span class="pill">{ROLE[m.role]}</span>
              <span class="muted fs-xs">가입 {kst(m.joinedAt)} · 최근 {kst(m.seenAt)}</span>
            </div>
            <span class="muted fs-xs" style="overflow-wrap:anywhere">{m.profileId}</span>
            {#if m.role !== 'leader' && !g.disbandedAt}
              <button class="icon-btn" style="align-self:flex-start" data-act="admin-guild-leader" disabled={busy} onclick={() => leader(m.profileId, m.nickname ?? m.profileId)}>길드장으로</button>
            {/if}
          </li>
        {/each}
      </ul>
      {#if !g.disbandedAt}
        <button class="btn" data-act="admin-guild-disband" disabled={busy} onclick={disband}>해산</button>
      {/if}
    </section>
  {/if}

  <LoadState {status} failText="길드 목록을 불러오지 못했어요." retry={() => load(page)}>
    <ul class="admin-guild-list">
      {#each list.items as g (g.id)}
        <li data-admin-guild-row={g.id}>
          <button class="admin-guild-row" disabled={busy} onclick={() => show(g.id)}>
            <b>{g.name}</b>
            <span class="pill">{g.lang}</span>
            <span class="pill">{g.members}명</span>
            {#if g.hidden}<span class="pill warn">이름 가림</span>{/if}
            {#if g.disbandedAt}<span class="pill bad">해산</span>{/if}
            {#if g.chatReports + g.nameReports > 0}<span class="pill warn">신고 {g.chatReports + g.nameReports}</span>{/if}
          </button>
          <span class="muted fs-xs">최근 활동 {kst(g.lastActiveAt)} · 만든 날 {kst(g.createdAt)}</span>
        </li>
      {:else}
        <li class="muted">길드가 없어요.</li>
      {/each}
    </ul>
    <div class="row" style="gap:6px;justify-content:flex-end">
      {#if page > 0}<button class="icon-btn" onclick={() => load(page - 1)}>이전</button>{/if}
      {#if list.more}<button class="icon-btn" onclick={() => load(page + 1)}>다음</button>{/if}
    </div>
  </LoadState>
</div>

<style>
  .admin-guild-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .admin-guild-list li { display: flex; flex-direction: column; gap: 4px; padding: 10px 0; border-bottom: 1px solid var(--line); }
  .admin-guild-row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; background: none; border: 0; padding: 0; color: inherit; text-align: left; cursor: pointer; }
</style>
