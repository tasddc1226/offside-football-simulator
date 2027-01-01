<script lang="ts">
  // T-11-1016 화면 머리(그라운드, style.css .ground · 앱 ui/Topbar.tsx). 잔디가 화면 위 끝까지 이어지고 아래 콘텐츠 시트가 겹친다.
  // 왼쪽은 뒤로(탭의 첫 화면이면 없다), 오른쪽은 소식 · 설정. 화면 이름은 title로 주면 큰 제목(h1)이 된다. 선수 그림처럼 머리에
  // 더 그릴 것은 children으로 넣고, 그 안에 h1을 둔다.
  import type { Snippet } from 'svelte';
  import { hasMainNav, isTabRoot, parentScreen } from '@offside/app-core/mainNavigation';
  import { shellText as L } from '@offside/app-core/i18n/ko/shell';
  import BgmToggle from './BgmToggle.svelte';
  import TabIcon from './TabIcon.svelte';
  import { hasBgm } from './bgm.svelte.js';
  import { goBack } from './history.svelte.js';
  import { go, openBoard } from './nav.js';
  import { appState } from './state.svelte.js';

  const { title, label, sub, back, side, children }: {
    title?: string;
    /** 막대 안 작은 이름(홈 · 시즌처럼 머리 안에 h1이 따로 있을 때). */
    label?: string;
    sub?: string;
    /** 화면 안에서 한 단계 들어간 곳의 뒤로(없으면 방문 기록을 따른다). */
    back?: (() => void) | undefined;
    /** 제목 오른쪽 숫자(구단 자금 등). */
    side?: Snippet;
    children?: Snippet;
  } = $props();
  const s = $derived(appState.screen);
  const root = $derived(!back && isTabRoot(s));
</script>

<header class="ground">
  <div class="ground-bar">
    {#if !root}
      <div class="glass-group solo"><button data-act="back" aria-label={L.navBack} onclick={() => (back ? back() : goBack(() => go(parentScreen(s))))}><TabIcon name="back" /></button></div>
    {:else if title}
      <h1>{title}</h1>
    {/if}
    {#if label}<b>{label}</b>{/if}
    <div class="glass-group">
      <!-- 배경음악 스위치는 음악을 트는 화면에만(bgm.svelte.ts). -->
      {#if hasBgm(s)}<BgmToggle />{/if}
      {#if hasMainNav(s)}
        {#if s !== 'board'}<button data-act="board" aria-label={L.navBoard} onclick={() => openBoard('notice')}><TabIcon name="news" /></button>{/if}
        {#if s !== 'settings'}<button data-act="settings" aria-label={L.navSettings} onclick={() => go('settings')}><TabIcon name="gear" /></button>{/if}
      {/if}
    </div>
  </div>
  {#if (title && !root) || side}
    <div class="ground-title">{#if title && !root}<h1>{title}</h1>{:else}<span></span>{/if}{#if side}<div class="ground-side">{@render side()}</div>{/if}</div>
  {/if}
  {#if sub}<p class="ground-sub">{sub}</p>{/if}
  {@render children?.()}
</header>
