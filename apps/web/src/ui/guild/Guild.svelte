<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860 길드(내 구단 화면의 '길드' 칸으로 연다, 밸런스 guildOpen이 켜졌을 때만). 열 때 내 길드 상태(/v1/guilds/me, 메모 1분)만
  // 받는다. 길드가 없으면 찾기 · 만들기, 있으면 채팅 · 길드원 · 정보. 찾기 목록 · 길드원 카드 · 채팅은 그 탭을 열 때만 부른다.
  // 채팅 탭은 라운지처럼 화면 전체를 쓰는 채팅(GuildChat의 .chat-wrap)이라 이 화면의 머리 · 이전으로 바를 그리지 않는다.
  import { onMount } from 'svelte';
  import LoadState from '../LoadState.svelte';
  import LoginButtons from '../LoginButtons.svelte';
  import BackBar from '../BackBar.svelte';
  import { go } from '../nav.js';
  import { fetchGuildMe, type GuildMeResponse } from '@offside/app-core/api/guild';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import GuildFind from './GuildFind.svelte';
  import GuildCreate from './GuildCreate.svelte';
  import GuildHome, { type GuildHomeTab } from './GuildHome.svelte';
  import GuildTabs from './GuildTabs.svelte';
  import GuildMission from './GuildMission.svelte';

  let me = $state<GuildMeResponse | null>(null);
  let failed = $state(false);
  let tab = $state<'find' | 'create'>('find');
  let homeTab = $state<GuildHomeTab>('chat');
  const full = $derived(!!me?.open && !!me.owner && !!me.guild && homeTab === 'chat');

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

{#if full && me}
  <GuildHome {me} tab={homeTab} ontab={(t) => (homeTab = t)} onchange={load} />
{:else}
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
        <GuildHome {me} tab={homeTab} ontab={(t) => (homeTab = t)} onchange={load} />
      {:else}
        <!-- 길드를 떠났어도 지난주 보상은 받는다. -->
        <GuildMission {me} part="reward" onchange={load} />
        <GuildTabs
          tabs={[
            { key: 'find', label: L.tabFind },
            { key: 'create', label: L.tabCreate },
          ]}
          value={tab}
          label={L.title}
          onpick={(k) => (tab = k)}
        />
        {#if tab === 'find'}
          <GuildFind {me} onchange={load} oncreate={() => (tab = 'create')} />
        {:else}
          <GuildCreate {me} onchange={load} />
        {/if}
      {/if}
    </LoadState>
    <BackBar act="guild-back" fallback={() => go('owner')} />
  </div>
{/if}

