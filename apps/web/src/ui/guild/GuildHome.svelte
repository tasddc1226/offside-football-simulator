<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860 내 길드: 머리 카드(엠블럼 · 이름 · 역할 · 초대 코드) + 채팅 · 길드원 · 관리 탭. 길드원 카드(공개 길드 페이지, 메모 1분)는
  // 길드원 탭을 열 때만, 채팅 소켓은 채팅 탭이 열려 있는 동안만 쓴다.
  import TeamLogo from '../team/TeamLogo.svelte';
  import LoadState from '../LoadState.svelte';
  import PopSheet from '../PopSheet.svelte';
  import TierBadge from '../TierBadge.svelte';
  import { toast } from '../helpers.js';
  import { clearApiCache } from '@offside/app-core/api/client';
  import { go } from '../nav.js';
  import { appState, hofStart } from '../state.svelte.js';
  import GuildChat from './GuildChat.svelte';
  import GuildForm, { type GuildFormValue } from './GuildForm.svelte';
  import GuildMission from './GuildMission.svelte';
  import {
    fetchGuildPage,
    kickGuildMember,
    leaveGuild,
    patchGuild,
    reviewGuildApplication,
    setGuildRole,
    type GuildMember,
    type GuildMeResponse,
    type GuildPageResponse,
  } from '@offside/app-core/api/guild';
  import { GUILD_SORTS, guildModeLabel, guildName, guildRanked, guildRoleLabel, guildSortLabel, type GuildSort } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { kstDateTime } from '@offside/app-core/boardText';
  import { guildCan, type GuildRole } from '@offside/contracts/guild';
  import { lastClosedSeason } from '@offside/contracts/service-seasons';
  import { LOCALE_NAMES } from '@offside/contracts/i18n';

  let { me, onchange }: { me: GuildMeResponse; onchange: () => void } = $props();
  const g = $derived(me.guild!);
  const role = $derived(g.role);
  const tierSeason = lastClosedSeason(new Date().toISOString()) ?? 0;

  let tab = $state<'chat' | 'members' | 'manage'>('chat');
  let page = $state<GuildPageResponse | null>(null);
  let pageStatus = $state<'loading' | 'ready' | 'error'>('loading');
  let sort = $state<GuildSort>('ovr');
  let picked = $state<GuildMember | null>(null);
  let busy = $state(false);

  async function loadPage() {
    pageStatus = 'loading';
    const r = await fetchGuildPage(g.id);
    if (r.ok) {
      page = r.data;
      pageStatus = 'ready';
    } else pageStatus = 'error';
  }
  $effect(() => {
    if (tab === 'members' && !page) void loadPage();
  });
  const ranked = $derived(page ? guildRanked(page.members, sort) : []);
  const nameOf = (m: { name: string | null }) => m.name ?? L.ownerFallback;

  async function run(p: Promise<{ ok: true } | { ok: false; error: { message: string } }>, done: string) {
    busy = true;
    const r = await p;
    busy = false;
    if (!r.ok) return toast(r.error.message), false;
    toast(done);
    picked = null;
    page = null;
    onchange();
    if (tab === 'members') void loadPage();
    return true;
  }
  function kick(m: GuildMember) {
    if (confirm(L.kickConfirm({ name: nameOf(m) }))) void run(kickGuildMember(g.id, m.key), L.done);
  }
  function setRole(m: GuildMember, to: GuildRole) {
    if (to === 'leader' && !confirm(L.transferConfirm({ name: nameOf(m) }))) return;
    void run(setGuildRole(g.id, m.key, to), L.done);
  }
  function openClub(m: GuildMember) {
    if (!m.profileTeamId) return;
    appState.hof = { ...hofStart(), tab: 'teams', team: m.profileTeamId, owner: true, squad: false };
    go('hof');
  }
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(g.code);
      toast(L.copied);
    } catch {
      toast(g.code);
    }
  }
  function leave() {
    if (role === 'leader' && g.members > 1) return toast(L.leaderLeaveHint);
    if (!confirm(role === 'leader' ? L.disbandConfirm : L.leaveConfirm)) return;
    void run(leaveGuild().then((r) => (r.ok && trackFunnel({ kind: 'guild', action: 'leave' }), r)), L.left);
  }
  const editValue = $derived<GuildFormValue>({ name: g.name ?? '', intro: g.intro, lang: g.lang, joinMode: g.joinMode, welcomeNew: g.welcomeNew, emblem: g.emblem });
  // 다른 동작으로 me가 다시 와도 길드 정보가 그대로면 입력 중인 폼을 다시 만들지 않는다.
  const formKey = $derived(JSON.stringify([editValue, g.renameAt]));
  async function save(v: GuildFormValue) {
    const body: Partial<GuildFormValue> = { ...v };
    if (g.renameAt || v.name === g.name) delete body.name;
    await run(patchGuild(g.id, body), L.saved);
  }
</script>

<section class="card guild-head" data-guild-home={g.id}>
  <TeamLogo logo={g.emblem} name={guildName(g)} size={56} decorative />
  <div class="stack guild-head-body">
    <b class="fs-lg">{guildName(g)}</b>
    {#if g.intro}<span class="fs-sm">{g.intro}</span>{/if}
    <span class="muted fs-xs">{guildRoleLabel(role)} · {L.members({ n: g.members, max: g.max })} · {L.active({ n: g.active })} · {LOCALE_NAMES[g.lang]}</span>
  </div>
</section>

<GuildMission {me} {onchange} />

<div class="hof-sorts guild-tabs" role="group" aria-label={L.title}>
  <button class="hof-sort" aria-pressed={tab === 'chat'} data-guild-tab="chat" onclick={() => (tab = 'chat')}>{L.tabChat}</button>
  <button class="hof-sort" aria-pressed={tab === 'members'} data-guild-tab="members" onclick={() => (tab = 'members')}>{L.tabMembers}</button>
  <button class="hof-sort" aria-pressed={tab === 'manage'} data-guild-tab="manage" onclick={() => (tab = 'manage')}>{L.tabManage}{#if me.pending.length}<span class="btn-dot" data-guild-pending-dot><span class="sr-only">{L.pendingTitle({ n: me.pending.length })}</span></span>{/if}</button>
</div>

{#if tab === 'chat'}
  <GuildChat
    {role}
    onclosed={() => {
      // 추방은 남의 화면에서 일어나 내 메모가 남아 있다. 비우고 다시 불러 찾기 화면으로 간다.
      clearApiCache();
      onchange();
    }}
  />
{:else if tab === 'members'}
  <section class="card stack" data-guild-members>
    <div class="hof-sorts" role="group" aria-label={L.sortLabel}>
      {#each GUILD_SORTS as s (s)}<button class="hof-sort" aria-pressed={sort === s} data-guild-sort={s} onclick={() => (sort = s)}>{guildSortLabel(s)}</button>{/each}
    </div>
    <LoadState status={pageStatus} failText={L.loadFail} retry={() => void loadPage()} rows={5}>
      <ol class="guild-members">
        {#each ranked as { member: m, rank } (m.key)}
          <li class="guild-member" class:me={m.key === g.key} data-guild-member={m.key} data-rank={rank ?? ''}>
            <span class="guild-rank num" aria-label={rank ? L.rankNo({ n: rank }) : undefined}>{rank ?? '–'}</span>
            <TeamLogo logo={m.team?.logo} name={m.team?.name ?? nameOf(m)} size={36} decorative />
            <div class="stack guild-grow">
              <b class="guild-member-name">{nameOf(m)}{#if m.tier}<TierBadge tag={{ tier: m.tier, season: tierSeason }} />{/if}{#if m.role !== 'member'}<span class="pill good guild-pill">{guildRoleLabel(m.role)}</span>{/if}</b>
              <span class="muted fs-xs">{m.team ? `${m.team.name} · OVR ${m.team.ovr} · ${m.team.rating}` : L.noTeam}{#if !m.active} · {L.inactive}{/if}</span>
            </div>
            {#if m.key !== g.key && (m.profileTeamId || guildCan.kick(role, m.role) || guildCan.appoint(role))}
              <button class="icon-btn" aria-haspopup="dialog" aria-label={L.memberMenu({ name: nameOf(m) })} data-act="guild-member-menu" onclick={() => (picked = m)}>⋯</button>
            {/if}
          </li>
        {/each}
      </ol>
    </LoadState>
  </section>
{:else}
  {#if guildCan.review(role)}
    <section class="card stack" data-guild-pending>
      <h2 class="fs-body">{L.pendingTitle({ n: me.pending.length })}</h2>
      {#each me.pending as p (p.key)}
        <div class="row guild-row" data-guild-pending-row={p.key}>
          <span class="guild-grow">{nameOf(p)} <span class="muted fs-xs">{kstDateTime(p.at)}</span></span>
          <button class="btn btn-sm btn-primary" data-act="guild-accept" disabled={busy} onclick={() => void run(reviewGuildApplication(g.id, p.key, true), L.done)}>{L.accept}</button>
          <button class="btn btn-sm" data-act="guild-reject" disabled={busy} onclick={() => void run(reviewGuildApplication(g.id, p.key, false), L.done)}>{L.reject}</button>
        </div>
      {:else}
        <p class="muted fs-sm">{L.noPending}</p>
      {/each}
    </section>
  {/if}
  <section class="card stack" data-guild-invite>
    <h2 class="fs-body">{L.inviteCode}</h2>
    <div class="row guild-row">
      <b class="num guild-code guild-grow" data-guild-code-value>{g.code}</b>
      <button class="btn btn-sm" data-act="guild-copy-code" onclick={() => void copyCode()}>{L.copy}</button>
    </div>
    <span class="muted fs-xs">{guildModeLabel(g.joinMode)}</span>
  </section>
  {#if guildCan.edit(role)}
    <section class="card stack" data-guild-edit>
      <h2 class="fs-body">{L.editTitle}</h2>
      {#key formKey}
        <GuildForm value={editValue} submit={L.save} nameLocked={g.renameAt ? L.renameAt({ at: kstDateTime(g.renameAt) }) : null} onsubmit={save} />
      {/key}
    </section>
  {/if}
  <button class="btn btn-block" data-act="guild-leave" disabled={busy} onclick={leave}>{L.leave}</button>
{/if}

{#if picked}
  {@const m = picked}
  <PopSheet label={L.memberMenu({ name: nameOf(m) })} onclose={() => (picked = null)}>
    <div class="stack" style="gap:8px" data-guild-member-sheet>
      <b>{nameOf(m)}</b>
      {#if m.profileTeamId}<button class="btn" data-act="guild-member-club" onclick={() => openClub(m)}>{L.profile}</button>{/if}
      {#if guildCan.appoint(role)}
        {#if m.role === 'member'}<button class="btn" data-act="guild-appoint" disabled={busy} onclick={() => setRole(m, 'officer')}>{L.appoint}</button>{/if}
        {#if m.role === 'officer'}<button class="btn" data-act="guild-dismiss" disabled={busy} onclick={() => setRole(m, 'member')}>{L.dismissOfficer}</button>{/if}
        <button class="btn" data-act="guild-transfer" disabled={busy} onclick={() => setRole(m, 'leader')}>{L.transfer}</button>
      {/if}
      {#if guildCan.kick(role, m.role)}<button class="btn" data-act="guild-kick" disabled={busy} onclick={() => kick(m)}>{L.kick}</button>{/if}
      <button class="btn" onclick={() => (picked = null)}>{L.cancel}</button>
    </div>
  </PopSheet>
{/if}

<style>
  .guild-head {display:flex;gap:12px;align-items:center;}
  .guild-head-body {gap:2px;min-width:0;}
  .guild-tabs {margin:0;}
  .guild-tabs .hof-sort {position:relative;}
  .guild-members {list-style:none;margin:0;padding:0;}
  .guild-member {display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--line);}
  .guild-member:first-child {border-top:0;}
  .guild-member.me {background:color-mix(in srgb, var(--pitch) 8%, transparent);border-radius:var(--radius-sm);}
  .guild-member-name {display:flex;gap:4px;align-items:center;flex-wrap:wrap;}
  .guild-rank {width:22px;text-align:center;font-weight:700;}
  .guild-grow {flex:1;min-width:0;}
  .guild-row {gap:8px;align-items:center;}
  .guild-code {font-size:var(--fs-lg);letter-spacing:.12em;}
  .guild-pill {margin-left:2px;}
  h2 {margin:0;}
</style>
