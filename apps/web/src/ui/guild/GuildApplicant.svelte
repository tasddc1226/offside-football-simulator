<script lang="ts">
  import { tick } from 'svelte';
  import type { GuildMeResponse } from '@offside/app-core/api/guild';
  import { guildApplicant } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import TeamLogo from '../team/TeamLogo.svelte';

  let {p, index, busy, onprofile, onreview}: {
    p: GuildMeResponse['pending'][number];
    index: number;
    busy: boolean;
    onprofile: (id: string) => void;
    onreview: (accept: boolean, notice: string) => void;
  } = $props();
  let confirming = $state(false);
  let rejectButton = $state<HTMLButtonElement>();
  let cancelButton = $state<HTMLButtonElement>();
  function toggleReject(next: boolean) {
    confirming = next;
    void tick().then(() => (next ? cancelButton : rejectButton)?.focus({ preventScroll: true }));
  }
  function review(accept: boolean) {
    if (busy) return;
    confirming = false;
    onreview(accept, (accept ? L.acceptedNotice : L.rejectedNotice)({ name: view.name }));
  }
  const view = $derived(guildApplicant(p, index));
</script>

{#snippet identity()}
  <TeamLogo logo={p.team?.logo} name={p.team?.name ?? view.name} size={42} decorative />
  <span class="who">
    <b>{view.name}</b>
    {#if view.club}<span class="muted fs-sm">{view.club}</span>{/if}
    {#if view.seen}<span class="seen fs-sm">{view.seen}</span>{/if}
  </span>
  {#if p.team}<strong><small>OVR</small> {p.team.ovr}</strong>{/if}
  {#if p.profileTeamId}<span class="muted" aria-hidden="true">›</span>{/if}
{/snippet}

<div class="applicant" data-guild-pending-row={p.key}>
  {#if p.profileTeamId}
    <button class="identity" data-act="guild-applicant-club" disabled={busy}
      onclick={() => p.profileTeamId && onprofile(p.profileTeamId)}>
      {@render identity()}<span class="sr-only">{L.profile}</span>
    </button>
  {:else}
    <div class="identity">{@render identity()}</div>
  {/if}
  {#if confirming}
    <div class="confirm">
      <b role="alert">{L.rejectConfirm({ name: view.name })}</b>
      <div class="actions">
        <button class="btn btn-sm" data-act="guild-reject-confirm" disabled={busy} onclick={() => review(false)}>{L.reject}</button>
        <button class="btn btn-sm btn-primary" data-act="guild-reject-cancel" bind:this={cancelButton} onclick={() => toggleReject(false)}>{L.cancel}</button>
      </div>
    </div>
  {:else}
  <div class="actions">
    <span class="muted fs-xs">{view.applied}</span>
    <button class="btn btn-sm btn-accent" data-act="guild-accept" aria-label={view.name + ' ' + L.accept} disabled={busy} onclick={() => review(true)}>{L.accept}</button>
    <button class="btn btn-sm" data-act="guild-reject" aria-label={view.name + ' ' + L.reject} disabled={busy} bind:this={rejectButton} onclick={() => toggleReject(true)}>{L.reject}</button>
  </div>
  {/if}
</div>

<style>
  .confirm {padding:12px;margin-top:10px;background:var(--surface-2);border-radius:var(--radius-md);overflow-wrap:anywhere;}
  .confirm button {flex:1;}
  .confirm [data-act="guild-reject-confirm"] {color:var(--bad);border:1px solid currentColor;}
  .applicant {border-top:1px solid var(--line);padding:12px 0 4px;container-type:inline-size;}
  .identity,.actions {display:flex;align-items:center;gap:8px;}
  .identity {width:100%;min-height:48px;padding:0;color:inherit;font:inherit;text-align:start;background:none;border:0;}
  button.identity {cursor:pointer;}
  .who {display:grid;flex:1;min-width:0;overflow-wrap:anywhere;}
  .seen {color:var(--good);}
  strong {color:var(--accent-text);font-size:var(--fs-title2);white-space:nowrap;}
  small {font-size:var(--fs-caption);}
  .actions {margin-top:10px;flex-wrap:wrap;}
  .actions span {flex:1 1 120px;}
  .actions button {min-width:64px;min-height:44px;}
  @container (max-width:280px) {
    .actions span {flex-basis:100%;}
    .actions button {flex:1;}
  }
</style>
