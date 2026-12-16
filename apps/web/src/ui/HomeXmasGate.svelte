<script lang="ts">
  // T-11-834 크리스마스 카드 입구. 기기 시계로 기간(12/19~1/4 KST) 안일 때만 카드 청크를 받는다. 운영자는 ?xmas=preview로 미리 본다.
  // 기간 판정 · 미리 보기 판정을 첫 화면 번들(149KB 예산) 밖에 두려고 Home.svelte가 이 작은 청크만 부른다.
  import { xmasPhase } from '@offside/contracts/xmas-dates';

  const preview = new URLSearchParams(location.search).get('xmas') === 'preview';
  const on = preview || xmasPhase(Date.now()) === 'open';
</script>

{#if on}
  {#await import('./HomeXmas.svelte') then { default: HomeXmas }}<HomeXmas {preview} />{/await}
{/if}
