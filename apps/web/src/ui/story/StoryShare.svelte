<script lang="ts">
  // 공유 카드 고르기. 미리보기 캔버스가 곧 올라가는 이미지다. 누르는 순간 공유 창이 뜨게 파일을 미리 만든다.
  import { onMount } from 'svelte';
  import { cardHasNames, storyShareText, type StoryCard } from '@offside/app-core/seasonStory';
  import type { StoryCardKey } from '@offside/app-core/storyActions';
  import { shareFailure, shareStep } from '@offside/app-core/shareActions';
  import { seasonStoryText as L } from '@offside/app-core/i18n/ko/seasonStory';
  import { cardBlob, drawStoryCard, type StoryShape } from './storyCard.js';

  const { cards, season, first, track }: { cards: StoryCard[]; season: number; first?: StoryCardKey | undefined; track: (action: string) => void } = $props();
  // svelte-ignore state_referenced_locally
  let key = $state(first ?? cards[0]!.key);
  let shape = $state<StoryShape>('story');
  let names = $state(false);
  let file = $state.raw<File | null>(null);
  let message = $state('');
  let failed = $state(false);
  let canvas: HTMLCanvasElement;
  let tabs: HTMLElement;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const card = $derived(cards.find((c) => c.key === key) ?? cards[0]!);
  const canShare = $derived.by(() => {
    try { return !!file && typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] }); } catch { return false; }
  });
  onMount(() => () => clearTimeout(timer));

  let turn = 0;
  $effect(() => {
    const my = ++turn;
    const [c, s, n] = [card, shape, names];
    file = null;
    failed = false;
    void (async () => {
      try {
        if (!(await drawStoryCard(canvas, c, season, s, n, () => my === turn))) return;
        const blob = await cardBlob(canvas);
        if (my !== turn) return;
        file = new File([blob], `offside-recap-s${season}-${c.key}-${s}.jpg`, { type: 'image/jpeg' });
        shareStep('recap', 'made');
      } catch {
        if (my !== turn) return;
        failed = true;
        shareStep('recap', 'make_fail');
      }
    })();
    return () => { if (my === turn) turn++; };
  });

  function say(text: string) {
    message = text;
    clearTimeout(timer);
    timer = setTimeout(() => (message = ''), 3500);
  }
  function pick(next: StoryCardKey) {
    key = next;
    track(`card_${next}`);
    tabs.querySelector(`[data-card="${next}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function setShape(next: StoryShape) { shape = next; track(`shape_${next}`); }
  function save() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    shareStep('recap', 'save');
    track(`saved_${card.key}`);
    say(L.saved);
  }
  async function share() {
    if (!file) return;
    shareStep('recap', 'click');
    if (!canShare) return save();
    const done = card.key;
    if (shape === 'story') shareStep('recap', 'story');
    shareStep('recap', 'sheet');
    try {
      await navigator.share({ files: [file], text: storyShareText(card, season, names) });
      shareStep('recap', 'returned');
      track(`shared_${done}`);
    } catch (e) {
      shareFailure('recap', e);
      // 공유 창을 닫은 건 실패가 아니다.
      if ((e as DOMException | null)?.name !== 'AbortError') save();
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(storyShareText(card, season, names));
      shareStep('recap', 'copy');
      say(L.copied);
    } catch { say(L.copyFail); }
  }
</script>

<div class="studio" data-story-share data-ready={file ? `${card.key}-${shape}-${names}` : null}>
  <div class="picks" bind:this={tabs} role="group" aria-label={L.cardsTitle}>
    {#each cards as c (c.key)}<button data-card={c.key} aria-pressed={c.key === card.key} onclick={() => pick(c.key)}>{c.tab}</button>{/each}
  </div>
  <button class="preview" aria-label={L.preview({ card: card.tab })} onclick={() => pick(cards[(cards.indexOf(card) + 1) % cards.length]!.key)}>
    <canvas bind:this={canvas} class:feed={shape === 'feed'} aria-hidden="true"></canvas>
  </button>
  <div class="opts">
    <div class="seg" role="group">{#each ['story', 'feed'] as const as s (s)}<button data-shape={s} aria-pressed={shape === s} onclick={() => setShape(s)}>{L[s]}</button>{/each}</div>
    {#if cardHasNames(card)}<label><input type="checkbox" bind:checked={names} onchange={() => { if (names) track('name_on'); }} />{L.names}</label>{/if}
  </div>
  <div class="acts">
    <button class="main" data-act="story-share" disabled={!file} onclick={share}>{canShare ? L.shareNow : L.save}</button>
    {#if canShare}<button data-act="story-save" onclick={save}>{L.saveShort}</button>{/if}
    <button data-act="story-copy" onclick={copy}>{L.copy}</button>
  </div>
  <p class="say" role="status">{failed ? L.makeFail : message}</p>
</div>

<style>
  .studio {display:flex;flex-direction:column;gap:10px;flex:1 1 0;min-height:0;}
  button {min-height:44px;padding:0 14px;border:0;border-radius:4px;background:#ffffff1c;color:#eef3f9;font:700 15px/1.2 var(--body);white-space:nowrap;}
  button:disabled {opacity:.55;}
  .picks {display:flex;gap:6px;flex:none;margin:0 -22px;padding:0 22px;overflow-x:auto;scrollbar-width:none;}
  .picks button {flex:none;}
  [aria-pressed=true] {background:#eef3f9;color:#0a0e14;}
  .preview {flex:1 1 0;min-height:140px;padding:0;background:none;display:flex;align-items:center;justify-content:center;}
  canvas {display:block;height:100%;max-width:100%;aspect-ratio:9/16;object-fit:contain;box-shadow:0 12px 44px #000b;}
  canvas.feed {aspect-ratio:4/5;}
  .opts {display:flex;align-items:center;justify-content:space-between;gap:10px;flex:none;}
  .seg {display:flex;}
  .seg button:first-child {border-radius:4px 0 0 4px;}.seg button:last-child {border-radius:0 4px 4px 0;}
  label {white-space:nowrap;display:flex;align-items:center;gap:8px;min-height:44px;font-size:15px;font-weight:700;}
  input {width:20px;height:20px;accent-color:#ffc04a;}
  .acts {display:flex;gap:6px;flex:none;}
  .main {flex:1;background:#ffc04a;color:#1b1200;}
  .say {margin:0;min-height:20px;font-size:14px;text-align:center;flex:none;}
</style>
