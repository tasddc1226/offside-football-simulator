<script lang="ts">
  import { MIN_RETIRE_AGE, marketValue } from '@offside/game/season';
  import { appFormatText as W } from '@offside/app-core/i18n/ko/appFormat';
  // ui.ts playerTab()/nationalCard() 포트 (316~356줄)
  import { potentialNotice } from '@offside/app-core/potential-view';
  import { buyPeek, peekOf, peekView } from '@offside/app-core/potential-peek';
  import { loadPeek, savePeek } from '../potPeek.js';
  import { gamePlayerText as L } from '@offside/app-core/i18n/ko/gamePlayer';
  import { gameBoostText as B } from '@offside/app-core/i18n/ko/gameBoost';
  import { createText as C } from '@offside/app-core/i18n/ko/create';
  import { tn } from '@offside/game/i18n/names';
  import { TRAITS } from '@offside/game/data';
  import { ovr } from '@offside/game/attributes';
  import { leagueOf, fmtMoney } from '@offside/game/engine';
    import { milStatusText, sportsServiceNotice, sportsServiceLegacyNotice } from '@offside/game/military';
  import { nextWC, HOSTS } from '@offside/game/national';
  import type { GameState } from '@offside/game/types';
  import { flagOf, isKorean, nationOf } from '@offside/game/nation';
  import { BODY_DEFAULT } from '@offside/contracts/body';
  import { fmtValue } from '@offside/app-core/format';
  import AttrCard from '../AttrCard.svelte';
  import { boostHidden, boostView, doBoost, type BoostOutcome } from '@offside/app-core/boost-view';
  import { boostFreeOpen, boostTicketOpen } from '@offside/game/boost';
  import BoostFx from '../BoostFx.svelte';
  import RevealFx from '../RevealFx.svelte';
  import { gradeTier } from '@offside/app-core/reveal';
  import { retireAsk } from '../actions.js';
  import { save } from '../helpers.js';
  import { clubOffer, loadClubShop, loadSureShop, payWithClub, payWithSure, payWithTicket, sureOffer } from '@offside/app-core/club-reward';
  import { fundsText } from '@offside/app-core/funds';
  import type { RewardShopResponse, SureShopResponse } from '@offside/contracts';
  import { careView, doCare } from '@offside/app-core/care-view';
  import { doPrime, primeView } from '@offside/app-core/prime-view';
  import { legacyView } from '@offside/app-core/legacy-view';
  import { gameLegacyText as GL } from '@offside/app-core/i18n/ko/gameLegacy';
  import { chooseLegacy } from '@offside/app-core/playerActions';
  import type { LegacyKind } from '@offside/game/types';
  import { gamePrimeText as PL } from '@offside/app-core/i18n/ko/gamePrime';
  import { gameCareText as CL } from '@offside/app-core/i18n/ko/gameCare';
  import type { CareTier } from '@offside/game/care';
  import { fetchItems } from '@offside/app-core/api/cup';
  import { hasSessionHint } from '@offside/app-core/api/client';
  import { ownerHintState } from '@offside/app-core/api/friendPending';
  import { clubMemberNow } from '@offside/app-core/account';
  import { accountCache, ensureAccount } from '../account-state.svelte.js';
  import { iapText as IL } from '@offside/app-core/i18n/ko/iap';
  import WebPayPacks from '../cup/WebPayPacks.svelte';
  import TermHelp from '../TermHelp.svelte';
  import AuctionCard from '../auction/AuctionCard.svelte';
  import { firstSeasonEditOpen, nationEditable } from '@offside/game/player-edit';
  import { latestBalance } from '@offside/game/balance';
  import { playerEditText as PE } from '@offside/app-core/i18n/ko/playerEdit';

  const { s }: { s: GameState } = $props();
  const lg = $derived(leagueOf(s.leagueId));
  const value = $derived(marketValue(s));
  const traitName = $derived(TRAITS.find((t) => t.id === s.trait)?.name ?? '');
  const milTxt = $derived(milStatusText(s));
  const tours = $derived(s.nat.tours.filter((x) => x.inSquad));
  const nextWcYear = $derived(nextWC(s.year - 1));
  const nextWcHost = $derived(tn((HOSTS.wc as Record<number, string>)[nextWcYear] || '') || L.hostTbd);
  const nation = $derived(nationOf(s));
  // 체격 입력 이전 선수는 포지션 표준 체격으로 보여 준다(표시만 — 능력치 보정은 없다).
  const body = $derived(s.body ?? BODY_DEFAULT[s.pos]);
  // T-11-804 첫 시즌 결산 전에는 이름 · 주발 · 체격을 무료로 고친다(창은 지연 청크).
  const editOpen = $derived(firstSeasonEditOpen(s));
  // T-11-918 국적을 아직 바꿀 수 있으면 안내에 함께 적는다.
  const editHint = $derived(nationEditable(s) && latestBalance().values.nationEditOpen >= 1 ? PE.hintNation : PE.hint);
  let editing = $state(false);
  // T-11-133 자금을 내고 이번 시즌 스카우트 평가 보기(앱은 보상형 광고).
  let peek = $state(loadPeek());
  // T-11-848 클럽 멤버는 앱처럼 광고 없이(자금 없이) 본다. 평가를 볼 수 있는 구단주일 때만 계정을 묻는다(5분 메모).
  // 앱을 켜 둔 채 혜택이 끝나면 1분 안에 무료 버튼을 거둔다(요청 없이 시각만 다시 본다).
  let memberClock = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (memberClock = Date.now()), 60_000);
    return () => clearInterval(t);
  });
  const member = $derived(clubMemberNow(accountCache.value, new Date(memberClock).toISOString()));
  // 구단주인데 계정 응답을 아직 기다리면 자금으로 여는 버튼 · 상점 조회를 미룬다(멤버가 먼저 뜬 유료 버튼을 누르지 않게).
  const memberWait = $derived(hasSessionHint() && ownerHintState() === true && accountCache.value === undefined);
  const pot = $derived(peekView(s, peek, member ? 'free' : 'pay'));
  $effect(() => {
    if ((pot.kind === 'available' || pot.kind === 'short') && hasSessionHint() && ownerHintState() === true) ensureAccount();
  });
  // T-11-371 이번에 연 평가만 등급 공개 연출(저장한 뒤 보여 준다). 다시 들어오면 그대로 글자.
  let peekFx = $state(false);
  function onPeek() {
    if (memberWait) return;
    memberClock = Date.now();
    // 누르는 순간 다시 판정한다. 무료로 보이던 버튼이 혜택이 막 끝난 뒤 자금을 내지 않게 이번 누름은 넘긴다.
    if (member !== clubMemberNow(accountCache.value)) return;
    const p = member ? peekOf(s) : buyPeek(s);
    if (!p) return;
    save();
    savePeek(p);
    peek = p;
    peekFx = true;
  }
  // T-11-083 잠재력 강화. 자금을 쓰는 시도라 버튼을 한 번 더 눌러야 한다.
  let arming = $state(false);
  let fx = $state<BoostOutcome | null>(null);
  function onBoost() {
    if (!arming) {
      arming = true;
      return;
    }
    arming = false;
    const out = doBoost(s);
    if (!out) return;
    // 결과를 먼저 저장하고 연출을 연다 — 연출 중에 닫아도 결과는 그대로다.
    save();
    fx = out;
  }
  // T-11-153 웹은 광고가 없어 앱의 광고 자리(선수 자금이 모자란 시즌 · 추가 시도의 강화 · 이번 시즌 평가 보기)를 로그인한
  // 구단주의 구단 자금으로 받는다. 두 자리 중 하나라도 보일 때만 값을 묻는다(5분 메모).
  let club = $state<RewardShopResponse | null>(null);
  let clubBusy = $state(false);
  let clubMsg = $state('');
  let peekMsg = $state('');
  const freeOpen = $derived(boostFreeOpen(s));
  // T-11-184 강화권은 추가 시도 상한 없이 쓴다 — 이번 시즌의 한 번을 썼거나 자금이 모자라면.
  const ticketOpen = $derived(boostTicketOpen(s));
  const peekClosed = $derived(!member && !memberWait && (pot.kind === 'available' || pot.kind === 'short'));
  $effect(() => {
    if (freeOpen || peekClosed) void loadClubShop().then((r) => (club = r));
  });
  const clubPeek = $derived(peekClosed ? clubOffer(club, 'peek') : null);
  async function onClubPeek() {
    const o = clubPeek;
    if (clubBusy || !o) return;
    clubBusy = true;
    peekMsg = '';
    const r = await payWithClub(o, confirm, () => {
      const p = peekOf(s);
      savePeek(p);
      peek = p;
      peekFx = true;
    });
    clubBusy = false;
    if (!r) return;
    if (r.shop) club = r.shop;
    peekMsg = r.message;
  }
  const clubTry = $derived(freeOpen ? clubOffer(club, 'boost') : null);
  // T-11-157 구단 자금으로는 이번 시즌의 한 번을 쓴 뒤에도 더 시도한다(오늘 횟수는 서버가 센다 — 웹은 광고가 없다).
  // T-11-174 앱에서 산 잠재력 강화권. 로그인한 구단주가 강화 자리를 볼 때만 장수를 묻고, 못 받으면 버튼을 보이지 않는다.
  // T-11-471 같은 자리에 앱 스토어 묶음처럼 웹 결제 묶음을 보인다(웹 결제가 열린 구단주만, 결제 뒤 이 화면으로 돌아온다).
  let tickets = $state(0);
  let ticketBusy = $state(false);
  $effect(() => {
    if (!ticketOpen || !hasSessionHint()) return;
    void fetchItems().then((r) => (tickets = r.ok ? r.data.boost : 0));
  });
  const boost = $derived(boostView(s, null, { club: !!clubTry, ticket: ticketOpen && tickets > 0 }));
  async function onTicketBoost() {
    if (ticketBusy || tickets < 1 || !ticketOpen) return;
    ticketBusy = true;
    clubMsg = '';
    const r = await payWithTicket(() => {
      const out = doBoost(s, 'ticket');
      if (!out) return;
      save();
      fx = out;
    });
    ticketBusy = false;
    if (r.boost !== null) tickets = r.boost;
    clubMsg = r.message;
  }
  // T-11-513 구단 자금 확정 강화. 이 선수가 이번 시즌에 받을 수 있고 로그인한 구단주일 때만 값을 묻는다(5분 메모).
  let sure = $state<SureShopResponse | null>(null);
  let sureBusy = $state(false);
  $effect(() => {
    if (boost.sureOpen && hasSessionHint()) void loadSureShop().then((r) => (sure = r));
  });
  const sureTry = $derived(boost.sureOpen ? sureOffer(sure) : null);
  async function onSureBoost() {
    const o = sureTry;
    if (sureBusy || !o) return;
    sureBusy = true;
    clubMsg = '';
    let out: BoostOutcome | null = null;
    const r = await payWithSure(o, confirm, () => (out = doBoost(s, 'sure')));
    sureBusy = false;
    if (!r) return;
    if (r.shop) sure = r.shop;
    clubMsg = r.message;
    if (!out) return;
    save();
    fx = out;
  }
  // T-11-513 몸 관리. 고른 단계를 한 번 더 눌러 받는다(선수 자금을 쓴다).
  const care = $derived(careView(s));
  let careArm = $state<CareTier | null>(null);
  let careMsg = $state('');
  function onCare(t: CareTier) {
    if (careArm !== t) {
      careArm = t;
      return;
    }
    careArm = null;
    const msg = doCare(s, t);
    if (!msg) return;
    save();
    careMsg = msg;
  }
  // T-11-733 전성기 연장. 강화처럼 한 번 더 눌러 도전하고, 결과는 강화 연출(BoostFx)로 보여 준다. 웹은 광고 자리가 없다.
  const prime = $derived(primeView(s));
  let primeArm = $state(false);
  function onPrime() {
    if (!primeArm) {
      primeArm = true;
      return;
    }
    primeArm = false;
    const out = doPrime(s);
    if (!out) return;
    save();
    fx = out;
  }
  // T-11-733 은퇴 유산. 종류를 골라 두면 은퇴할 때 남은 자금으로 등급이 정해진다(같은 것을 다시 누르면 취소).
  const legacy = $derived(legacyView(s));
  function onLegacy(k: LegacyKind) {
    chooseLegacy(s, k);
    save();
  }
  async function onClubBoost() {
    const o = clubTry;
    if (clubBusy || !o) return;
    clubBusy = true;
    clubMsg = '';
    let out: BoostOutcome | null = null;
    const r = await payWithClub(o, confirm, () => (out = doBoost(s, 'club')));
    clubBusy = false;
    if (!r) return;
    if (r.shop) club = r.shop;
    clubMsg = r.message;
    if (!out) return;
    save();
    fx = out;
  }
</script>

<AttrCard {s} />

<section class="card">
  <div class="eyebrow">Profile</div>
  <h2 style="margin-bottom:10px">{L.profile}<TermHelp of="playerProfile" /></h2>
  <dl class="kv">
    <dt>{L.nation}</dt><dd data-nation><span aria-hidden="true">{flagOf(nation.code)}</span> {tn(nation.ko)}</dd>
    <dt>{L.body}</dt><dd data-body>{body.h}cm · {body.w}kg</dd>
    <dt>{L.foot}</dt><dd>{C.foot({ v: s.foot })}</dd>
    <dt>{L.trait}</dt><dd>{traitName}</dd>
    <dt>{L.potential}</dt><dd data-pot>{#if pot.kind === 'shown' && peekFx}<RevealFx grade={pot.grade} text={pot.text} tier={gradeTier(pot.grade)} />{:else}{pot.kind === 'shown' ? pot.text : potentialNotice()}{/if}</dd>
    <dt>{L.peakOvr}</dt><dd>{Math.max(s.peak, ovr(s))}</dd>
    <dt>{L.trust}</dt><dd>{s.trust >= 2 ? L.trustHigh : s.trust >= 0 ? L.trustMid : L.trustLow}</dd>
    <dt>{L.contract}</dt><dd>{s.contract ? L.contractLeft({ years: s.contract.years, salary: fmtMoney(s.contract.salary) }) : lg.amateur ? L.amateur : '-'}</dd>
    <dt>{L.money}</dt><dd>{W.won({ v: fmtMoney(s.money) })}</dd>
    {#if !lg.amateur}
      <dt>{L.value}</dt><dd data-value>{fmtValue(value)}</dd>
    {/if}
  </dl>
  {#if editOpen}
    <div class="pe-entry" data-player-edit-entry>
      <p class="muted fs-sm">{editHint}</p>
      <button class="btn btn-sm btn-tonal" data-act="player-edit-open" aria-label={PE.entryLabel({ name: s.name })} onclick={() => (editing = true)}>{PE.entry}</button>
    </div>
  {/if}
  {#if pot.kind === 'shown'}<p class="muted fs-sm" data-pot-note>{pot.note}</p>{/if}
  {#if pot.kind === 'available' || pot.kind === 'short'}
    <div class="pot-peek" data-pot-peek={pot.kind}>
      <p class="muted fs-sm">{pot.text}</p>
      {#if member}<p class="muted fs-sm" data-pot-member>{L.peekMember}</p>{/if}
      {#if pot.kind === 'available' && !memberWait}
        <button class="btn btn-sm btn-block btn-tonal" data-act="pot-peek" aria-label={pot.button} onclick={onPeek}>{pot.label}{#if pot.badge}<span class="btn-badge">{pot.badge}</span>{/if}</button>
      {/if}
      {#if clubPeek}
        <button class="btn btn-sm btn-block" data-act="pot-peek-club" disabled={clubBusy} onclick={onClubPeek}>
          {clubBusy ? B.clubBusy : B.clubPeek({ price: fundsText(clubPeek.price) })}
        </button>
      {/if}
      {#if peekMsg}<p class="muted fs-sm" aria-live="polite">{peekMsg}</p>{/if}
    </div>
  {/if}
</section>

{#if fx}<BoostFx out={fx} onDone={() => (fx = null)} />{/if}

{#if !boostHidden(s)}
  <section class="card" data-boost={boost.status}>
    <div class="eyebrow">Potential</div>
    <div class="boost-head">
      <h2>{B.title}</h2>
      <span class="boost-steps" aria-label={B.stepsLabel({ max: boost.max, lv: boost.lv })}>
        {#each { length: boost.max } as _, i (i)}<i class:on={i < boost.lv}></i>{/each}
        <b>+{boost.lv}</b>
      </span>
    </div>
    <p class="fs-sm" data-boost-line>{boost.line}</p>
    {#if boost.button}
      {#if arming}<p class="fs-sm boost-confirm" data-boost-confirm>{boost.confirm}</p>{/if}
      <div class="boost-acts">
        <button class="btn btn-tonal btn-block" data-act="boost" aria-label={arming ? undefined : boost.button} onclick={onBoost}>{#if arming}{B.confirmBtn}{:else}{boost.label}<span class="btn-badge">{boost.badge}</span>{/if}</button>
        {#if arming}<button class="btn" data-act="boost-cancel" onclick={() => (arming = false)}>{B.cancel}</button>{/if}
      </div>
    {/if}
    {#if clubTry && boost.free}
      <button class="btn btn-block" data-act="boost-club" disabled={clubBusy} onclick={onClubBoost}>
        {clubBusy ? B.clubBusy : B.clubBoost({ price: fundsText(clubTry.price), chance: boost.chance })}
      </button>
    {/if}
    {#if tickets > 0 && ticketOpen}
      <button class="btn btn-block" data-act="boost-ticket" disabled={ticketBusy} onclick={onTicketBoost}>
        {ticketBusy ? B.ticketBusy : B.ticketBoost({ n: tickets, chance: boost.chance })}
      </button>
    {/if}
    {#if sureTry}
      <button class="btn btn-block" data-act="boost-sure" disabled={sureBusy} onclick={onSureBoost}>
        {sureBusy ? B.clubBusy : B.sureButton({ price: fundsText(sureTry.price) })}
      </button>
      <p class="muted fs-xs">{B.sureNote}</p>
    {/if}
    {#if ticketOpen}<WebPayPacks item="boost" back="game" note={IL.boostNote({ chance: boost.chance })} />{/if}
    {#if clubMsg}<p class="muted fs-sm" aria-live="polite">{clubMsg}</p>{/if}
    <p class="muted fs-xs">{boost.note}</p>
    {#if boost.history.length}
      <ul class="boost-log muted fs-xs" data-boost-log>
        {#each boost.history as h, i (i)}<li>{h}</li>{/each}
      </ul>
    {/if}
  </section>
{/if}

{#if prime}
  <section class="card" data-prime={prime.status}>
    <div class="eyebrow">Prime</div>
    <div class="boost-head">
      <h2>{PL.title}</h2>
      <span class="boost-steps" aria-label={PL.stepsLabel({ max: prime.max, lv: prime.lv })}>
        {#each { length: prime.max } as _, i (i)}<i class:on={i < prime.lv}></i>{/each}
        <b>+{prime.lv}</b>
      </span>
    </div>
    <p class="fs-sm" data-prime-line>{prime.line}</p>
    {#if prime.button}
      {#if primeArm}<p class="fs-sm boost-confirm" data-prime-confirm>{prime.confirm}</p>{/if}
      <div class="boost-acts">
        <button class="btn btn-tonal btn-block" data-act="prime" onclick={onPrime}>{#if primeArm}{PL.confirmBtn}{:else}{prime.button}<span class="btn-badge">{prime.badge} · {prime.chance}%</span>{/if}</button>
        {#if primeArm}<button class="btn" data-act="prime-cancel" onclick={() => (primeArm = false)}>{PL.cancel}</button>{/if}
      </div>
    {/if}
    <p class="muted fs-xs">{prime.note}</p>
    {#if prime.history.length}
      <ul class="boost-log muted fs-xs" data-prime-log>
        {#each prime.history as h, i (i)}<li>{h}</li>{/each}
      </ul>
    {/if}
  </section>
{/if}

{#if care}
  <section class="card" data-care={care.status}>
    <div class="eyebrow">Conditioning</div>
    <h2 style="margin-bottom:6px">{CL.title}</h2>
    <p class="fs-sm" data-care-line>{care.line}</p>
    {#if care.options.length}
      <div class="care-opts">
        {#each care.options as o (o.t)}
          {#if careArm === o.t}<p class="fs-sm boost-confirm" data-care-confirm>{o.confirm}</p>{/if}
          <div class="boost-acts">
            <button class="btn btn-block" class:btn-tonal={careArm === o.t} data-act="care-{o.t}" disabled={!o.affordable} aria-label="{o.name} · {o.effect} · {o.cost}" onclick={() => onCare(o.t)}>
              {#if careArm === o.t}{CL.confirmBtn}{:else}<span class="care-name">{o.name}<small class="muted">{o.effect}</small></span><span class="btn-badge">{o.affordable ? o.cost : CL.short}</span>{/if}
            </button>
            {#if careArm === o.t}<button class="btn" data-act="care-cancel" onclick={() => (careArm = null)}>{CL.cancel}</button>{/if}
          </div>
        {/each}
      </div>
    {/if}
    {#if careMsg}<p class="muted fs-sm" aria-live="polite">{careMsg}</p>{/if}
    <p class="muted fs-xs">{care.note}</p>
  </section>
{/if}

{#if legacy}
  <section class="card" data-legacy-card={s.legacyPick ?? 'none'}>
    <div class="eyebrow">Legacy</div>
    <h2 style="margin-bottom:6px">{GL.title}</h2>
    <div class="legacy-kinds" role="group" aria-label={GL.title}>
      {#each legacy.kinds as o (o.k)}
        <button class="btn btn-sm" class:btn-tonal={o.on} aria-pressed={o.on} data-act="legacy-{o.k}" onclick={() => onLegacy(o.k)}>{o.name}</button>
      {/each}
    </div>
    <p class="fs-sm" data-legacy-line>{legacy.line}</p>
    <ul class="legacy-ladder fs-xs" aria-label={GL.ladderLabel}>
      {#each legacy.ladder as r (r.t)}<li class:on={r.on}><b>{r.name}</b><span>{r.min}</span></li>{/each}
    </ul>
    {#if legacy.items}<p class="fs-sm" data-legacy-items>{legacy.items}</p>{/if}
    <p class="muted fs-xs">{legacy.note}</p>
  </section>
{/if}

<!-- T-11-735 명품 경매 -->
<AuctionCard {s} />

<section class="card">
  <!-- 영어 나라 이름은 첫 화면 번들에 싣지 않는다 — 외국 국적만 처음 볼 때 불러온다(T-10-096). -->
  <div class="eyebrow">{#if isKorean(s)}Korea Republic{:else}{#await import('@offside/contracts/nations-en') then m}{m.NATION_EN[nation.code]}{/await}{/if}</div>
  <h2 style="margin-bottom:10px">{L.nationalTitle}</h2>
  <div class="totals">
    <div><b>{s.nat.caps}</b><span>{L.caps}</span></div>
    <div><b>{s.nat.goals}</b><span>{L.goals}</span></div>
    <div><b>{s.nat.assists}</b><span>{L.assists}</span></div>
    <div><b>{s.nat.captain ? 'C' : '-'}</b><span>{L.captain}</span></div>
  </div>
  <dl class="kv" style="margin-top:10px">
    <dt>{L.debut}</dt><dd>{s.nat.debutYear || L.notCalled}</dd>
    {#if s.nat.retired}<dt>{L.ntRetired}</dt><dd data-nt-retired>{s.nat.retired}</dd>{/if}
    {#if isKorean(s)}
      <dt>{L.military}</dt><dd style="overflow-wrap:anywhere" data-military-status>{milTxt}</dd>
    {/if}
    <dt>{L.nextWc}</dt><dd>{nextWcYear} · {nextWcHost}</dd>
  </dl>
  {#if isKorean(s)}
    <p class="muted fs-sm" style="margin-top:10px" data-military-guide>{sportsServiceNotice()}</p>
    {#if s.mil.exempt && s.mil.sportsService?.monthsLeft == null}
      <p class="muted fs-sm" data-military-legacy>{sportsServiceLegacyNotice()}</p>
    {/if}
  {/if}
  {#if tours.length}
    <div style="margin-top:8px">
      {#each tours.slice().reverse() as x (x.year + x.name)}
        <div class="trophy">
          <span class="y">{x.year}</span>
          <div><b>{tn(x.name).replace(/^\d{4} /, '')}</b> <span class="muted fs-xs">{L.tourLine({ stage: tn(x.stage), apps: x.apps, goals: x.goals })}</span></div>
        </div>
      {/each}
    </div>
  {/if}
</section>

{#if editing && editOpen}{#await import('../PlayerEditSheet.svelte') then { default: PlayerEditSheet }}<PlayerEditSheet {s} onclose={() => (editing = false)} />{/await}{/if}

{#if s.age >= MIN_RETIRE_AGE}
  <button class="btn btn-block" data-act="retire-ask" onclick={() => retireAsk()}>{L.retire}</button>
{/if}

<style>
  .care-opts {
    margin: 4px 0;
  }
  .care-opts .btn {
    justify-content: space-between;
  }
  .care-name {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    text-align: left;
  }
  .pe-entry {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: 12px;
  }
  .pe-entry p {
    margin: 0;
  }
  .pe-entry .btn {
    flex: none;
  }
  .pot-peek {
    display: grid;
    gap: 8px;
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }
  .boost-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }
  .boost-steps {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .boost-steps i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1.5px solid var(--line);
  }
  .boost-steps i.on {
    background: var(--accent);
    border-color: var(--accent);
  }
  .boost-steps b {
    margin-left: 4px;
    font-variant-numeric: tabular-nums;
  }
  .boost-confirm {
    color: var(--bad);
  }
  .boost-acts {
    display: flex;
    gap: 8px;
    margin: 8px 0;
  }
  .boost-acts [data-act='boost-cancel'],
  .boost-acts [data-act='care-cancel'],
  .boost-acts [data-act='prime-cancel'] {
    flex: none;
    white-space: nowrap;
  }
  .legacy-kinds {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    margin: 4px 0 8px;
  }
  .legacy-kinds .btn {
    white-space: normal;
    line-height: 1.25;
    min-width: 0;
  }
  .legacy-ladder {
    list-style: none;
    padding: 0;
    margin: 8px 0;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
    text-align: center;
  }
  .legacy-ladder li {
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 4px 2px;
    display: flex;
    flex-direction: column;
    color: var(--muted);
  }
  .legacy-ladder li.on {
    border-color: var(--accent);
    color: var(--ink);
  }
  .boost-log {
    margin: 6px 0 0;
    padding-left: 16px;
  }
</style>
