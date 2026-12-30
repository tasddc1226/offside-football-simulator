<script lang="ts">
  // T-11-1004 은퇴 화면의 완주 도장 칸(앱 screens/retired/CompletionStamp.tsx). 은퇴 업로드 응답에 실린 결과만 그리고 서버에 따로 묻지 않는다.
  // 켜져 있을 때만 Retired.svelte가 이 파일을 불러온다. 결과가 없으면(꺼짐 · 대상 아님 · 아직 안 올라감) 아무것도 그리지 않는다.
  import { isMember } from '@offside/app-core/account';
  import { stampCard } from '@offside/app-core/completionStamp';
  import { completionStampText as L } from '@offside/app-core/i18n/ko/completionStamp';
  import { onUploadStatus } from '@offside/app-core/outboxStore';
  import { accountCache } from './account-state.svelte.js';

  const { cid }: { cid: string } = $props();
  let tick = $state(0);
  $effect(() => onUploadStatus(() => tick++));
  const card = $derived.by(() => {
    void tick;
    const p = accountCache.value;
    return stampCard(cid, !!p && p !== 'error' && isMember(p));
  });
</script>

{#if card}
  <section class="card stamp" data-completion-stamp={card.state} aria-live="polite">
    <div class="head">
      <h2 class="fs-sm">{L.title}</h2>
      {#if card.state === 'stamp' || card.state === 'grant'}
        <span class="dots" aria-hidden="true">
          {#each { length: card.need } as _, i (i)}
            <i class:on={i < card.have} class:new={i === card.have - 1}></i>
          {/each}
        </span>
        <b class="num fs-sm">{L.count(card)}</b>
      {/if}
    </div>
    <p class="fs-sm" class:muted={card.state !== 'grant'}>{card.text}</p>
  </section>
{/if}

<style>
  .stamp {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 12px 14px;
  }
  .stamp[data-completion-stamp='grant'] {
    border-color: var(--good);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .head h2,
  .stamp p {
    margin: 0;
  }
  .dots {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-left: auto;
  }
  .dots i {
    width: 14px;
    height: 14px;
    border: 1.5px solid var(--line);
    border-radius: 50%;
  }
  .dots i.on {
    border-color: var(--good);
    background: var(--good);
  }
  .dots i.new {
    animation: stamp-in 0.35s ease-out;
  }
  .num {
    font-variant-numeric: tabular-nums;
  }
  @keyframes stamp-in {
    from {
      transform: scale(1.8);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dots i.new {
      animation: none;
    }
  }
</style>
