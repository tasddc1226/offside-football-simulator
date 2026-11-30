<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860 길드(내 구단 화면의 '길드' 칸으로 연다, 밸런스 guildOpen이 켜졌을 때만). 열 때 내 길드 상태(/v1/guilds/me, 메모 1분)만
  // 받는다. 길드가 없으면 찾기 · 만들기, 있으면 채팅 · 길드원 · 관리. 찾기 목록 · 길드원 카드 · 채팅은 그 탭을 열 때만 부른다.
  import { onMount } from 'svelte';
  import LoadState from '../LoadState.svelte';
  import LoginButtons from '../LoginButtons.svelte';
  import BackBar from '../BackBar.svelte';
  import { go } from '../nav.js';
  import { fetchGuildMe, type GuildMeResponse } from '@offside/app-core/api/guild';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import GuildFind from './GuildFind.svelte';
  import GuildCreate from './GuildCreate.svelte';
  import GuildHome from './GuildHome.svelte';
  import GuildMission from './GuildMission.svelte';

  let me = $state<GuildMeResponse | null>(null);
  let failed = $state(false);
  let tab = $state<'find' | 'create'>('find');

  async function load() {
    failed = false;
    const r = await fetchGuildMe();
    if (r.ok) {
      me = r.data;
      if (r.data.open) trackFunnel({ kind: 'guild', action: 'view' });
    }
    else failed = true;
  }
  onMount(() => void load());
</script>

<div class="wrap guild" data-guild>
  <header class="settings-head">
    <h1>{L.title}</h1>
  </header>

  <LoadState status={failed ? 'error' : me ? 'ready' : 'loading'} failText={L.loadFail} retry={() => void load()} rows={4}>
    {#if !me}
      <!-- 위 LoadState가 그린다. -->
    {:else if !me.open}
      <section class="card" data-guild-closed><p class="muted">{L.closedTitle}</p></section>
    {:else if !me.owner}
      <section class="card stack" data-guild-login>
        <p class="muted">{L.loginLead}</p>
        <LoginButtons back={{ guild: true }} act="guild-login" place="guild" />
      </section>
    {:else if me.guild}
      <GuildHome {me} onchange={load} />
    {:else}
      <!-- 길드를 떠났어도 지난주 보상은 받는다. -->
      <GuildMission {me} onchange={load} />
      <div class="hof-sorts guild-tabs" role="group" aria-label={L.title}>
        <button class="hof-sort" aria-pressed={tab === 'find'} data-guild-tab="find" onclick={() => (tab = 'find')}>{L.tabFind}</button>
        <button class="hof-sort" aria-pressed={tab === 'create'} data-guild-tab="create" onclick={() => (tab = 'create')}>{L.tabCreate}</button>
      </div>
      {#if tab === 'find'}
        <GuildFind {me} onchange={load} />
      {:else}
        <GuildCreate {me} onchange={load} />
      {/if}
    {/if}
  </LoadState>
  <p class="muted fs-sm guild-soon" data-guild-league-soon>{L.leagueSoon}</p>
  <BackBar act="guild-back" fallback={() => go('owner')} />
</div>

<style>
  .guild-tabs {margin:0 0 4px;}
  .guild-soon {text-align:center;margin:8px 0 0;}
</style>
