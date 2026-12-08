<script lang="ts">
  // T-11-895e 없는 주소로 들어왔을 때(워커가 셸 <html>에 data-not-found를 단다) 홈 대신 그리는 화면. 홈으로를 누르면
  // 주소를 /로 바꾸고 평소 홈을 그린다.
  import Topbar from './Topbar.svelte';
  import ResultState from './ResultState.svelte';
  import { resultStateText as L } from '@offside/app-core/i18n/ko/resultState';

  let { onhome }: { onhome: () => void } = $props();
</script>

<div class="wrap">
  <Topbar />
  <ResultState variant="notFound" body={L.notFoundBody} data="not-found">
    {#snippet action()}
      <button type="button" class="btn btn-primary" data-act="not-found-home" onclick={onhome}>{L.notFoundHome}</button>
    {/snippet}
  </ResultState>
</div>
