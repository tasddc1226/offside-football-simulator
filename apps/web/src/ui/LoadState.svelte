<script lang="ts" module>
  import type { LoadStatus as SharedLoadStatus } from './loadStatus.js';
  export type LoadStatus = SharedLoadStatus;
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import Skeleton from './Skeleton.svelte';

  // 목록 화면의 불러오는 중(뼈대, T-11-389) / 실패 + 다시 시도 / 내용. failText: '댓글을 불러오지 못했어요.'처럼 문장 그대로.
  // rows: 뼈대 줄 수(내용과 비슷하게). skeleton: 화면 모양 뼈대(T-11-392, 팀 · 컵처럼 줄 모양이 맞지 않는 화면).
  let {
    status,
    failText,
    retry,
    rows = 3,
    skeleton,
    children,
  }: {
    status: LoadStatus;
    failText: string;
    retry: () => void;
    rows?: number;
    skeleton?: Snippet;
    children: Snippet;
  } = $props();
</script>

{#if status === 'loading'}
  {#if skeleton}{@render skeleton()}{:else}<Skeleton {rows} />{/if}
{:else if status === 'error'}
  <!-- T-11-895e 오류는 결과 화면 한 틀(가운데 아이콘 + 문장 + 다시 시도). -->
  <!-- 실패는 드물어서 결과 틀(T-11-895e)은 그때 받는다(첫 화면 번들 밖). -->
  {#await import('./ResultState.svelte') then { default: ResultState }}<ResultState variant="error" title={failText} {retry} compact />{/await}
{:else}
  {@render children()}
{/if}
