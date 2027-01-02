<script lang="ts">
  // T-10-122 홈 전광판. 헤더와 첫 카드 사이에서 이적·프로 입단·서버 최초 기록·신기록 소식이 오른쪽에서 왼쪽으로
  // 천천히 흐른다(서버에 실제로 올라온 기록만 — ticker.ts). 같은 줄을 두 벌 이어 붙여 -50%까지 밀면 끊김 없이
  // 돈다. 새로 받은 소식은 한 바퀴가 끝날 때 바꿔 끼워 흐르던 글이 튀지 않게 한다. 마우스를 올리거나 누르고 있으면
  // 멈춘다. 감속 모션이면 흐르지 않고 한 줄씩 바꿔 보여 준다. T-11-440 오른쪽 끝 버튼으로 멈추거나(흐름 · 한 줄씩 바꾸기 모두)
  // 다시 흐르게 한다. 멈춤은 이 브라우저에 남긴다.
  // 첫 화면이 밀리지 않게(CLS — T-10-038) 응답 전·실패·빈 목록에도 같은 높이의 줄을 그린다.
  import { onMount } from 'svelte';
  import { TICKER_POLL_SEC } from '@offside/contracts/polling';
  import { getTicker } from '@offside/app-core/api/client';
  import { clubById } from '@offside/game/clubs';
  import { tn } from '@offside/game/i18n/names';
  import { agoKo } from '@offside/app-core/format';
  import { motionOK } from './motion.js';
  import { tickerItems, type TickerItem } from '@offside/app-core/ticker';
  import ClubMark from './ClubMark.svelte';
  import { homeText as L } from '@offside/app-core/i18n/ko/home';

  /** 흐르는 속도(px/초). 한글 한 줄을 편히 읽을 만큼 천천히. */
  const SPEED = 42;
  const STILL_STEP_MS = 5_000;

  let items = $state<TickerItem[]>([]);
  let next: TickerItem[] | null = null;
  let skew = 0;
  let now = $state(Date.now());
  let copyW = $state(0);
  let still = $state(0);
  const PAUSE_KEY = 'ft_ticker_paused';
  let paused = $state(readPaused());
  function readPaused() {
    try {
      return localStorage.getItem(PAUSE_KEY) === '1';
    } catch {
      return false;
    }
  }
  function togglePause() {
    paused = !paused;
    try {
      if (paused) localStorage.setItem(PAUSE_KEY, '1');
      else localStorage.removeItem(PAUSE_KEY);
    } catch {
      // 저장하지 못해도 이번 화면에서는 멈춘다.
    }
  }

  const tag = (kind: TickerItem['kind']): string =>
    ({ transfer: L.tagTransfer, debut: L.tagDebut, first: L.tagFirst, record: L.tagRecord })[kind];
  const club = (id: string) => clubById(id)?.name ?? '';
  const ago = (at: string) => agoKo(now + skew - Date.parse(at));
  const duration = $derived(copyW ? copyW / SPEED : 0);

  async function load() {
    const r = await getTicker();
    if (!r.ok) return;
    skew = Date.parse(r.data.now) - Date.now();
    const fresh = tickerItems(r.data);
    // 처음이거나 흐르지 않을 때는 바로, 흐르는 중이면 한 바퀴가 끝날 때 바꾼다.
    if (!items.length || !motionOK) {
      items = fresh;
      now = Date.now();
    } else next = fresh;
  }
  function looped() {
    now = Date.now();
    if (next) {
      items = next;
      next = null;
    }
  }

  onMount(() => {
    void load();
    const loadIfVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const poll = setInterval(loadIfVisible, TICKER_POLL_SEC * 1000);
    const step = motionOK
      ? 0
      : setInterval(() => {
          if (!paused) still = (still + 1) % Math.max(1, items.length);
        }, STILL_STEP_MS);
    document.addEventListener('visibilitychange', loadIfVisible);
    return () => {
      clearInterval(poll);
      clearInterval(step);
      document.removeEventListener('visibilitychange', loadIfVisible);
    };
  });
</script>

{#snippet line(x: TickerItem)}
  <span class="tk-item" data-ticker-kind={x.kind}>
    <b class="tk-tag {x.kind}">{tag(x.kind)}</b>
    {#if 'age' in x}
      <span class="tk-who">{x.who}<small>{L.tickerAge({ age: x.age })}</small></span>
      <span class="tk-club"><ClubMark name={club(x.from)} id={x.from} size={14} />{tn(club(x.from))}</span>
      <span class="tk-arrow">→</span>
      <span class="tk-club"><ClubMark name={club(x.to)} id={x.to} size={14} /><strong>{tn(club(x.to))}</strong></span>
    {:else if 'text' in x}
      <span>{tn(x.text)}</span>
      <span class="tk-who">— {x.who}</span>
    {/if}
    <span class="tk-ago">{ago(x.at)}</span>
  </span>
{/snippet}

<div class="home-ticker" class:paused data-home-ticker>
  <div class="tk-view" role="marquee" aria-label={L.tickerAria}>
  {#if !items.length}
    <span class="tk-item tk-idle"><b class="tk-tag">{L.tagTransfer}</b>{L.tickerIdle}</span>
  {:else if !motionOK}
    {@render line(items[still % items.length]!)}
  {:else}
    <div class="tk-track" style:animation-duration="{duration}s" onanimationiteration={looped}>
      <div class="tk-copy" bind:clientWidth={copyW}>
        {#each items as x (x.key)}{@render line(x)}{/each}
      </div>
      <div class="tk-copy" aria-hidden="true">
        {#each items as x (x.key)}{@render line(x)}{/each}
      </div>
    </div>
  {/if}
  </div>
  {#if items.length}
    <button
      class="tk-pause"
      data-act="ticker-pause"
      aria-pressed={paused}
      aria-label={paused ? L.tickerPlay : L.tickerPause}
      onclick={togglePause}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {#if paused}<path d="M8 5.5v13l10.5-6.5z" />{:else}<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />{/if}
      </svg>
    </button>
  {/if}
</div>

<style>
  /* 라이브 현황의 전역 .ticker(세로 목록)와 겹치지 않는 이름. */
  .home-ticker {
    height: 34px;
    display: flex;
    align-items: center;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--surface);
    border: 1px solid transparent;
    font-size: var(--fs-label);
    white-space: nowrap;
  }
  .tk-view {
    flex: 1;
    min-width: 0;
    height: 100%;
    display: flex;
    align-items: center;
    overflow: hidden;
    /* 양 끝이 흐려지며 들어오고 나간다. */
    mask-image: linear-gradient(90deg, transparent, #000 18px, #000 calc(100% - 18px), transparent);
  }
  .tk-pause {
    flex: none;
    width: 34px;
    height: 34px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .tk-pause svg {
    width: 14px;
    height: 14px;
    fill: currentColor;
  }
  .home-ticker.paused .tk-track {
    animation-play-state: paused;
  }
  .tk-track {
    display: flex;
    width: max-content;
    animation: tk-flow linear infinite;
    will-change: transform;
  }
  .home-ticker:hover .tk-track,
  .home-ticker:active .tk-track {
    animation-play-state: paused;
  }
  @keyframes tk-flow {
    to {
      transform: translateX(-50%);
    }
  }
  .tk-copy {
    display: flex;
  }
  .tk-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding-inline: 14px 26px;
    color: var(--ink);
  }
  .tk-idle {
    color: var(--muted);
  }
  .tk-tag {
    font-size: var(--fs-caption2);
    font-weight: 700;
    letter-spacing: 0.02em;
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    color: var(--muted);
    background: color-mix(in srgb, var(--ink) 8%, transparent);
  }
  .tk-tag.transfer,
  .tk-tag.debut {
    color: var(--accent-text);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }
  .tk-tag.first,
  .tk-tag.record {
    color: var(--ink);
    background: color-mix(in srgb, var(--warn) 28%, transparent);
  }
  .tk-who small {
    color: var(--muted);
    margin-left: 2px;
  }
  .tk-club {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .tk-arrow {
    color: var(--muted);
  }
  .tk-ago {
    color: var(--muted);
    font-size: var(--fs-caption);
  }
</style>
