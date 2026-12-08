<script lang="ts">
  // T-11-895e 빈 화면 · 오류 · 없는 화면 · 로그인 게이트 한 틀(앱 ui/ResultState.tsx). 가운데 정렬로 아이콘 + 제목(title3) +
  // 설명(body2 muted) + 버튼 0~1개. 문장은 해요체 한 문장, 오류는 다시 시도를 같이 둔다(docs/tracking/copy-style.md).
  // 목록 안 빈 칸처럼 작게 둘 때는 compact(아이콘 작게, 위아래 여백 적게).
  import type { Snippet } from 'svelte';
  import { resultStateText as L } from '@offside/app-core/i18n/ko/resultState';
  import { shellMoreText } from '@offside/app-core/i18n/ko/shellMore';

  type Variant = 'empty' | 'error' | 'notFound' | 'loginGate';
  let {
    variant = 'empty',
    title,
    body,
    retry,
    compact = false,
    h1 = false,
    action,
    data,
  }: {
    variant?: Variant;
    /** 없으면 변형 기본 제목(오류 · 없는 화면). 빈 화면 · 로그인 게이트는 설명만 쓴다(같은 말을 두 번 하지 않게). */
    title?: string;
    body?: string;
    /** 오류일 때 다시 시도. */
    retry?: () => void;
    compact?: boolean;
    /** 화면 제목을 겸할 때(내 팀 로그인 게이트) h1로. */
    h1?: boolean;
    /** 버튼 자리(로그인 버튼 · 홈으로 등). retry가 있으면 그 버튼이 먼저다. */
    action?: Snippet;
    /** data-result-state 값(e2e). 없으면 변형 이름. */
    data?: string;
  } = $props();

  const heading = $derived(
    title ??
      (variant === 'error'
        ? L.errorTitle
        : variant === 'notFound'
          ? L.notFoundTitle
          : undefined),
  );
</script>

<div class="rs" class:compact data-result-state={data ?? variant}>
  <span class="rs-icon rs-{variant}" aria-hidden="true">
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      {#if variant === 'error'}
        <path d="M12 8v5M12 16.5v.01" /><circle cx="12" cy="12" r="9" />
      {:else if variant === 'notFound'}
        <circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2M9 9l4 4M13 9l-4 4" />
      {:else if variant === 'loginGate'}
        <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
      {:else}
        <path d="M4 13.5 6.5 6h11L20 13.5V18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M4 13.5h4.5l1 2h5l1-2H20" />
      {/if}
    </svg>
  </span>
  {#if heading}<svelte:element this={h1 ? 'h1' : 'h2'} class="rs-title">{heading}</svelte:element>{/if}
  {#if body}<p class="rs-body">{body}</p>{/if}
  {#if retry || action}
    <div class="rs-actions">
      {#if retry}<button type="button" class="btn btn-sm" data-act="result-retry" onclick={() => retry?.()}>{shellMoreText.retry}</button>{/if}
      {@render action?.()}
    </div>
  {/if}
</div>
