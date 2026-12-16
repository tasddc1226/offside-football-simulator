<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860 길드(내 구단 화면의 '길드' 칸으로 연다, 밸런스 guildOpen이 켜졌을 때만). 열 때 내 길드 상태(/v1/guilds/me, 메모 1분)만
  // 받는다. 길드가 없으면 찾기 · 만들기, 있으면 채팅 · 길드원 · 정보. 찾기 목록 · 길드원 카드 · 채팅은 그 탭을 열 때만 부른다.
  // 내 길드는 탭마다 화면 전체를 쓰는 같은 틀(위 머리 줄 + 탭, GuildHome)이라 이 화면의 머리 · 이전으로 바를 그리지 않는다.
  import { onMount } from 'svelte';
  import LoadState from '../LoadState.svelte';
  import LoginButtons from '../LoginButtons.svelte';
  import ResultState from '../ResultState.svelte';
  import BackBar from '../BackBar.svelte';
  import ActionBar from '../ActionBar.svelte';
  import { go } from '../nav.js';
  import { fetchGuildMe, type GuildMeResponse } from '@offside/app-core/api/guild';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import GuildFind from './GuildFind.svelte';
  import GuildCreate from './GuildCreate.svelte';
  import GuildHome, { type GuildHomeTab } from './GuildHome.svelte';
  import GuildTabs from './GuildTabs.svelte';
  import GuildMission from './GuildMission.svelte';
  import GuildRank from './GuildRank.svelte';

  let me = $state<GuildMeResponse | null>(null);
  let failed = $state(false);
  let tab = $state<'find' | 'create' | 'rank'>('find');
  // 순위 탭을 보던 중 다시 받은 상태에 rankOpen이 없으면 찾기로 돌린다.
  const shownTab = $derived(tab === 'rank' && !me?.rankOpen ? 'find' : tab);
  let homeTab = $state<GuildHomeTab>('chat');
  const full = $derived(!!me?.open && !!me.owner && !!me.guild);
  // T-11-891 길드원도 내 길드 정보 탭의 '다른 길드 보기'로 찾기 목록을 본다(가입 · 신청은 GuildFind가 숨긴다). 이 화면 안 상태라
  // 방문 기록에 쌓지 않고, 아래 '내 길드로 돌아가기'로 돌아간다.
  let browse = $state(false);
  const browsing = $derived(full && browse);
  function setBrowse(on: boolean) {
    browse = on;
    window.scrollTo(0, 0);
  }

  async function load() {
    failed = false;
    const r = await fetchGuildMe();
    if (r.ok) {
      me = r.data;
      // 길드를 나갔거나 내보내졌으면 '다른 길드 보기'도 닫는다(다시 들어가면 내 길드부터 보인다).
      if (!r.data.guild) browse = false;
      if (r.data.open) trackFunnel({ kind: 'guild', action: 'view' });
    }
    else failed = true;
  }
  onMount(() => void load());
</script>

{#if full && me && !browse}
  <GuildHome {me} tab={homeTab} ontab={(t) => (homeTab = t)} onchange={load} onbrowse={() => setBrowse(true)} />
{:else}
  <div class="wrap guild" data-guild>
    <header class="settings-head">
      <h1>{browsing ? L.browseTitle : L.title}</h1>
    </header>

    <LoadState status={failed ? 'error' : me ? 'ready' : 'loading'} failText={L.loadFail} retry={() => void load()} rows={4}>
      {#if !me}
        <!-- 위 LoadState가 그린다. -->
      {:else if browsing}
        <GuildFind {me} onchange={load} oncreate={() => {}} />
      {:else if !me.open}
        <section class="card" data-guild-closed><p class="muted">{L.closedTitle}</p></section>
      {:else if !me.owner}
        <section class="card" data-guild-login>
          <ResultState variant="loginGate" body={L.loginLead} compact>
            {#snippet action()}<LoginButtons back={{ guild: true }} act="guild-login" place="guild" />{/snippet}
          </ResultState>
        </section>
        <!-- T-11-892 로그인하지 않아도 길드 목록은 본다(가입 · 신청 버튼은 GuildFind가 숨긴다). -->
        <GuildFind {me} onchange={load} oncreate={() => {}} />
      {:else}
        <!-- 길드를 떠났어도 지난주 보상은 받는다. -->
        <GuildMission {me} part="reward" onchange={load} />
        <GuildTabs
          tabs={[
            { key: 'find', label: L.tabFind },
            { key: 'create', label: L.tabCreate },
            // T-11-929 순위 탭은 서버가 rankOpen을 실을 때만(밸런스 guildLevel · guildRank).
            ...(me.rankOpen ? [{ key: 'rank' as const, label: L.tabRank }] : []),
          ]}
          value={shownTab}
          label={L.title}
          onpick={(k) => (tab = k)}
        />
        {#if shownTab === 'find'}
          <GuildFind {me} onchange={load} oncreate={() => (tab = 'create')} />
        {:else if shownTab === 'rank'}
          <GuildRank mine={null} />
        {:else}
          <GuildCreate {me} onchange={load} />
        {/if}
      {/if}
    </LoadState>
    {#if browsing}
      <ActionBar>
        <button class="btn btn-block" data-act="guild-browse-back" onclick={() => setBrowse(false)}>{L.backToMine}</button>
      </ActionBar>
    {:else}
      <BackBar act="guild-back" fallback={() => go('owner')} />
    {/if}
  </div>
{/if}

