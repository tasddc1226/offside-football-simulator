<script lang="ts">
  import { appState } from './state.svelte.js';
  import PixelAvatar from './PixelAvatar.svelte';
  import { avatarSpec } from '@offside/game/avatar';
  import type { Snippet } from 'svelte';
  import { clubMemberNow } from '@offside/app-core/account';
  import { readPortrait, watchPortrait, permitted, rings } from '@offside/app-core/playerStyle';
  import { accountCache } from './account-state.svelte.js';
  let {
    cid,
    trophy = false,
    size = 64,
    children,
  }: { cid: string; trophy?: boolean; size?: number; children?: Snippet } = $props();
  let revision = $state(0);
  $effect(() => watchPortrait(() => revision++));
  const p = $derived.by(() => {
    void revision;
    return readPortrait(cid);
  });
  const active = $derived(appState.G?.cid === cid ? appState.G : null);
  const frame = $derived(
    permitted(p.frame, clubMemberNow(accountCache.value), trophy || !!active?.trophies.length)
      ? p.frame
      : 'plain',
  );
</script>
{#if p.image||children||active}
<span class="portrait" class:royal={frame==='gold'||frame==='mint'} style:--ring={rings[frame]}>
 {#if p.image}<img alt="" width={size} height={size} src={p.image}/>{:else if children}{@render children()}{:else if active}<span class="face"><PixelAvatar spec={avatarSpec(active)} portrait/></span>{/if}
</span>
{/if}
<style>
  .face {
    display: grid;
    width: 48px;
    overflow: hidden;
  }
  .face :global(canvas) {
    width: 48px;
    height: auto;
  }
  .portrait {
    display: inline-grid;
    vertical-align: middle;
    position: relative;
    border-radius: 16%;
    outline: 2px solid var(--ring);
    outline-offset: 1px;
  }
  img {
    border-radius: inherit;
    object-fit: cover;
    display: block;
  }
  .royal {
    box-shadow: 0 0 12px color-mix(in srgb, var(--ring), transparent 50%);
  }
  .royal::before {
    content: '◆';
    position: absolute;
    top: -13px;
    left: 50%;
    transform: translateX(-50%);
    font-size: 15px;
    color: var(--ring);
    text-shadow: 0 1px 3px #000;
  }
</style>
