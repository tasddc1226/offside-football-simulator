<script lang="ts">
  import { tick } from 'svelte';
  import { accountText as L } from '@offside/app-core/i18n/ko/account';

  let { google, unlink, remove }: { google: boolean; unlink: () => void; remove: () => Promise<void> } = $props();
  let expanded = $state(false);
  let confirming = $state(false);
  let word = $state('');
  let busy = $state(false);
  let input: HTMLInputElement;
  let entry: HTMLButtonElement;

  async function confirmForm(open: boolean) {
    word = '';
    confirming = open;
    await tick();
    if (expanded) (open ? input : entry)?.focus();
  }
  async function submit() {
    if (busy || !confirming || word.trim() !== L.deleteWord) return;
    busy = true;
    try {
      await remove();
    } finally {
      busy = false;
      await confirmForm(false);
    }
  }
</script>

<div class="management">
  <button class="btn" data-act="manage-account" aria-expanded={expanded} disabled={busy}
    onclick={() => { expanded = !expanded; confirming = false; word = ''; }}>{L.manageAccount}</button>
  {#if expanded}
    {#if confirming}
      <strong>{L.deleteAccount}</strong>
      <p>{L.deleteBody}</p>
      <label>{L.deleteInstruction}
        <input type="text" bind:this={input} bind:value={word} disabled={busy} autocomplete="off" spellcheck="false" />
      </label>
      <button class="btn" disabled={busy} onclick={() => confirmForm(false)}>{L.cancel}</button>
      <button class="btn danger" disabled={busy || word.trim() !== L.deleteWord} onclick={submit}>{L.deleteConfirm}</button>
    {:else}
      {#if google}<button class="btn" data-act="unlink" onclick={unlink}>{L.unlinkGoogle}</button>{/if}
      <button class="btn danger" bind:this={entry} data-act="delete-account" onclick={() => confirmForm(true)}>{L.deleteAccount}</button>
    {/if}
  {/if}
</div>

<style>
  .management { display: grid; gap: 8px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
  .management button, .management input { min-height: 44px; }
  .management p { margin: 0; }
  .management label { display: grid; gap: 6px; }
  .management input { width: 100%; min-width: 0; box-sizing: border-box; font-size: 16px; }
  .management .danger { color: var(--bad); border: 1px solid var(--bad); }
</style>
