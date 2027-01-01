<script lang="ts">
  // 명예관과 시즌 결산 화면. 둘 다 결산 기록을 그리므로 한 청크로 받는다(첫 화면 번들에는 화면마다 받을 파일 목록이 실린다).
  import Topbar from '../Topbar.svelte';
  import { appState } from '../state.svelte.js';
  import OwnerArchive from './OwnerArchive.svelte';
  import OwnerHonors from './OwnerHonors.svelte';
</script>
{#if appState.screen === 'recap'}
  <div class="wrap" data-recap-screen><Topbar /><OwnerArchive /></div>
{:else}
  {#key appState.honorsVisit}<OwnerHonors visitTeam={appState.honorsVisit} />{/key}
{/if}
