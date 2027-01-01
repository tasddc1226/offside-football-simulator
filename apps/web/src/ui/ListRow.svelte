<script lang="ts">
  // T-11-1016 목록 줄 한 벌(앱 ui/ListRow.tsx). 왼쪽 그림(lead) · 제목 · 보조 줄 · 오른쪽 값. 긴 제목은 한 줄에서 자르고
  // 오른쪽 값은 줄어들지 않는다. onclick을 주면 줄 전체가 버튼이 되고 오른쪽 끝에 화살표가 붙는다.
  import type { Snippet } from 'svelte';

  const { title, sub, value, lead, trail, onclick, act }: {
    title: string;
    sub?: string;
    /** 오른쪽 숫자 · 짧은 글자. */
    value?: string | number;
    /** 왼쪽 그림(얼굴 · 엠블럼). */
    lead?: Snippet;
    /** 오른쪽에 값 대신 그릴 것(배지 · 버튼). 줄 전체가 버튼이면 안에 버튼을 넣지 않는다. */
    trail?: Snippet;
    onclick?: () => void;
    /** data-act(e2e · 집계). */
    act?: string;
  } = $props();
</script>

{#snippet inner()}
  {@render lead?.()}
  <span class="txt"><b>{title}</b>{#if sub}<small>{sub}</small>{/if}</span>
  {#if value !== undefined}<span class="num val">{value}</span>{/if}
  {@render trail?.()}
  {#if onclick}<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>{/if}
{/snippet}

{#if onclick}
  <button type="button" class="lr" data-act={act} {onclick}>{@render inner()}</button>
{:else}
  <div class="lr">{@render inner()}</div>
{/if}

<style>
  .lr {display:flex;align-items:center;gap:var(--gap-component);width:100%;min-height:var(--size-row);padding:var(--space-1_5) 0;border:0;background:none;color:inherit;font:inherit;text-align:start;}
  .lr + :global(.lr) {border-top:1px solid var(--line);}
  .txt {flex:1;min-width:0;display:flex;flex-direction:column;}
  .txt b, .txt small {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .txt b {font-size:var(--fs-body);font-weight:600;}
  .txt small {font-size:var(--fs-label);color:var(--muted);}
  .val {flex:none;font-size:var(--fs-title3);font-weight:700;}
  svg {flex:none;color:var(--muted);}
</style>
