<script lang="ts">
  // T-11-944 길드 공개 화면(구단주 프로필의 소속 길드를 눌렀을 때). 공개 길드 페이지(/v1/guilds/:id, 엣지 캐시 60초 · 메모 1분)를
  // 시트를 열 때만 한 번 받는다. 엠블럼 · 이름 · 레벨 · 소개 · 길드원(이름 · 역할 · 팀). 길드원을 누르면 그 구단주 프로필로 간다.
  import { onMount } from 'svelte';
  import PopSheet from '../PopSheet.svelte';
  import LoadState, { type LoadStatus } from '../LoadState.svelte';
  import TeamLogo from '../team/TeamLogo.svelte';
  import TierBadge from '../TierBadge.svelte';
  import { fetchGuildPage, type GuildMember, type GuildPageResponse } from '@offside/app-core/api/guild';
  import { guildLevelTag, guildModeLabel, guildName, guildRoleLabel } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import type { OwnerGuildBrief } from '@offside/contracts';
  import { LOCALE_NAMES } from '@offside/contracts/i18n';
  import { lastClosedSeason } from '@offside/contracts/service-seasons';

  let { guild, onclose, onmember }: { guild: OwnerGuildBrief; onclose: () => void; onmember: (teamId: string) => void } = $props();
  const tierSeason = lastClosedSeason(new Date().toISOString()) ?? 0;

  let status = $state<LoadStatus>('loading');
  let page = $state<GuildPageResponse | null>(null);
  async function load() {
    status = 'loading';
    const r = await fetchGuildPage(guild.id);
    if (!r.ok) return void (status = 'error');
    page = r.data;
    status = 'ready';
  }
  onMount(() => void load());

  const order = { leader: 0, officer: 1, member: 2 } as const;
  const members = $derived(page ? [...page.members].sort((a, b) => order[a.role] - order[b.role]) : []);
  const nameOf = (m: GuildMember) => m.name ?? L.ownerFallback;
  const lv = $derived(page ? guildLevelTag(page.guild) : null);
</script>

<PopSheet label={guild.name} {onclose} closeAct="guild-peek-close">
  <div class="stack peek" data-guild-peek={guild.id}>
    <div class="row peek-head">
      <TeamLogo logo={page?.guild.emblem ?? guild.emblem} name={guild.name} size={52} decorative />
      <div class="stack peek-grow">
        <b class="peek-name">{page ? guildName(page.guild) : guild.name}{#if lv}<span class="pill peek-lv">{lv}</span>{/if}</b>
        {#if page}<span class="muted fs-xs">{L.members({ n: page.guild.members, max: page.guild.max })} · {LOCALE_NAMES[page.guild.lang]} · {guildModeLabel(page.guild.joinMode)}</span>{/if}
      </div>
    </div>
    <LoadState {status} failText={L.loadFail} retry={() => void load()} rows={4}>
      {#if page}
        {#if page.guild.intro}<p class="fs-sm peek-intro">{page.guild.intro}</p>{/if}
        <h3 class="peek-h">{L.peekMembers({ n: members.length })}</h3>
        <ul class="peek-list">
          {#each members as m (m.key)}
            <li>
              <button class="peek-member" data-act="guild-peek-member" disabled={!m.profileTeamId} onclick={() => m.profileTeamId && onmember(m.profileTeamId)}>
                <TeamLogo logo={m.team?.logo} name={m.team?.name ?? nameOf(m)} size={32} decorative />
                <span class="stack peek-grow">
                  <b class="peek-member-name">{nameOf(m)}{#if m.tier}<TierBadge tag={{ tier: m.tier, season: tierSeason }} />{/if}{#if m.role !== 'member'}<span class="pill good">{guildRoleLabel(m.role)}</span>{/if}</b>
                  <span class="muted fs-xs">{m.team ? `${m.team.name} · OVR ${m.team.ovr}` : L.noTeam}</span>
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </LoadState>
  </div>
</PopSheet>

<style>
  .peek {gap:12px;}
  .peek-head {gap:12px;align-items:center;}
  .peek-grow {flex:1;min-width:0;gap:2px;}
  .peek-name {font-size:var(--fs-title3);overflow-wrap:anywhere;}
  .peek-lv {margin-left:6px;font-size:var(--fs-caption);vertical-align:middle;}
  .peek-intro {margin:0;overflow-wrap:anywhere;}
  .peek-h {margin:4px 0 0;font-size:var(--fs-body1);font-weight:700;}
  .peek-list {list-style:none;margin:0;padding:0;display:flex;flex-direction:column;}
  .peek-list li + li {border-top:1px solid var(--line);}
  .peek-member {display:flex;gap:10px;align-items:center;width:100%;min-height:48px;padding:8px 0;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;}
  .peek-member:disabled {cursor:default;}
  .peek-member-name {display:flex;gap:4px;align-items:center;flex-wrap:wrap;}
</style>
