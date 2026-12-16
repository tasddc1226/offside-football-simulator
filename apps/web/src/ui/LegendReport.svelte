<script lang="ts">
  // 은퇴 리포트 본문. 은퇴 직후 화면(Retired) · 명예의 전당 상세(Legend) · 공유 링크(SharedCareer)가 함께 쓴다 —
  // 진행 중 세이브(G)든 저장된 스냅샷이든 LegendView 하나로 그린다.
  // T-10-062: 정보 나열 대신 한 편의 엔딩 크레딧처럼 — 타이틀 → 통산 기록 → 클럽별 챕터(우승·이정표·이야기) →
  // 대표팀 → 우승·수상 롤 → 마지막 휘슬. 은퇴 직후든 다시 볼 때든 사용자가 스크롤해 내려가는 대로 장면이
  // 화면에 들어올 때 하나씩 올라온다. 점수 구성·시즌별 표는 맨 아래 '자세히 보기'에 접어 둔다.
  import { WALL_OF_HONOR_TITLE_ID } from '@offside/contracts/hof-rules';
  import { retirementPotentialNote } from '@offside/app-core/potential-view';
  import { potentialFlowLines, potentialSeedLines } from '@offside/app-core/potential-flow';
  import { gamePotentialText as P } from '@offside/app-core/i18n/ko/gamePotential';
  import { tick, type Snippet } from 'svelte';
  import { legendScoreBreakdown, legendTitle } from '@offside/game/season';
  import { careerChapters, careerClubs, nationalEvents, honoursRoll, awardsRoll, type ChapterEvent, type HonourLine } from '@offside/game/retirement-report';
  import { POS_LABEL } from '@offside/game/pos-label';
  import { fmtValue, seasonLabelOf, totals } from '@offside/app-core/format';
  import { peakValue, retireValue } from '@offside/contracts/market-value';
  import type { LegendView } from './state.svelte.js';
  import CareerTab from './tabs/CareerTab.svelte';
  import { titleById } from '@offside/game/titles';
  import { legendTitleOf } from './titles/legendTitle.svelte.js';
  import CountUp from './CountUp.svelte';
  import ValueChart from './ValueChart.svelte';
  import { motionOK } from './motion.js';
  import ClubMark from './ClubMark.svelte';
  import { rnOf } from './retiredNumber.svelte.js';
  import { EVENT_ICON as ICON, yearsOf } from '@offside/app-core/legendReport';
  import { legendText as L } from '@offside/app-core/i18n/ko/legend';
  import { gameTrophyText as GT } from '@offside/app-core/i18n/ko/gameTrophy';
  import TrophyYears from './TrophyYears.svelte';
  import { tn } from '@offside/game/i18n/names';
  import { retiredAvatarSpec } from '@offside/game/avatar';
  import PixelAvatar from './PixelAvatar.svelte';
  import { NATION_BY_CODE, flagOf } from '@offside/contracts/nations';
  import { raiserLabel } from '@offside/app-core/hofRaiser';
  import { FACE_ABBR, GK_ABBR } from '@offside/game/attributes';
  import { appState, hofStart } from './state.svelte.js';
  import { go } from './nav.js';
  import RevealFx from './RevealFx.svelte';
  import { gradeTier } from '@offside/app-core/reveal';
  import { loadKey, saveKey } from '@offside/game/storage';
  import { playSfx } from './sfx.js';

  // end: 리포트 맨 아래(다음 행동 버튼 등). fresh: 은퇴 직후 화면의 커리어 id — 그 커리어를 처음 볼 때만 실제 잠재력 공개 연출(T-11-371).
  const { v, end, fresh }: { v: LegendView; end?: Snippet; fresh?: string | undefined } = $props();
  const POT_SEEN = 'ft_reveal_pot';
  // svelte-ignore state_referenced_locally
  const potFx = !!fresh && loadKey<string>(POT_SEEN) !== fresh;
  // svelte-ignore state_referenced_locally
  if (potFx) {
    saveKey(POT_SEEN, fresh);
    // T-11-738 이 커리어를 처음 볼 때 한 번 — 풀타임 휘슬.
    playSfx('fulltime');
  }
  const d = $derived(v.d);
  const back = $derived(v.pos === 'GK' || v.pos === 'DF');
  const t = $derived(d ? totals(d) : null);
  const main = $derived(titleById(legendTitleOf(v.own ? (v.own.id ?? '') : undefined, v.title)));

  // T-11-297 키운 구단주 칩 — 누르면 기록실 구단주 프로필(가장 최근 팀 id로 연다). 팀이 없으면 이름만.
  const raiser = $derived(raiserLabel(v.raiser));
  function openRaiser() {
    const teamId = v.raiser?.teamId;
    if (!teamId) return;
    appState.hof = { ...hofStart(), tab: 'teams', team: teamId, owner: true };
    go('hof');
  }
  // T-11-297 최고 시점 능력치 6개 — 카드와 같은 순서·약어(GK는 골키퍼 약어). 가장 높은 둘을 강조해 어디에 힘을 실었는지 보인다.
  const attrKeys = $derived(v.pos === 'GK' ? (['def', 'phy', 'pas', 'pac', 'sho', 'dri'] as const) : (['pac', 'sho', 'dri', 'pas', 'def', 'phy'] as const));
  const attrAbbr = $derived(v.pos === 'GK' ? GK_ABBR : FACE_ABBR);
  const topAttrs = $derived.by(() => {
    const a = v.attrs;
    if (!a) return new Set<string>();
    return new Set([...attrKeys].sort((x, y) => a[y] - a[x]).slice(0, 2));
  });

  const chapters = $derived(d ? careerChapters(d) : []);
  /** 거쳐 간 구단 엠블럼 줄 — 은퇴 가치와 통산 기록 사이에서 커리어를 한눈에. */
  const clubs = $derived(d ? careerClubs(d) : []);
  const country = $derived(v.nation ? NATION_BY_CODE.get(v.nation) : undefined);
  const national = $derived(d ? nationalEvents(d) : []);
  const caps = $derived(d ? d.nat.caps : v.totals.caps);
  const honours = $derived(d ? honoursRoll(d.trophies) : []);
  // T-11-888 세계 개인상(발롱도르 등)은 횟수와 상관없이 먼저, 나머지는 많이 받은 순으로 8개까지.
  const awardRoll = $derived(d ? awardsRoll(d.awards) : { list: [], more: 0 });
  const awards = $derived(awardRoll.list);
  const span = $derived(d?.career.length ? `${d.career[0]!.year} — ${d.career.at(-1)!.year}` : null);
  const breakdown = $derived(d ? legendScoreBreakdown(d) : null);
  // T-10-100 은퇴 가치: 가장 비쌌던 세 시즌 몸값 평균에 레전드 점수만큼 웃돈.
  const worth = $derived(d ? retireValue(d.career, v.score) : 0);
  const peakV = $derived(d ? peakValue(d.career) : null);
  const maxAbs = $derived(breakdown ? Math.max(1, ...breakdown.items.map((i) => Math.abs(i.value))) : 1);


  // ───────── 스크롤 크레딧 (T-10-029 → T-10-062) ─────────
  // 장면(data-credit)이 화면 아래쪽 15%를 넘어 들어오면 한 번 올라온다. 그 전에는 자리만 차지하고 숨어 있다
  // (opacity 대신 visibility — 전환 중간 프레임의 axe 명도 대비, T-10-003 참고). 감속 모션이면 처음부터 다 보인다.
  const playing = motionOK;
  /** 숫자를 세기 시작할 장면들(통산 기록·A매치)과, 스크롤 안내를 거둘 첫 장면(여정). */
  const seen = $state({ highlights: false, national: false, journey: false });
  // 장면 하나마다 관찰자를 두지 않고 하나로 본다. 들어온 장면은 credit-wait → credit-in으로 바꾸고 관찰을 멈춘다.
  const io = playing
    ? new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            const el = e.target as HTMLElement;
            el.classList.replace('credit-wait', 'credit-in');
            const key = el.dataset.credit;
            if (key === 'highlights' || key === 'national' || key === 'journey') seen[key] = true;
            io!.unobserve(el);
          }
        },
        { rootMargin: '0px 0px -15% 0px' },
      )
    : null;
  $effect(() => () => io?.disconnect());
  function reveal(el: HTMLElement) {
    if (!io) return;
    el.classList.add('credit-wait');
    io.observe(el);
    return { destroy: () => io.unobserve(el) };
  }
  let more = $state(false);
  // T-11-695 은퇴 뒤에도 연도별 우승 목록을 본다. 크레딧(이름 ×횟수)은 그대로 두고 아래에서 펼친다.
  let byYear = $state(false);
  let moreEl = $state<HTMLDetailsElement>();
  async function openMore() {
    more = true;
    await tick();
    moreEl?.scrollIntoView({ behavior: motionOK ? 'smooth' : 'auto', block: 'start' });
  }

  // ───────── T-10-076 영구결번 ─────────
  // 세리머니는 첫 화면 번들을 늘리지 않게 따로 불러온다(LateCredits → RetiredNumberCredit). 결번 배지만 여기서 그린다.
  /** 내 선수는 이번 접속에서 받은 심사 결과(이름 공개 직후 등)를 먼저 본다. */
  const rnv = $derived.by(() => {
    const id = v.own?.id ?? v.shareId;
    return id ? rnOf(id, v.rn) : v.rn;
  });
  const rnGranted = $derived(rnv?.kind === 'granted' ? rnv : null);

</script>

{#snippet event(e: ChapterEvent, j: number)}
  <li class="ev ev-{e.kind}" style="--i:{j}">
    <span class="ev-ic" aria-hidden="true">{ICON[e.kind]}</span>
    <span>{e.text}{#if e.years.length > 1} <b class="ev-n">×{e.years.length}</b>{/if}<span class="ev-y">{yearsOf(e.years)}</span></span>
  </li>
{/snippet}
{#snippet roll(list: HonourLine[], from: number)}
  {#each list as h, j (h.name)}
    <div class="roll-line" style="--i:{from + j}"><b>{tn(h.name)}{h.years.length > 1 ? ` ×${h.years.length}` : ''}</b><span>{yearsOf(h.years)}</span></div>
  {/each}
{/snippet}

<article class="film" class:playing aria-label={L.reportLabel({ name: v.name })}>
  <section class="film-open" class:credit-in={playing} data-credit="player">
    <!-- T-11-122 은퇴식 정장 차림의 도트 선수. 옛 로컬 기록도 같은 기본 얼굴을 다시 그린다. -->
    {#if v.avatarId}<PixelAvatar spec={retiredAvatarSpec(v.avatarId, v.age, v.avatarLook)} />{/if}
    {#if v.canEditLook && v.avatarId}
      {#await import('./RetiredLookButton.svelte') then { default: LookButton }}<LookButton {v} />{/await}
    {/if}
    <div class="eyebrow film-kicker">Full Time{v.number != null ? ` · No.${v.number}` : ''}</div>
    <h1>{#if country}<span class="film-flag" role="img" aria-label={tn(country.ko)} title={tn(country.ko)} data-legend-nation={country.code}>{flagOf(country.code)}</span> {/if}{v.name}</h1>
    <div class="film-sub">{tn(POS_LABEL[v.pos])}{span ? ` · ${span}` : ''} · {L.retiredAge({ age: v.age })}</div>
    {#if raiser}
      {#if v.raiser?.teamId}
        <button class="film-raiser" data-legend-raiser data-act="legend-raiser" onclick={openRaiser} aria-label={L.raiserOpen({ owner: raiser })}><span class="film-raiser-label">{L.raiserLabel}</span><b>{raiser}</b><i aria-hidden="true">›</i></button>
      {:else}
        <span class="film-raiser" data-legend-raiser><span class="film-raiser-label">{L.raiserLabel}</span><b>{raiser}</b></span>
      {/if}
    {/if}
    <div class="film-score">
      <b><CountUp value={v.score} animate={playing} ms={1800} /></b><span>{L.scoreTitle}</span>
      <!-- T-11-439 점수 구성은 맨 아래 접힌 곳에 있다: 펼치고 그리로 내려간다. -->
      {#if d}<button class="link-btn" data-act="legend-score-more" aria-label={L.scoreMoreLabel} onclick={openMore}>{L.scoreMore}</button>{/if}
    </div>
    {#if worth > 0}
      <div class="film-worth" class:credit-late={playing} data-legend-value>
        <span>{L.worth}</span><b>{fmtValue(worth)}</b>
        {#if peakV}<small>{L.peakValue({ value: fmtValue(peakV.value), season: seasonLabelOf(peakV.row), club: tn(peakV.row.club) })}</small>{/if}
      </div>
    {/if}
    <div class="film-pills" class:credit-late={playing}>
      <span class="pill pill-gold">{tn(legendTitle(v.score, v.dpos))}</span>
      {#if main && (main.cat !== 'legend' || main.id === WALL_OF_HONOR_TITLE_ID)}<span class="pill" data-legend-title>‘{tn(main.name)}’</span>{/if}
      <span class="pill">{L.peakOvr({ peak: v.peak })}</span>
      {#if rnGranted}<span class="pill pill-rn" data-legend-rn-pill title={L.rnPillTitle({ club: tn(rnGranted.club), number: rnGranted.number })}>{L.rnPill({ club: tn(rnGranted.club), number: rnGranted.number })}</span>{/if}
    </div>
    {#if clubs.length}
      <ol class="film-clubs" class:credit-late={playing} aria-label={L.clubsLabel} data-legend-clubs>
        {#each clubs as c, i (i)}
          <li title={tn(c.club)}><span class="fc"><ClubMark name={c.club} id={c.clubId} size={34} /><span>{tn(c.club)}</span></span></li>
        {/each}
      </ol>
    {/if}
    <!-- 통산 기록은 레전드 점수 바로 아래(첫 화면에서 한눈에). -->
    <section class="film-stats" data-credit="highlights" aria-label={L.statsLabel} use:reveal>
      <div><b><CountUp value={d ? d.career.length : 0} animate={playing} run={seen.highlights} /></b><span>{L.statSeasons}</span></div>
      <div><b><CountUp value={t ? t.p : v.totals.apps} animate={playing} run={seen.highlights} /></b><span>{L.statApps}</span></div>
      {#if back && t}
        <div><b><CountUp value={t.cs} animate={playing} run={seen.highlights} /></b><span>{L.statCleanSheets}</span></div>
        <div><b><CountUp value={t.g + t.a} animate={playing} run={seen.highlights} /></b><span>{L.statGaPoints}</span></div>
      {:else}
        <div><b><CountUp value={t ? t.g : v.totals.goals} animate={playing} run={seen.highlights} /></b><span>{L.statGoals}</span></div>
        <div><b><CountUp value={t ? t.a : v.totals.assists} animate={playing} run={seen.highlights} /></b><span>{L.statAssists}</span></div>
      {/if}
      <div><b><CountUp value={caps} animate={playing} run={seen.highlights} /></b><span>{L.statCaps}</span></div>
      <div><b><CountUp value={v.totals.trophies} animate={playing} run={seen.highlights} /></b><span>{L.statTrophies}</span></div>
      <div data-legend-ballon><b><CountUp value={v.totals.ballon} animate={playing} run={seen.highlights} /></b><span>{L.statBallon}</span></div>
    </section>
    {#if v.attrs}
      {@const attrs = v.attrs}
      <section class="film-attrs" data-legend-attrs aria-label={L.peakAttrsTitle} use:reveal>
        <div class="eyebrow film-kicker">{L.peakAttrsTitle}</div>
        <dl>
          {#each attrKeys as k (k)}
            <div class:top={topAttrs.has(k)}><dt>{attrAbbr[k]}</dt><dd>{attrs[k]}</dd></div>
          {/each}
        </dl>
        <p class="film-note">{L.peakAttrsNote}</p>
      </section>
    {/if}
    {#if !d}<p class="film-note">{L.noDetailNote}</p>{/if}
    {#if playing && !seen.journey}<div class="film-cue" aria-hidden="true">{L.scrollCue}<i>↓</i></div>{/if}
  </section>

  {#if chapters.length}
    <header class="film-head" data-credit="journey" use:reveal>
      <div class="eyebrow film-kicker">The Journey</div>
      <h2>{L.journeyTitle}</h2>
    </header>
    <ol class="film-rail">
      {#each chapters as c, i (i)}
        <li class="chapter" data-credit="journey-{i}" use:reveal>
          <div class="ch-years">{c.from}{c.to !== c.from ? ` — ${c.to}` : ''}</div>
          <h3 class="ch-club"><ClubMark name={c.club} id={c.clubId} size={24} /> {tn(c.club)}</h3>
          <div class="ch-meta">{L.chapterMeta({ leagues: c.leagues.map(tn).join(' → '), ageFrom: c.ageFrom, ageTo: c.ageTo, seasons: c.seasons })}</div>
          <div class="ch-stats">
            <span><b>{c.apps}</b>{L.statApps}</span>
            {#if back}<span><b>{c.cs}</b>{L.statCleanSheets}</span>{/if}
            <span><b>{c.goals}</b>{L.statGoals}</span><span><b>{c.assists}</b>{L.statAssists}</span>
          </div>
          {#if c.events.length}
            <ul class="ch-events">
              {#each c.events as e, j (j)}{@render event(e, j)}{/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}

  <!-- T-10-106 여정 다음에 몸값 흐름: 클럽을 옮겨 다닌 이야기를 숫자 하나의 곡선으로 되짚는다. -->
  {#if d && peakV}
    <section class="film-value" data-credit="value" use:reveal>
      <div class="eyebrow film-kicker">Market Value</div>
      <h2>{L.valueTitle}</h2>
      <ValueChart rows={d.career} />
    </section>
  {/if}

  {#if caps > 0 || national.length}
    <section class="film-national" data-credit="national" use:reveal>
      <div class="eyebrow film-kicker">For the Country</div>
      <h2>{L.nationalTitle}</h2>
      <div class="nat-caps"><b><CountUp value={caps} animate={playing} run={seen.national} /></b> {L.statCaps}</div>
      {#if d?.nat.goals !== undefined}
        <div class="nat-ga" data-nat-ga>{L.natGa({ goals: d.nat.goals, assists: d.nat.assists ?? 0 })}</div>
      {/if}
      {#if national.length}
        <ul class="ch-events">
          {#each national as e, j (j)}{@render event(e, j)}{/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if honours.length || awards.length}
    <section class="film-roll" data-credit="honours" use:reveal>
      {#if honours.length}
        <div class="eyebrow film-kicker">Honours</div>
        <h2>{L.honoursTitle}</h2>
        {@render roll(honours, 0)}
        {#if d}
          <button class="btn btn-sm roll-years-btn" data-act="honours-by-year" aria-expanded={byYear} onclick={() => (byYear = !byYear)}>{byYear ? GT.byYearClose : GT.byYear}</button>
          {#if byYear}<div class="roll-years" data-honours-by-year><TrophyYears items={d.trophies} still /></div>{/if}
        {/if}
      {/if}
      {#if awards.length}
        <div class="eyebrow film-kicker roll-gap">Individual Awards</div>
        {@render roll(awards, honours.length)}
        {#if awardRoll.more}<p class="roll-more" data-awards-more>{L.awardsMore({ n: awardRoll.more })}</p>{/if}
      {/if}
    </section>
  {/if}

  {#if v.pot}
    <section class="film-pot" data-credit="pot" data-legend-pot use:reveal>
      <div class="eyebrow film-kicker">Scout Report</div>
      <p>{L.potTitle}</p>
      <b>{#if potFx}<RevealFx grade={v.pot.real} text={v.pot.real} tier={gradeTier(v.pot.real)} />{:else}{v.pot.real}{/if}</b>
      <p>{L.potLine({ value: v.pot.value })}</p>
      <p>{retirementPotentialNote()}</p>
      <div class="film-pot-ach" data-legend-ach>
        <span>{L.peakOvrLabel}</span><strong>{v.peak}</strong>
      </div>
      {#if v.flow}
        <div class="film-pot-flow" data-legend-flow>
          <span>{P.flowTitle}</span>
          {#each potentialFlowLines(v.flow, v.pot) as line (line)}<p>{line}</p>{/each}
          {#each potentialSeedLines(v.flow) as line (line)}<small>{line}</small>{/each}
        </div>
      {/if}
    </section>
  {/if}
  {#if d || rnGranted || v.wallOfHonor}
    {#await import('./LateCredits.svelte') then { default: Credit }}
      <Credit {v} rn={rnv} {reveal} />
    {/await}
  {/if}
  <section class="film-finale" data-credit="finale" use:reveal>
    <ClubMark name={v.lastClub} id={v.lastClubId} size={56} />
    <div class="eyebrow film-kicker">The Final Whistle</div>
    <p>{L.finaleLine1({ age: v.age, club: tn(v.lastClub) })}<br />{L.finaleLine2}</p>
    <h2>{L.thanks({ name: v.name })}</h2>
    <div class="film-end">Full Time</div>
  </section>
</article>

{#if d}
  <!-- 펼칠 때만 그린다(시즌별 표가 길다). -->
  <details class="card film-more" data-credit="career" bind:open={more} bind:this={moreEl}>
    <summary>{L.moreSummary}</summary>
    {#if more && breakdown}
      <div class="stack">
        <h2>{L.breakdownTitle}</h2>
        <p class="muted fs-xs">{L.breakdownNote}</p>
        <div class="legend-break">
          {#each breakdown.items as it, i (it.key)}
            <div class="legend-break-row"><span>{it.label}</span><b>{Math.round(it.value)}</b></div>
            <div class="legend-bar" style="--i:{i}"><i style="width:{Math.round((Math.abs(it.value) / maxAbs) * 100)}%"></i></div>
          {/each}
        </div>
      </div>
    {/if}
    {#if more}<CareerTab s={d} chart={false} />{/if}
  </details>
{/if}
{#if end}
  <div class="credit-wrap">{@render end()}</div>
{/if}

<style>
  .roll-years-btn {align-self:center; margin-top:6px;}
  .roll-more {margin:4px 0 0; text-align:center; color:var(--film-muted); font-size:0.875rem;}
  .roll-years {text-align:left; padding:4px 14px; border-radius:var(--radius-md); background:rgba(255,255,255,0.04); border:1px solid var(--film-line); --muted:var(--film-muted); --line:var(--film-line); --accent:var(--film-gold);}
  /* T-11-371 공개 연출 결과 글자는 크레딧의 금색을 그대로 쓴다(어두운 배경). */
  .film-pot :global(.rv-text) {
    color: inherit;
  }
</style>
