<script lang="ts">
  // T-11-971 감독 커리어 엔딩 크레딧. 커리어가 끝나는 순간 감독 화면이 열고, 감독 카드에서 다시 본다. 선수 은퇴 리포트(LegendReport)의
  // 필름 바탕 · 장면 등장 · 마지막 휘슬 · 커리어 재생을 그대로 쓰고, 이미 받은 감독 결과만 그린다(서버 요청 없음).
  import { NATION_BY_CODE, flagOf } from '@offside/contracts/nations';
  import { FORMATION_IDS } from '@offside/contracts/owner-team';
  import { bestFormation } from '@offside/app-core/managerCard';
  import { managerCreditScenes, seasonsText, spanText } from '@offside/app-core/managerCredits';
  import { EVENT_ICON } from '@offside/app-core/legendReport';
  import { gradeTier } from '@offside/app-core/reveal';
  import { legendText as L } from '@offside/app-core/i18n/ko/legend';
  import { managerText as M } from '@offside/app-core/i18n/ko/manager';
  import { manager3Text as T } from '@offside/app-core/i18n/ko/manager3';
  import { managerCreditsText as C } from '@offside/app-core/i18n/ko/managerCredits';
  import { managerAvatarSpec } from '@offside/game/avatar';
  import { tn } from '@offside/game/i18n/names';
  import { endingDesc, endingName, leagueName, specialName, styleName } from '@offside/game/manager';
  import { M3_ATTRS, squadDisplayName } from '@offside/game/manager3';
  import ClubMark from './ClubMark.svelte';
  import CountUp from './CountUp.svelte';
  import CreditDock from './CreditDock.svelte';
  import FilmFinale from './FilmFinale.svelte';
  import { filmReveal } from './filmReveal.js';
  import { goBack } from './history.svelte.js';
  import { motionOK } from './motion.js';
  import { go } from './nav.js';
  import PixelAvatar from './PixelAvatar.svelte';
  import RevealFx from './RevealFx.svelte';
  import { playSfx } from './sfx.js';
  import { appState } from './state.svelte.js';
  import Topbar from './Topbar.svelte';

  const c = $derived(appState.managerCredits);
  const s = $derived(c && managerCreditScenes(c));
  const country = $derived(c?.nation ? NATION_BY_CODE.get(c.nation) : undefined);
  const attrs = $derived(c?.result.v3?.attrs);
  const topAttrs = $derived(attrs ? [...M3_ATTRS].sort((a, b) => attrs[b] - attrs[a]).slice(0, 2) : []);
  const topFormation = $derived(c && bestFormation(c.result));
  const youth = $derived(c?.result.v3?.youthStars ?? 0);

  let root = $state<HTMLDivElement>();
  const playing = motionOK;
  const seen = $state({ highlights: false, scrolled: false });
  const { reveal, stop } = filmReveal((key) => {
    if (key === 'highlights') seen.highlights = true;
    else seen.scrolled = true;
  });
  $effect(() => stop);
  if (appState.managerCredits?.fresh) playSfx('fulltime');

  const leave = () => goBack(() => go('manager'));
</script>

<div class="wrap" bind:this={root} data-manager-credits={c?.careerId}>
  <Topbar />
  {#if c && s}
    {@const r = c.result}
    <article class="film" class:playing aria-label={C.reportLabel({ name: c.name })}>
      <section class="film-open" class:credit-in={playing} data-credit="manager">
        <PixelAvatar spec={managerAvatarSpec(c.careerId, c.faceAge, c.look)} />
        <div class="eyebrow film-kicker">Full Time</div>
        <h1>{#if country}<span class="film-flag" role="img" aria-label={tn(country.ko)} title={tn(country.ko)}>{flagOf(country.code)}</span> {/if}{c.name}</h1>
        <div class="film-sub">{[C.role, M.seasons({ n: r.seasons }), c.age !== null && C.endedAge({ age: c.age })].filter(Boolean).join(' · ')}</div>
        <div class="film-pills" class:credit-late={playing}>
          <span class="pill pill-gold">{endingName(r.ending)}</span>
          {#if s.winRate !== null}<span class="pill">{C.winRate({ pct: s.winRate })}</span>{/if}
          {#if r.v3}<span class="pill">{T.licenseLabel({ license: r.v3.license })}</span>{/if}
        </div>
        {#if s.clubs.length}
          <ol class="film-clubs" class:credit-late={playing} aria-label={C.journeyTitle}>
            {#each s.clubs as club (club)}
              <li title={tn(club)}><span class="fc"><ClubMark name={club} size={34} /><span>{tn(club)}</span></span></li>
            {/each}
          </ol>
        {/if}
        <section class="film-stats" data-credit="highlights" aria-label={L.statsLabel} use:reveal>
          {#each s.stats as [label, value] (label)}
            <div><b><CountUp {value} animate={playing} run={seen.highlights} /></b><span>{label}</span></div>
          {/each}
        </section>
        {#if !s.chapters.length}<p class="film-note">{M.seasonLogNone}</p>{/if}
        {#if playing && !seen.scrolled}<div class="film-cue" aria-hidden="true">{C.scrollCue}<i>↓</i></div>{/if}
      </section>

      {#if s.chapters.length}
        <header class="film-head" data-credit="journey" use:reveal>
          <div class="eyebrow film-kicker">The Journey</div>
          <h2>{C.journeyTitle}</h2>
        </header>
        <ol class="film-rail">
          {#each s.chapters as ch, i (i)}
            <li class="chapter" data-credit="journey-{i}" use:reveal>
              <div class="ch-years">{spanText(ch)}</div>
              <h3 class="ch-club"><ClubMark name={ch.club} size={24} /> {tn(ch.club)}</h3>
              <div class="ch-meta">{[ch.leagues.map(leagueName).join(' → '), M.seasons({ n: ch.seasons })].filter(Boolean).join(' · ')}</div>
              <div class="ch-stats">
                <span><b>{ch.w}</b>{M.tallyW}</span><span><b>{ch.d}</b>{M.tallyD}</span><span><b>{ch.l}</b>{M.tallyL}</span>
              </div>
              {#if ch.events.length}
                <ul class="ch-events">
                  {#each ch.events as e, j (e.text)}
                    <li class="ev ev-{e.kind}" style="--i:{j}">
                      <span class="ev-ic" aria-hidden="true">{EVENT_ICON[e.kind]}</span>
                      <span>{e.text}{#if e.seasons.length > 1} <b class="ev-n">×{e.seasons.length}</b>{/if}<span class="ev-y">{seasonsText(e.seasons)}</span></span>
                    </li>
                  {/each}
                </ul>
              {/if}
            </li>
          {/each}
        </ol>
      {/if}

      {#if s.best}
        {@const b = s.best}
        <section class="mc-scene" data-credit="best" use:reveal>
          <div class="eyebrow film-kicker">Best Season</div>
          <h2>{C.bestTitle}</h2>
          <ClubMark name={b.club} size={48} />
          <div class="mc-big">{tn(b.club)}</div>
          <p>{[seasonsText([b.n]), b.league && leagueName(b.league)].filter(Boolean).join(' · ')}</p>
          <p>{C.bestRank({ rank: b.rank, teams: b.teams })} · {M.record({ w: b.w, d: b.d, l: b.l })}</p>
          {#if b.badges.length}<div class="film-pills">{#each b.badges as t (t)}<span class="pill pill-gold">{t}</span>{/each}</div>{/if}
        </section>
      {/if}

      {#if s.honours.length}
        <section class="film-roll" data-credit="honours" use:reveal>
          <div class="eyebrow film-kicker">Honours</div>
          <h2>{C.honoursTitle}</h2>
          {#each s.honours as h, j (h.name)}
            <div class="roll-line" style="--i:{j}"><b>{h.name}{h.n > 1 ? ` ×${h.n}` : ''}</b><span>{h.when}</span></div>
          {/each}
        </section>
      {/if}

      <section class="mc-scene" data-credit="tactics" use:reveal>
        <div class="eyebrow film-kicker">The Playbook</div>
        <h2>{C.tacticsTitle}</h2>
        <div class="film-attrs mc-three">
          <dl>
            {#each FORMATION_IDS as f (f)}
              <div class:top={f === topFormation}><dt>{f}</dt><dd>{M.mastery({ grade: r.mastery[f] })}</dd></div>
            {/each}
          </dl>
        </div>
        <p>{M.style} {styleName(r.style)} · {M.specials} {r.specials.length ? r.specials.map(specialName).join(' · ') : M.noSpecials}</p>
        {#if attrs}
          <div class="film-attrs mc-three" aria-label={C.attrsTitle} role="group">
            <div class="eyebrow film-kicker">{C.attrsTitle}</div>
            <dl>
              {#each M3_ATTRS as k (k)}
                <div class:top={topAttrs.includes(k)}><dt>{T[`attr_${k}`]}</dt><dd>{attrs[k]}</dd></div>
              {/each}
            </dl>
          </div>
        {/if}
      </section>

      {#if c.stars.length || youth}
        <section class="film-roll" data-credit="players" use:reveal>
          <div class="eyebrow film-kicker">The Squad</div>
          <h2>{C.playersTitle}</h2>
          {#if c.stars.length}
            <p class="film-note">{C.playersNote}</p>
            {#each c.stars as p, j (p.name)}
              <div class="roll-line" style="--i:{j}"><b>{squadDisplayName(p.name)}</b><span>{C.starLine(p)}</span></div>
            {/each}
          {/if}
          {#if youth}<p class="film-note mc-youth">{C.youth({ n: youth })}</p>{/if}
        </section>
      {/if}

      <section class="film-pot" data-credit="grade" use:reveal>
        <div class="eyebrow film-kicker">Manager Card</div>
        <p>{C.gradeTitle}</p>
        <b data-manager-credits-grade>{#if c.fresh}<RevealFx grade={r.grade} text={r.grade} tier={gradeTier(r.grade)} />{:else}{r.grade}{/if}</b>
        <p>{endingDesc(r.ending)}</p>
      </section>

      <section class="film-finale" data-credit="finale" use:reveal>
        <FilmFinale name={c.name} age={c.age} club={s.lastClub} />
      </section>
    </article>
    {#if c.pending}
      <button class="btn btn-primary btn-block" data-act="manager-credits-done" onclick={leave}>{C.toCard}</button>
    {/if}
  {/if}
  <CreditDock {root} play={!!c} onback={leave} />
</div>

<style>
  .mc-scene {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    text-align: center;
  }
  .mc-scene p {
    margin: 0;
    color: var(--film-muted);
    font-size: var(--fs-body2);
  }
  .mc-big {
    font-family: var(--display);
    font-size: 2rem;
    font-weight: 700;
    line-height: 1.05;
  }
  .mc-three dl {
    grid-template-columns: repeat(3, 1fr);
  }
  .mc-youth {
    margin-top: 8px;
  }
  .film-pot :global(.rv-text) {
    color: inherit;
  }
</style>
