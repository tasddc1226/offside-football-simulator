<script lang="ts" module>
  export { hasMainNav } from '@offside/app-core/mainNavigation';
</script>

<script lang="ts">
  // T-11-1016 떠 있는 하단 메뉴 — 홈 · 커리어 · 내 구단 · 기록실 네 칸과 옆의 라운지 채팅 버튼. 어느 화면에서나 같은 자리에 있다
  // (보이는 화면은 app-core mainNavigation). 화면을 옮기는 메뉴라 tablist가 아니라 버튼 + aria-current로 지금 탭을 표시한다.
  import { NAV_TABS, navTab, type NavTab } from '@offside/app-core/mainNavigation';
  import { ownerDotLabel } from '@offside/app-core/ownerDots';
  import { homeText as H } from '@offside/app-core/i18n/ko/home';
  import { shellText as L } from '@offside/app-core/i18n/ko/shell';
  import { appState } from './state.svelte.js';
  import { chatState } from './chat-state.svelte.js';
  import { go, goContinue, goHome, goNew, openHof, warmGame } from './nav.js';
  import { rootHere } from './history.svelte.js';
  import TabIcon from './TabIcon.svelte';

  const TAB: Record<NavTab, [string, () => void]> = $derived({
    home: [L.navHome, goHome],
    // 진행 중인 커리어가 있으면 이어 하고, 없으면 새 선수를 만든다.
    career: [L.navCareer, () => (appState.G && !appState.G.retired ? goContinue() : goNew())],
    owner: [L.navOwner, () => go('owner')],
    hof: [L.navHof, openHof],
  });
  const on = $derived(navTab(appState.screen, !!appState.honorsVisit));
  const dot = $derived(ownerDotLabel(appState));
  // T-11-213 탭끼리는 쌓지 않는다 — 누른 탭이 맨 아래 기록이 된다. 선수 만들기는 탭바 없는 흐름이라 쌓아서 뒤로 돌아오게 한다.
  function open(k: NavTab) {
    TAB[k][1]();
    window.scrollTo(0, 0);
    if (navTab(appState.screen) === k) rootHere();
  }
</script>

<nav class="tabs main-nav" aria-label={L.navLabel}>
  <div class="tabs-main">
    {#each NAV_TABS as k (k)}
      <button data-act={k} aria-current={on === k ? 'page' : undefined} onclick={() => open(k)} onpointerenter={k === 'career' ? warmGame : undefined}>
        <TabIcon name={k} />{TAB[k][0]}
        {#if k === 'owner' && dot}<span class="tab-dot" data-tab-dot><span class="sr-only">{dot}</span></span>{/if}
      </button>
    {/each}
  </div>
  <!-- T-11-015 라운지 채팅. -->
  <button class="chat-fab" data-act="chat" aria-label={chatState.unread ? H.chatLabelUnread({ n: chatState.unread }) : H.chatLabel} onclick={() => go('chat')}>
    <TabIcon name="chat" />
    {#if chatState.unread}<span class="chat-unread num" data-chat-unread aria-hidden="true">{chatState.unread > 99 ? '99+' : chatState.unread}</span>{/if}
    <span class="visually-hidden" role="status" aria-atomic="true">{chatState.unread ? H.chatStatusUnread({ n: chatState.unread }) : ''}</span>
  </button>
</nav>
