<script lang="ts">
  // T-11-898 은퇴 화면 → 팀 다리. 이번 시즌 팀이 없는 사람의 은퇴 첫 화면에 '이 선수로 내 팀 만들기' 카드. 로그인하지 않았으면
  // 로그인 버튼(로그인을 마치면 내 팀 만들기 화면으로 간다), 로그인했으면 내 팀 만들기 버튼. 앱은 screens/retired/RetireTeamBridge.tsx.
  // 보일지는 Retired.svelte가 app-core retireTeamBridge로 정해 view로 넘긴다.
  import LoginButtons from './LoginButtons.svelte';
  import type { BridgeView } from '@offside/app-core/retireTeamBridge';
  import { retiredText as L } from '@offside/app-core/i18n/ko/retired';

  const {
    view,
    onteam,
    onnext,
  }: {
    view: BridgeView;
    onteam: () => void;
    /** '다음 선수' 실험군이 이번 은퇴에서 카드에 밀려 아래 버튼을 못 볼 때만 넘긴다. */
    onnext?: (() => void) | undefined;
  } = $props();
</script>

<section class="card stack retire-bridge" data-retire-bridge={view.kind}>
  <div><div class="eyebrow">{L.bridgeEyebrow}</div><h2>{L.bridgeTitle}</h2></div>
  <p class="muted fs-sm">{view.kind === 'login' ? L.bridgeLoginBody : L.bridgeTeamBody}</p>
  {#if view.waiting}<p class="muted fs-xs" data-bridge-wait>{L.bridgeWaiting}</p>{/if}
  {#if view.kind === 'login'}
    <LoginButtons act="bridge-login" back={{ myTeam: true }} place="retire_team" />
    <p class="muted fs-xs">{L.bridgeLoginNote}</p>
  {:else}
    <button class="btn btn-primary btn-block" data-act="bridge-team" onclick={onteam}>{L.bridgeTeamBtn}</button>
  {/if}
  {#if onnext}
    <button class="text-btn bridge-later" data-act="bridge-next" onclick={onnext}>{L.bridgeLater}</button>
  {/if}
</section>

<style>
  .retire-bridge {
    margin: 0 0 16px;
    border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  }
  .bridge-later {
    align-self: center;
  }
</style>
