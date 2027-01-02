<script lang="ts">
  // T-10-130 화면 아래에 고정된 버튼 바(공유 바·이전으로 바가 함께 쓴다). 본문이 바에 가리지 않게 같은 높이의 빈 칸을
  // 두고, 바 위에 띄우는 버튼(커리어 재생)이 쓰도록 높이를 --bottom-bar-h 로 알린다. 하단 메뉴가 있는 화면에서는
  // 메뉴 위에, 없으면 화면 맨 아래에 붙는다(T-11-1016 스스로 고른다). inline이면 본문 안에서 표시한다.
  // .wrap의 마지막에 둔다.
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { hasMainNav } from '@offside/app-core/mainNavigation';
  import { appState } from './state.svelte.js';

  const { children, atBottom = !hasMainNav(appState.screen), inline = false, ...rest }: { children: Snippet; atBottom?: boolean; inline?: boolean } & HTMLAttributes<HTMLDivElement> = $props();
  let h = $state(0);
  $effect(() => {
    if (inline) return;
    document.documentElement.style.setProperty('--bottom-bar-h', `${h}px`);
    return () => document.documentElement.style.removeProperty('--bottom-bar-h');
  });
</script>

{#if inline}
  <div {...rest} class="stack" data-inline-actions>{@render children()}</div>
{:else}
  <div class="action-bar-space" style:height="{h}px" aria-hidden="true"></div>
  <div {...rest} class="action-bar" class:at-bottom={atBottom} bind:clientHeight={h}>
    <div class="action-bar-inner stack">{@render children()}</div>
  </div>
{/if}
