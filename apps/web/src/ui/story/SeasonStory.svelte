<script lang="ts">
  // T-11-1005 이야기로 보는 시즌 결산. 장 · 값 · 문구는 app-core seasonStory.ts가 정하고 여기서는 그리기와 넘기기만 한다.
  import { onMount, untrack } from 'svelte';
  import { cardAvatarSpec } from '@offside/game/avatar';
  import {
    saveStoryMuted, saveStoryReaction, STORY_PAGE_MS, storyCards, storyMuted, storyPages, storyReaction, storyTracker, type StoryRecap,
  } from '@offside/app-core/seasonStory';
  import { STORY_REACTIONS, type StoryCardKey, type StoryReaction } from '@offside/app-core/storyActions';
  import { seasonStoryText as L } from '@offside/app-core/i18n/ko/seasonStory';
  import { teamSeasonLabel } from '@offside/app-core/seasonName';
  import { num } from '@offside/app-core/teamText';
  import { trackFunnel } from '../../analytics/index.js';
  import { playStory } from '../bgm.svelte.js';
  import storySrc from '../../assets/bgm-story.m4a?url';
  import { goNew } from '../nav.js';
  import { lockScroll } from '../scrollLock.js';
  import PixelAvatar from '../PixelAvatar.svelte';
  import Led from './Led.svelte';
  import StoryShare from './StoryShare.svelte';
  import StoryStage from './StoryStage.svelte';

  const { recap, onclose }: { recap: StoryRecap; onclose: () => void } = $props();
  // 여는 동안 결산은 바뀌지 않는다.
  const [season, pages, cards] = untrack(() => [recap.season, storyPages(recap), storyCards(recap)] as const);
  const track = untrack(() => storyTracker(season, trackFunnel));
  let dialog: HTMLDialogElement;
  let main: HTMLElement;
  let width = $state(0);
  let height = $state(0);
  let at = $state(0);
  let answer = $state<number | 'skip' | null>(null);
  let sheet = $state<StoryCardKey | null>(null);
  let muted = $state(storyMuted());
  let reaction = $state<StoryReaction | null>(storyReaction(season));
  const page = $derived(pages[at]!);
  const last = $derived(at === pages.length - 1);
  const cam = $derived(page.key === 'open' ? 'wide' : page.figures?.length || page.quiz ? 'pitch' : 'stand');
  const asking = $derived(!!page.quiz && answer === null);

  onMount(() => {
    dialog.showModal();
    const unlock = lockScroll();
    track('open');
    return () => { playStory(null); dialog.close(); unlock(); };
  });
  $effect(() => { playStory(muted ? '' : storySrc); });
  $effect(() => {
    const { key } = page;
    const end = last;
    const id = setTimeout(() => { track(`page_${key}`); if (end) track('end'); }, STORY_PAGE_MS);
    return () => clearTimeout(id);
  });

  function move(step: 1 | -1) {
    const to = at + step;
    if (to < 0 || to >= pages.length) return;
    if (step > 0 && asking) return reveal('skip');
    at = to;
    main.scrollTop = 0;
  }
  function reveal(v: number | 'skip') {
    answer = v;
    track(v === 'skip' ? 'quiz_skip' : v === page.quiz!.right ? 'quiz_right' : 'quiz_wrong');
  }
  function replay() { track('replay'); at = 0; answer = null; }
  function mute() { muted = !muted; saveStoryMuted(muted); track(muted ? 'music_off' : 'music_on'); }
  function react(v: StoryReaction) { reaction = v; saveStoryReaction(season, v); track(`react_${v}`); }
  function open(card: StoryCardKey) { track(`from_${card}`); sheet = card; }
  function create() { track('create'); onclose(); goNew(); }
  function key(e: KeyboardEvent) {
    if (sheet || (e.target as HTMLElement).matches('input')) return;
    if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
  }
  // 빈 곳을 누르거나 옆으로 밀어 넘긴다. 버튼 · 공유 카드 위에서는 넘기지 않는다.
  let from: { x: number; y: number } | null = null;
  const plain = (e: Event) => !(e.target as HTMLElement).closest('button,input,label,[data-story-share]');
  function down(e: PointerEvent) { from = plain(e) ? { x: e.clientX, y: e.clientY } : null; }
  function up(e: PointerEvent) {
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    from = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) return move(dx < 0 ? 1 : -1);
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) return;
    const box = main.getBoundingClientRect();
    move(e.clientX - box.left < box.width * 0.3 ? -1 : 1);
  }
</script>

<dialog bind:this={dialog} aria-label={L.aria({ season: teamSeasonLabel(season) })} data-season-story={page.key} onkeydown={key}
  oncancel={(e) => { e.preventDefault(); if (sheet) sheet = null; else onclose(); }}>
  <div class="frame" bind:clientWidth={width} bind:clientHeight={height}>
    <StoryStage {width} {height} {cam} ad={`OFFSIDE   ${L.recapName({ season: teamSeasonLabel(season) })}`} />
    <header>
      <div class="dots" aria-hidden="true">{#each pages as p, i (p.key)}<i class:on={i <= at}></i>{/each}</div>
      <div class="bar">
        <b>{teamSeasonLabel(season)}</b>
        <button data-act="story-music" aria-pressed={!muted} aria-label={muted ? L.musicOn : L.musicOff} onclick={mute}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" />{#if muted}<path d="M3 3l18 18" />{/if}</svg>
        </button>
        <button data-act="story-close" aria-label={L.close} onclick={onclose}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </div>
    </header>

    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <main bind:this={main} onpointerdown={down} onpointerup={up} onpointercancel={() => (from = null)}>
      {#key at}
        <section class={page.key} aria-live="polite" data-story-page={page.key}>
          <small>{page.small}</small>
          {#if page.title}<h2>{page.title}</h2>{/if}
          {#if page.led}<Led text={page.led} {width} max={Math.round(height * (page.squad || page.key === 'kind' ? 0.12 : page.key === 'next' ? 0.13 : 0.19))} />{/if}
          {#if page.body}<p>{page.body}</p>{/if}

          {#if page.quiz}
            {#if answer === null}
              <div class="options">{#each page.quiz.options as o (o)}<button data-quiz={o} onclick={() => reveal(o)}>{L.goals({ n: num(o) })}</button>{/each}</div>
            {:else}
              <Led text={L.goals({ n: num(page.quiz.right) })} {width} max={Math.round(height * 0.19)} />
              <p class="result" data-quiz-result>{answer === page.quiz.right ? L.quizRight({ goals: num(page.quiz.right) }) : L.quizWrong({ goals: num(page.quiz.right) })}</p>
            {/if}
          {/if}

          {#if page.tenths !== undefined}<div class="tenths" aria-hidden="true">{#each { length: 10 } as _, i (i)}<i class:on={i < page.tenths}></i>{/each}</div>{/if}

          {#if page.squad}
            <div class="legend">{#each page.legend ?? [] as l (l.who)}<span class={l.who}>{l.text}</span>{/each}</div>
            <div class="pitch">
              {#each page.squad as s, i (i)}
                <div class="spot {s.who}" style:left="{7 + s.x * 0.86}%" style:top="{12 + ((s.y - 16) / 75) * 74}%">
                  <b>{#if s.face}<span class="face"><PixelAvatar spec={cardAvatarSpec(s.face)} portrait /></span>{/if}<i>{Math.round(s.rating)}</i></b><span>{s.name}</span>
                </div>
              {/each}
            </div>
          {/if}

          {#if page.seats !== undefined}<div class="seats" aria-hidden="true">{#each { length: 100 } as _, i (i)}<i class:on={i < page.seats}></i>{/each}</div>{/if}

          {#if page.rows?.length}
            <dl class="rows">
              {#each page.rows as r, i (i)}
                <div class:on={r.on}>
                  <dt>{r.label}{#if r.sub}<small>{r.sub}</small>{/if}</dt><dd>{r.value}</dd>
                  {#if r.share !== undefined}<u aria-hidden="true" style:--w="{r.share}%"></u>{/if}
                </div>
              {/each}
            </dl>
          {/if}

          {#if page.key === 'cards'}
            <StoryShare {cards} {season} {track} />
          {:else if page.key === 'next'}
            <button class="create" data-act="story-create" onclick={create}>{L.create}</button>
            <div class="ask" role="group" aria-label={L.askTitle}>
              <h3>{L.askTitle}</h3>
              <div>{#each STORY_REACTIONS as v (v)}<button data-react={v} aria-pressed={reaction === v} onclick={() => react(v)}>{L[v]}</button>{/each}</div>
              <p role="status">{reaction ? L.askThanks : ''}</p>
            </div>
          {:else if page.figures?.length}
            <div class="figures n{page.figures.length}" aria-hidden="true">{#each page.figures as f (f.careerId)}<span><PixelAvatar spec={cardAvatarSpec(f)} /></span>{/each}</div>
          {/if}
        </section>
      {/key}
    </main>

    <footer>
      <button data-act="story-back" disabled={at === 0} onclick={() => move(-1)}>{L.back}</button>
      <span class="count">{L.page({ n: at + 1, total: pages.length })}</span>
      {#if page.card}<button data-act="story-card" onclick={() => open(page.card!)}>{L.share}</button>{/if}
      {#if last}<button class="go" data-act="story-replay" onclick={replay}>{L.replay}</button>
      {:else}<button class="go" data-act="story-next" onclick={() => move(1)}>{asking ? L.reveal : L.next}</button>{/if}
    </footer>

    {#if sheet}
      <div class="sheet" role="group" aria-label={L.cardsTitle} data-story-sheet>
        <div class="bar"><b>{L.cardsTitle}</b><button data-act="story-sheet-close" aria-label={L.close} onclick={() => (sheet = null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></div>
        <StoryShare {cards} {season} first={sheet} {track} />
      </div>
    {/if}
  </div>
</dialog>

<style>
  dialog {--led:#ffc04a;--dim:#9db0c6;--rule:#ffffff24;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#030407;color:#eef3f9;overflow:hidden;}
  dialog::backdrop {background:#000;}
  .frame {position:relative;isolation:isolate;display:flex;flex-direction:column;width:100%;height:100%;max-width:min(100%,62dvh);max-height:940px;margin:auto;overflow:hidden;container-type:size;}
  @media(max-width:600px) {.frame {max-width:100%;max-height:none;}}
  button {min-width:44px;min-height:44px;padding:0 14px;border:0;border-radius:4px;background:#ffffff1c;color:inherit;font-family:inherit;font-size:15px;font-weight:700;line-height:1.2;}
  button:disabled {opacity:.35;}
  button:focus-visible {outline:2px solid var(--led);outline-offset:2px;}
  svg {display:block;width:22px;height:22px;margin:auto;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;}
  header {position:relative;z-index:1;flex:none;padding:calc(10px + var(--safe-t,0px)) 22px 0;}
  .dots {display:flex;gap:4px;}.dots i {flex:1;height:3px;border-radius:2px;background:#ffffff33;}.dots .on {background:#fff;}
  .bar {display:flex;align-items:center;gap:6px;min-height:52px;}.bar b {flex:1;font-size:15px;}.bar button {padding:0;}
  main {position:relative;z-index:1;flex:1 1 0;min-height:0;overflow:hidden auto;touch-action:pan-y;}
  section {display:flex;flex-direction:column;gap:min(12px,1.6cqh);min-height:100%;height:100%;box-sizing:border-box;padding:min(8px,1cqh) 22px min(10px,1.2cqh);}
  small {color:var(--dim);font-size:14px;font-weight:700;}
  h2 {margin:0;font-size:min(7cqw,4cqh);line-height:1.28;font-weight:800;letter-spacing:-.02em;white-space:pre-line;text-wrap:balance;overflow-wrap:anywhere;}
  h3 {margin:0;font-size:16px;}
  p {margin:0;font-size:min(4.2cqw,17px);line-height:1.5;color:#d5dee8;font-weight:600;word-break:keep-all;overflow-wrap:anywhere;}
  .figures {flex:1 1 0;min-height:12cqh;display:flex;align-items:flex-end;justify-content:center;margin:auto -22px 0;}
  .figures span {display:flex;height:84%;max-height:62cqw;min-width:0;margin:0 -9%;}
  .figures.n3 span:nth-child(2),.figures.n2 span {height:100%;max-height:72cqw;z-index:1;}
  .figures.n1 span {height:100%;max-height:100cqw;}
  .figures :global(canvas) {height:100%;width:auto;filter:drop-shadow(0 8px 10px #0009);}
  .options {display:grid;gap:8px;margin-top:1cqh;}
  .options button {min-height:min(60px,8.4cqh);background:#090c11e8;border:1px solid #4a5664;padding:4px 18px;text-align:left;font-size:min(6.4cqw,25px);font-weight:800;}
  .result {color:#fff;}
  .tenths {display:flex;gap:5px;}.tenths i {flex:1;height:min(12px,1.7cqh);background:#ffffff26;border-radius:1px;}.tenths .on {background:var(--led);box-shadow:0 0 10px #ffae2e80;}
  .legend {display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 10px;font-size:min(13.5px,3.6cqw);font-weight:700;color:#d5dee8;}
  .legend span:before {content:"";display:inline-block;width:10px;height:10px;margin-right:6px;border-radius:2px;background:#fff;}
  .legend .raised:before {background:var(--led);}.legend .youth:before {background:none;outline:1px dashed #b9c6d4;}
  .pitch {position:relative;flex:1 1 0;min-height:40cqh;border:2px solid #ffffff8c;background:linear-gradient(#0000 60%,#0006),repeating-linear-gradient(#1a5f38 0 10%,#1f6b40 10% 20%);}
  .pitch:before {content:"";position:absolute;inset:50% 0 auto;border-top:2px solid #ffffff73;}
  .spot {position:absolute;display:flex;flex-direction:column;align-items:center;width:21%;transform:translateX(-50%);text-align:center;}
  .spot b {position:relative;font-size:min(5.4cqw,2.8cqh);line-height:1.1;font-weight:800;font-variant-numeric:tabular-nums;}
  .spot i {display:block;position:relative;padding:2px 7px;border-radius:3px;background:#07090c;font-style:normal;}
  .spot > span:last-child {max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:min(12.5px,1.9cqh);line-height:1.4;font-weight:700;text-shadow:0 0 4px #06210f,0 1px 3px #06210f;}
  .raised b {color:var(--led);}.youth i {color:#b9c6d4;background:#07090c80;outline:1px dashed #ffffff80;}
  .face {width:min(13cqw,6.4cqh);aspect-ratio:1;position:absolute;bottom:calc(100% - 6px);left:50%;transform:translateX(-50%);border:2px solid var(--led);border-radius:50%;background:#7c1a30;overflow:hidden;box-shadow:0 0 14px #ffae2e66;}
  .face :global(canvas) {display:block;width:100%;height:auto;}
  .seats {display:grid;grid-template-columns:repeat(20,1fr);gap:min(5px,.7cqh) 4px;}.seats i {height:min(15px,1.9cqh);border-radius:4px 4px 1px 1px;background:#33404f;}.seats .on {background:var(--led);box-shadow:0 0 12px 2px #ffae2e99;}
  .rows {display:flex;flex-direction:column;margin:0;}
  .rows > div {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:2px 12px;padding:min(12px,1.35cqh) 0;border-top:1px solid var(--rule);}
  dt {flex:1 1 0;min-width:0;font-size:min(16px,4.2cqw);font-weight:700;line-height:1.35;overflow-wrap:anywhere;}dt small {display:block;font-size:min(13px,3.5cqw);font-weight:600;}
  dd {margin:0;font-size:min(17px,4.5cqw);font-weight:800;font-variant-numeric:tabular-nums;}
  .rows .on dt,.rows .on dd {color:var(--led);}.rows .on small {color:#e6d3a6;}
  .rows u {flex:0 0 100%;height:min(18px,2.4cqh);background:linear-gradient(90deg,transparent 80%,#0a0d12 0) 0/6px 100%,linear-gradient(#a9b8c9,#a9b8c9) 0/var(--w) 100% no-repeat,#232b35;}
  .rows .on u {background:linear-gradient(90deg,transparent 80%,#0a0d12 0) 0/6px 100%,linear-gradient(var(--led),var(--led)) 0/var(--w) 100% no-repeat,#232b35;}
  .position .rows,.kind .rows,.rank .rows {flex:1 1 0;justify-content:space-evenly;}
  .position .rows u {height:min(26px,3cqh);}
  .team .rows {display:grid;grid-template-columns:repeat(3,1fr);margin-top:auto;}
  .team .rows > div {flex-direction:column-reverse;align-items:flex-start;gap:4px;padding:min(18px,2.2cqh) 0;}
  .team .rows > div:nth-child(n+2):nth-child(-n+3) {padding-left:16px;border-left:1px solid var(--rule);}
  .team .rows dt {flex:none;color:var(--dim);}.team .rows dd {font:400 min(17cqw,9.5cqh)/1 'Story Led',var(--display);}
  .team .rows > div:last-child {grid-column:1/-1;flex-direction:row;align-items:center;}.team .rows > div:last-child dd {font-size:min(8cqw,4.6cqh);}
  @container (max-height:660px) {.rank .rows > div:nth-child(n+3) {display:none;}}
  .create {flex:none;min-height:52px;background:#eef3f9;color:#0a0e14;font-size:17px;}
  .ask {margin-top:auto;padding-top:min(16px,1.8cqh);border-top:1px solid var(--rule);}
  .ask > div {display:flex;gap:6px;margin:10px 0 6px;}.ask button {flex:1 1 auto;padding:0 6px;font-size:min(15px,4.1cqw);}.ask p {min-height:22px;font-size:14px;}
  .ask [aria-pressed=true] {background:var(--led);color:#1b1200;}
  footer {position:relative;z-index:1;flex:none;display:flex;align-items:center;gap:6px;padding:8px 22px calc(12px + var(--safe-b,0px));}
  .count {flex:1;text-align:center;font-size:13px;font-weight:700;color:#d5dee8;font-variant-numeric:tabular-nums;text-shadow:0 1px 5px #000;}
  .go {min-width:96px;background:#eef3f9;color:#0a0e14;}
  .sheet {position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;box-sizing:border-box;padding:calc(6px + var(--safe-t,0px)) 22px calc(8px + var(--safe-b,0px));background:#10151c;}
</style>
