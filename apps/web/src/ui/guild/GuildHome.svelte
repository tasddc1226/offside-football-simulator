<script lang="ts" module>
  export type GuildHomeTab = 'chat' | 'members' | 'mission' | 'manage' | 'rank';
</script>

<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860 내 길드: 탭(채팅 · 길드원 · 미션 · 정보)이 맨 위. 모든 탭이 라운지 채팅처럼 화면 전체를 쓰는 같은 틀이다(위 머리 줄
  // ‹ · 엠블럼 · 이름 · 버튼, 그 아래 탭, 아래 바 없음). 그래서 탭을 바꿔도 탭 줄 자리가 그대로다(T-11-860h). 채팅 아닌 탭은 본문만 스크롤한다.
  // 지난주 미션 보상은 미션 탭 맨 위에만 띠로 두고, 다른 탭에서는 미션 탭 배지로 알린다(미션 탭이 없으면 채팅 아닌 탭 위에 띠). 길드원 카드(공개 길드 페이지, 메모 1분)는
  // 길드원 탭을 열 때만, 채팅 소켓은 채팅 탭이 열려 있는 동안만 쓴다. 탭 상태는 Guild.svelte가 갖는다(채팅 전체 화면 전환).
  import TeamLogo from '../team/TeamLogo.svelte';
  import LoadState from '../LoadState.svelte';
  import PopSheet from '../PopSheet.svelte';
  import TierBadge from '../TierBadge.svelte';
  import { toast } from '../helpers.js';
  import { clearApiCache } from '@offside/app-core/api/client';
  import { guildChatSeen, unreadBadge } from '@offside/app-core/api/friendPending';
  import { untrack } from 'svelte';
  import { go } from '../nav.js';
  import { goBack } from '../history.svelte.js';
  import { trackViewport } from '../viewport.js';
  import { appState, hofStart } from '../state.svelte.js';
  import GuildChat from './GuildChat.svelte';
  import GuildForm, { type GuildFormValue } from './GuildForm.svelte';
  import GuildTabs from './GuildTabs.svelte';
  import GuildMission from './GuildMission.svelte';
  import GuildRank from './GuildRank.svelte';
  import MoreIcon from './MoreIcon.svelte';
  import {
    fetchGuildPage,
    kickGuildMember,
    leaveGuild,
    patchGuild,
    reviewGuildApplication,
    setGuildRole,
    tidyGuildMembers,
    type GuildMember,
    type GuildMeResponse,
    type GuildPageResponse,
  } from '@offside/app-core/api/guild';
  import { GUILD_SORTS, guildDateTime, guildLastRankText, guildLevelTag, guildLevelView, guildModeLabel, guildName, guildRanked, guildRoleLabel, guildSeenText, guildSortLabel, guildTidyDoneText, guildTidyTargets, type GuildSort } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { GUILD_IDLE_DAYS, guildCan, type GuildRole } from '@offside/contracts/guild';
  import { lastClosedSeason } from '@offside/contracts/service-seasons';
  import { LOCALE_NAMES } from '@offside/contracts/i18n';

  let { me, tab, ontab, onchange, onbrowse }: { me: GuildMeResponse; tab: GuildHomeTab; ontab: (t: GuildHomeTab) => void; onchange: () => void; onbrowse: () => void } = $props();
  const g = $derived(me.guild!);
  const role = $derived(g.role);
  const tierSeason = lastClosedSeason(new Date().toISOString()) ?? 0;

  let inviteOpen = $state(false);
  const tabs = $derived([
    // T-11-944 다른 탭을 보는 중 안 읽은 채팅이 있으면 채팅 탭에 수(앱을 열 때 · 돌아올 때 받은 수, 99에서 멈춘다).
    { key: 'chat' as const, label: L.tabChat, badge: tab === 'chat' ? 0 : appState.guildChat, badgeLabel: L.chatUnread({ n: unreadBadge(appState.guildChat) ?? '0' }) },
    { key: 'members' as const, label: L.tabMembers },
    // 미션이 꺼져 있으면(/v1/guilds/me에 mission이 없으면) 탭도 없다.
    ...(me.mission ? [{ key: 'mission' as const, label: L.tabMission, badge: me.reward ? 1 : 0, badgeLabel: L.rewardTitle }] : []),
    {
      key: 'manage' as const,
      // 길드원에게는 관리할 게 없어 '정보'(초대 코드 · 나가기). 신청을 보거나 정보를 바꿀 수 있으면 '관리'.
      label: guildCan.review(role) || guildCan.edit(role) ? L.tabManage : L.tabInfo,
      badge: guildCan.review(role) ? me.pending.length : 0,
      badgeLabel: L.pendingTitle({ n: me.pending.length }),
    },
    // T-11-929 순위 탭은 서버가 rankOpen을 실을 때만(밸런스 guildLevel · guildRank).
    ...(me.rankOpen ? [{ key: 'rank' as const, label: L.tabRank }] : []),
  ]);
  // 순위 탭을 보던 중 다시 받은 상태에 rankOpen이 없으면 채팅으로 돌린다.
  const shown = $derived<GuildHomeTab>(tab === 'rank' && !me.rankOpen ? 'chat' : tab);
  // T-11-929 레벨 · 경험치 · 지난주 순위(서버가 실을 때만, 밸런스 guildLevel).
  const lvTag = $derived(guildLevelTag(g));
  const lvView = $derived(guildLevelView(g));
  const lastRank = $derived(guildLastRankText(g, me.rankOpen));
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
  // T-11-944 채팅 탭을 열면 읽은 것으로 본다(서버는 소켓을 열 때 · 닫을 때 적는다). 다음 확인은 메모 대신 새 수를 받는다.
  $effect(() => {
    if (shown !== 'chat') return;
    untrack(() => {
      if (appState.guildChat) appState.guildChat = 0;
    });
    return () => guildChatSeen();
  });
  const ranked = $derived(page ? guildRanked(page.members, sort) : []);
  const nameOf = (m: { name: string | null }) => m.name ?? L.ownerFallback;

  async function run<D>(p: Promise<{ ok: true; data: D } | { ok: false; error: { message: string } }>, done: string | ((data: D) => string)) {
    busy = true;
    const r = await p;
    busy = false;
    if (!r.ok) return toast(r.error.message), false;
    toast(typeof done === 'string' ? done : done(r.data));
    picked = null;
    page = null;
    onchange();
    if (tab === 'members') void loadPage();
    return true;
  }
  // T-11-927 자리 정리: 서버가 오래 접속하지 않았다고 표시한 길드원 중 내 역할로 내보낼 수 있는 사람(길드원 탭 띠 → 시트).
  const tidyTargets = $derived(page ? guildTidyTargets(page.members, g.key, role) : []);
  let tidyOpen = $state(false);
  let tidyKeys = $state<string[]>([]);
  function openTidy() {
    tidyKeys = tidyTargets.map((m) => m.key);
    tidyOpen = true;
  }
  function toggleTidy(key: string) {
    tidyKeys = tidyKeys.includes(key) ? tidyKeys.filter((k) => k !== key) : [...tidyKeys, key];
  }
  async function tidy() {
    const keys = tidyKeys;
    if (keys.length === 0) return;
    if (await run(tidyGuildMembers(g.id, keys), (d) => guildTidyDoneText(keys.length, d.removed))) tidyOpen = false;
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
  // 채팅 아닌 탭도 채팅과 같은 고정 틀이라, 키보드가 떠도(정보 수정 입력) 보이는 영역에 맞춘다.
  const viewport = (el: HTMLElement) => ({ destroy: trackViewport(el) });
  async function save(v: GuildFormValue) {
    const body: Partial<GuildFormValue> = { ...v };
    if (g.renameAt || v.name === g.name) delete body.name;
    await run(patchGuild(g.id, body), L.saved);
  }
</script>

{#snippet tabBar()}
  <GuildTabs {tabs} value={shown} label={L.title} onpick={ontab} />
{/snippet}

{#if shown === 'chat'}
  <GuildChat
    {role}
    name={guildName(g)}
    emblem={g.emblem}
    top={tabBar}
    onclosed={() => {
      // 추방은 남의 화면에서 일어나 내 메모가 남아 있다. 비우고 다시 불러 찾기 화면으로 간다.
      clearApiCache();
      onchange();
    }}
  />
{:else}
<div class="wrap chat-wrap" data-guild use:viewport>
<section class="guild-frame" data-guild-home={g.id}>
<header class="chat-head guild-frame-head">
  <button class="icon-btn chat-back" data-act="guild-back" aria-label={L.back} onclick={() => goBack(() => go('owner'))}>
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="m14 5-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
  </button>
  <TeamLogo logo={g.emblem} name={guildName(g)} size={32} decorative />
  <div class="chat-heading">
    <h1 class="guild-head-name">{guildName(g)}</h1>
    <span class="muted fs-xs">{lvTag ? `${lvTag} · ` : ''}{guildRoleLabel(role)} · {L.members({ n: g.members, max: g.max })} · {L.active({ n: g.active })}</span>
  </div>
  <button class="btn btn-sm" aria-haspopup="dialog" data-act="guild-invite" onclick={() => (inviteOpen = true)}>{L.invite}</button>
</header>

{@render tabBar()}

<div class="guild-frame-body">
{#if me.reward && (shown === 'mission' || !me.mission)}<GuildMission {me} part="reward" {onchange} />{/if}
{#if shown === 'mission'}
  <GuildMission {me} part="mission" {onchange} />
{:else if shown === 'rank'}
  <GuildRank mine={g.id} />
{:else if shown === 'members'}
  <section class="card stack" data-guild-members>
    <div class="hof-sorts" role="group" aria-label={L.sortLabel}>
      {#each GUILD_SORTS as s (s)}<button class="hof-sort" aria-pressed={sort === s} data-guild-sort={s} onclick={() => (sort = s)}>{guildSortLabel(s)}</button>{/each}
    </div>
    {#if tidyTargets.length > 0}
      <div class="row guild-row guild-tidy" data-guild-tidy-banner>
        <span class="fs-sm guild-grow">{L.tidyBanner({ days: GUILD_IDLE_DAYS, n: tidyTargets.length })}</span>
        <button class="btn btn-sm" aria-haspopup="dialog" data-act="guild-tidy-open" onclick={openTidy}>{L.tidyOpen}</button>
      </div>
    {/if}
    <LoadState status={pageStatus} failText={L.loadFail} retry={() => void loadPage()} rows={5}>
      <ol class="guild-members">
        {#each ranked as { member: m, rank } (m.key)}
          {@const seen = guildSeenText(m)}
          <li class="guild-member" class:me={m.key === g.key} data-guild-member={m.key} data-rank={rank ?? ''}>
            <span class="guild-rank num" aria-label={rank ? L.rankNo({ n: rank }) : undefined}>{rank ?? '–'}</span>
            <TeamLogo logo={m.team?.logo} name={m.team?.name ?? nameOf(m)} size={36} decorative />
            <div class="stack guild-grow">
              <b class="guild-member-name">{nameOf(m)}{#if m.tier}<TierBadge tag={{ tier: m.tier, season: tierSeason }} />{/if}{#if m.role !== 'member'}<span class="pill good guild-pill">{guildRoleLabel(m.role)}</span>{/if}</b>
              <span class="muted fs-xs">{m.team ? `${m.team.name} · OVR ${m.team.ovr} · ${m.team.rating}` : L.noTeam}{#if seen}{` · ${seen}`}{/if}</span>
            </div>
            {#if m.key !== g.key && (m.profileTeamId || guildCan.kick(role, m.role) || guildCan.appoint(role))}
              <button class="icon-btn guild-more" aria-haspopup="dialog" aria-label={L.memberMenu({ name: nameOf(m) })} data-act="guild-member-menu" onclick={() => (picked = m)}><MoreIcon /></button>
            {/if}
          </li>
        {/each}
      </ol>
    </LoadState>
  </section>
{:else}
  {#if lvView}
    <section class="card stack" data-guild-level-card>
      <div class="row guild-row">
        <h2 class="guild-h guild-grow">{L.levelTitle}</h2>
        <b class="num" data-guild-level>{lvView.tag}</b>
      </div>
      <div class="guild-xp" role="progressbar" aria-label={L.levelTitle} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(lvView.ratio * 100)} aria-valuetext={lvView.text}>
        <span style:width={`${Math.round(lvView.ratio * 100)}%`}></span>
      </div>
      <span class="muted fs-xs" data-guild-level-next>{lvView.text}</span>
      {#if lastRank}<span class="fs-sm" data-guild-last-rank>{lastRank}</span>{/if}
      <p class="muted fs-xs guild-intro">{L.levelHow}</p>
    </section>
  {/if}
  {#if !guildCan.edit(role)}
    <section class="card stack" data-guild-about>
      <h2 class="guild-h">{L.editTitle}</h2>
      {#if g.intro}<p class="fs-sm guild-intro">{g.intro}</p>{/if}
      <span class="muted fs-xs">{guildModeLabel(g.joinMode)} · {LOCALE_NAMES[g.lang]}</span>
    </section>
  {/if}
  {#if guildCan.review(role)}
    <section class="card stack" data-guild-pending>
      <h2 class="guild-h">{L.pendingTitle({ n: me.pending.length })}</h2>
      {#each me.pending as p (p.key)}
        <div class="row guild-row" data-guild-pending-row={p.key}>
          <span class="stack guild-grow guild-pending-who"><b class="guild-pending-name">{nameOf(p)}</b><span class="muted fs-xs">{guildDateTime(p.at)}</span></span>
          <button class="btn btn-sm btn-primary" data-act="guild-accept" disabled={busy} onclick={() => void run(reviewGuildApplication(g.id, p.key, true), L.done)}>{L.accept}</button>
          <button class="btn btn-sm" data-act="guild-reject" disabled={busy} onclick={() => void run(reviewGuildApplication(g.id, p.key, false), L.done)}>{L.reject}</button>
        </div>
      {:else}
        <p class="muted fs-sm">{L.noPending}</p>
      {/each}
    </section>
  {/if}
  <section class="card stack" data-guild-browse>
    <button class="btn btn-block" data-act="guild-browse" onclick={onbrowse}>{L.browseOthers}</button>
  </section>
  <section class="card stack" data-guild-invite>
    <h2 class="guild-h">{L.inviteCode}</h2>
    {@render invite(false)}
  </section>
  {#if guildCan.edit(role)}
    <section class="card stack" data-guild-edit>
      <h2 class="guild-h">{L.editTitle}</h2>
      {#key formKey}
        <GuildForm value={editValue} submit={L.save} nameLocked={g.renameAt ? L.renameAt({ at: guildDateTime(g.renameAt) }) : null} onsubmit={save} />
      {/key}
    </section>
  {/if}
  <div class="guild-leave">
    <button class="link-btn bad" data-act="guild-leave" disabled={busy} onclick={leave}>{L.leave}</button>
  </div>
{/if}
</div>
</section>
</div>
{/if}

{#snippet invite(mode: boolean)}
  <div class="row guild-row">
    <b class="num guild-code guild-grow" data-guild-code-value>{g.code}</b>
    <button class="btn btn-sm" data-act="guild-copy-code" onclick={() => void copyCode()}>{L.copy}</button>
  </div>
  <!-- 정보 탭에는 가입 방식이 길드 정보 카드에 이미 있어 시트에서만 보인다. -->
  {#if mode}<span class="muted fs-xs">{guildModeLabel(g.joinMode)}</span>{/if}
{/snippet}

{#if inviteOpen}
  <PopSheet label={L.inviteCode} onclose={() => (inviteOpen = false)}>
    <div class="stack" style="gap:10px" data-guild-invite-sheet>
      <b>{L.inviteCode}</b>
      {@render invite(true)}
      <button class="btn" onclick={() => (inviteOpen = false)}>{L.cancel}</button>
    </div>
  </PopSheet>
{/if}

{#if tidyOpen}
  <PopSheet label={L.tidyTitle} onclose={() => (tidyOpen = false)}>
    <div class="stack" style="gap:8px" data-guild-tidy-sheet>
      <b>{L.tidyTitle}</b>
      <span class="muted fs-xs">{L.tidyLead}</span>
      <ul class="guild-tidy-list">
        {#each tidyTargets as m (m.key)}
          {@const seen = guildSeenText(m)}
          <li>
            <label class="row guild-row" data-guild-tidy-row={m.key}>
              <input type="checkbox" checked={tidyKeys.includes(m.key)} aria-label={L.tidyPick({ name: nameOf(m) })} onchange={() => toggleTidy(m.key)} />
              <span class="stack guild-grow guild-pending-who"><b class="guild-pending-name">{nameOf(m)}</b>{#if seen}<span class="muted fs-xs">{seen}</span>{/if}</span>
            </label>
          </li>
        {/each}
      </ul>
      <button class="btn btn-danger" data-act="guild-tidy-submit" disabled={busy || tidyKeys.length === 0} onclick={() => void tidy()}>{L.tidySubmit({ n: tidyKeys.length })}</button>
      <button class="btn" onclick={() => (tidyOpen = false)}>{L.cancel}</button>
    </div>
  </PopSheet>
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
        <button class="btn btn-danger" data-act="guild-transfer" disabled={busy} onclick={() => setRole(m, 'leader')}>{L.transfer}</button>
      {/if}
      {#if guildCan.kick(role, m.role)}<button class="btn btn-danger" data-act="guild-kick" disabled={busy} onclick={() => kick(m)}>{L.kick}</button>{/if}
      <button class="btn" onclick={() => (picked = null)}>{L.cancel}</button>
    </div>
  </PopSheet>
{/if}

<style>
  .guild-frame {flex:1;min-height:0;display:flex;flex-direction:column;}
  .guild-frame-head {background:var(--surface);}
  .guild-frame-body {flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:14px;padding:14px var(--pad-r) 24px var(--pad-l);}
  .guild-head-name {overflow-wrap:anywhere;}
  @media (min-width: 720px) {
    .guild-frame {border-inline:1px solid var(--line);}
  }
  .guild-members {list-style:none;margin:0;padding:0;}
  .guild-member {display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--line);}
  .guild-member:first-child {border-top:0;}
  .guild-member.me {background:color-mix(in srgb, var(--pitch) 8%, transparent);border-radius:var(--radius-sm);}
  .guild-member-name {display:flex;gap:4px;align-items:center;flex-wrap:wrap;}
  .guild-rank {width:22px;text-align:center;font-weight:700;}
  .guild-grow {flex:1;min-width:0;}
  .guild-row {gap:8px;align-items:center;}
  .guild-pending-who {gap:2px;}
  .guild-pending-name {overflow-wrap:anywhere;}
  .guild-code {font-size:var(--fs-title3);letter-spacing:.12em;}
  .guild-pill {margin-left:2px;}
  .guild-intro {margin:0;overflow-wrap:anywhere;}
  .guild-more {flex:none;width:44px;padding:0;display:grid;place-items:center;}
  .guild-h {margin:0;font-size:var(--fs-body1);font-weight:700;}
  .guild-tidy {padding:8px 10px;border-radius:var(--radius-sm);background:color-mix(in srgb, var(--line) 40%, transparent);}
  .guild-tidy-list {list-style:none;margin:0;padding:0;max-height:50vh;overflow-y:auto;}
  .guild-tidy-list li {padding:6px 0;border-top:1px solid var(--line);}
  .guild-tidy-list li:first-child {border-top:0;}
  .guild-xp {height:8px;border-radius:999px;background:color-mix(in srgb, var(--line) 70%, transparent);overflow:hidden;}
  .guild-xp span {display:block;height:100%;background:var(--pitch);border-radius:inherit;}
  .guild-leave {display:flex;justify-content:center;margin-top:8px;padding-top:12px;border-top:1px solid var(--line);}
</style>
