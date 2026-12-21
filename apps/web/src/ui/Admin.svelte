<script lang="ts">
  // T-10-016 운영 도구(관리자 전용). 게임과 무관해 메인 번들과 떼어 처음 열 때 불러온다.
  // 관리자 여부는 서버가 요청마다 다시 확인한다 — 여기서는 화면만 가린다.
  import { onMount } from 'svelte';
  import { fetchBoardViewer } from '@offside/app-core/api/boards';
  import Topbar from './Topbar.svelte';
  import AdminBalance from './admin/AdminBalance.svelte';
  import AdminComments from './admin/AdminComments.svelte';
  import AdminNameReports from './admin/AdminNameReports.svelte';
  import AdminChatReports from './admin/AdminChatReports.svelte';
  import AdminGuilds from './admin/AdminGuilds.svelte';
  import AdminShares from './admin/AdminShares.svelte';
  import { shareText as sharing } from '@offside/app-core/i18n/ko/share';
  import AdminDashboard from './admin/AdminDashboard.svelte';
  import AdminAutomation from './admin/AdminAutomation.svelte';
  import AdminPush from './admin/AdminPush.svelte';
  import AdminCups from './admin/AdminCups.svelte';
  import AdminLeague from './admin/AdminLeague.svelte';
  import { cupText as L } from '@offside/app-core/i18n/ko/cup';
  import AdminFunds from './admin/AdminFunds.svelte';
  import AdminInvites from './admin/AdminInvites.svelte';
  import AdminUsers from './admin/AdminUsers.svelte';
  import AdminRevenue from './admin/AdminRevenue.svelte';
  import AdminVoices from './admin/AdminVoices.svelte';
  import { VOICE_TAB } from '@offside/app-core/admin/voices';

  import AdminClubStrength from './admin/AdminClubStrength.svelte';
  import { T as strengthText } from '@offside/app-core/admin/club-strength';

  const TABS = [
    { id: 'dashboard', label: '대시보드' },
    { id: 'users', label: '유저 조회' },
    { id: 'revenue', label: '매출' },
    { id: 'push', label: '앱 푸시' },
    { id: 'cup', get label() { return L.adminCupTitle; } },
    { id: 'comments', label: '신고·댓글' },
    { id: 'guilds', label: '길드' },
    { id: 'voices', label: VOICE_TAB },
    { id: 'balance', label: '밸런스' },
    { id: 'club-strength', label: strengthText.title },
    { id: 'automation', label: '자동 플레이' },
    { id: 'funds', label: '구단 자금' },
    { id:'shares',get label(){return sharing.sminsight;} },
    { id: 'invites', label: '친구 초대' },
  ] as const;
  let tab = $state<(typeof TABS)[number]['id']>('dashboard');
  let admin = $state<boolean | null>(null);

  onMount(() => {
    void fetchBoardViewer().then((r) => (admin = r.ok && r.data.admin));
  });
</script>

<div class="wrap" class:push-wide={tab === 'push'}>
  <Topbar />
  <section class="card stack" style="gap:14px">
    <div>
      <div class="eyebrow">Admin</div>
      <h1>운영 도구</h1>
    </div>
    {#if admin === null}
      <p class="muted" aria-live="polite">확인하는 중…</p>
    {:else if !admin}
      <p class="muted">운영자 계정으로 로그인해야 볼 수 있어요.</p>
    {:else}
      <div class="seg admin-tabs" role="group" aria-label="운영 도구">
        {#each TABS as t (t.id)}
          <button class="opt" aria-pressed={tab === t.id} data-admin-tab={t.id} onclick={() => (tab = t.id)}>{t.label}</button>
        {/each}
      </div>
      {#if tab === 'dashboard'}<AdminDashboard />
      {:else if tab === 'users'}<AdminUsers />
      {:else if tab === 'revenue'}<AdminRevenue />
      {:else if tab === 'push'}<AdminPush />
      {:else if tab === 'cup'}<AdminLeague /><AdminCups />
      {:else if tab === 'comments'}<AdminChatReports /><AdminNameReports /><AdminComments />
      {:else if tab === 'guilds'}<AdminGuilds />
      {:else if tab === 'voices'}<AdminVoices />
      {:else if tab === 'automation'}<AdminAutomation />
      {:else if tab === 'funds'}<AdminFunds />
      {:else if tab === 'club-strength'}<AdminClubStrength />
      {:else if tab === 'shares'}<AdminShares />
      {:else if tab === 'invites'}<AdminInvites />
      {:else}<AdminBalance />{/if}
    {/if}
  </section>

</div>

<style>
  @media (min-width: 900px) { .wrap.push-wide { max-width: 960px; } }
  .admin-tabs { grid-template-columns:repeat(2,minmax(0,1fr)); }
  @media (min-width:360px) { .admin-tabs { grid-template-columns:repeat(3,minmax(0,1fr)); } }
  .admin-tabs button { min-height:44px; }
  @media (min-width:600px) { .admin-tabs { grid-template-columns:repeat(4,minmax(0,1fr)); } }
</style>
