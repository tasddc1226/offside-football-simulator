<script lang="ts">
  // T-11-865 오늘의 커리어 화면 묶음(소개 · 결과를 한 청크로 불러 첫 화면 번들의 지연 청크 목록을 줄인다).
  import Daily from './Daily.svelte';
  import DailyBoard from './DailyBoard.svelte';
  import DailyResult from './DailyResult.svelte';
  import { appState } from '../state.svelte.js';
</script>

{#if appState.screen === 'dailyResult'}<DailyResult />{:else if appState.screen === 'dailyBoard'}<DailyBoard />{:else}<Daily />{/if}
