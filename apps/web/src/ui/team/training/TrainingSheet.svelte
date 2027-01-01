<script lang="ts">
  // T-11-1001 집중 훈련(카드 강화의 새 방식) 화면. 서버의 강화 조회에 focus가 있을 때만 EnhanceSheet가 이 청크를 받아 연다.
  // 확률 · 비용 · 다음 상태는 모두 서버 응답을 그대로 그리고, 판정도 서버만 한다. 장면(scene.ts)은 돌아온 결과만 받아 그린다.
  // 누르면 망치를 들고 요청을 보낸다. 응답이 오면 내려치고, 늦으면 든 채로 기다린다. 응답을 받지 못한 시도는 같은 멱등 키로 다시 보낸다.
  import type { EnhanceStateResponse, FocusTryResponse } from '@offside/contracts';
  import type { ApiResult } from '@offside/app-core/api/client';
  import type { TeamPlayer } from '@offside/app-core/api/team';
  import { fetchEnhanceMine, fetchEnhanceState } from '@offside/app-core/api/cardEnhance';
  import { focusStart, focusStop, focusTry } from '@offside/app-core/api/focusTraining';
  import { enhanceMineView, enhanceTitleText, rankIncomeHint, type EnhanceMineView } from '@offside/app-core/cardEnhance';
  import { focusCoachName, focusCoachNote, focusErrorText, focusKindName, focusNextOf, focusOddsWhy, focusPct, focusResultText, focusRuleLines, focusStartBody, focusTallyLines, focusTryBody } from '@offside/app-core/focusTraining';
  import { fmtValue } from '@offside/app-core/format';
  import { fundsText } from '@offside/app-core/funds';
  import { cardEnhanceText as CE } from '@offside/app-core/i18n/ko/cardEnhance';
  import { focusTrainingText as L } from '@offside/app-core/i18n/ko/focusTraining';
  import { ENHANCE_MAX, enhanceValue } from '@offside/contracts/card-enhance';
  import { FOCUS_COACHES, FOCUS_RULES, type FocusCoach, type FocusKind } from '@offside/contracts/focus-training';
  import { DEFAULT_NATION, flagOf } from '@offside/contracts/nations';
  import { detailPosOf } from '@offside/contracts/positions';
  import { cardAvatarSpec } from '@offside/game/avatar';
  import { avatarImagePlan } from '@offside/game/avatar-image';
  import { loadKey, saveKey } from '@offside/game/storage';
  import { onMount } from 'svelte';
  import { trackEnhanceTry, trackOfferHint } from '../../../analytics/index.js';
  import { composeAvatar } from '../../avatarComposite';
  import { buzz, dur } from '../../motion.js';
  import { goFairness } from '../../nav.js';
  import { setSfxEnabled, sfxEnabled } from '../../sfx.js';
  import { sheetOn } from '../../skin.svelte.js';
  import Skeleton from '../../Skeleton.svelte';
  import Tabs from '../../Tabs.svelte';
  import { DROP_MS, createScene, type Scene, type SceneKind } from './scene';

  let { player, name, initial, notice = null, matchesLeft = 0, onrank, onlevel, onlegacy, onclose }: {
    player: TeamPlayer;
    name: string;
    initial: EnhanceStateResponse;
    /** 처음 보여 줄 안내(옛 화면에서 넘어왔을 때). */
    notice?: string | null;
    matchesLeft?: number;
    onrank?: (() => void) | undefined;
    /** 카드의 새 단계. 창을 닫은 뒤에 온 결과도 알린다. */
    onlevel: (level: number) => void;
    /** 서버가 옛 방식으로 돌아갔을 때(새로 받은 상태를 넘긴다). */
    onlegacy: (state: EnhanceStateResponse) => void;
    onclose: () => void;
  } = $props();

  /** 박자(ms). wind 드는 시간 + 내려치는 시간 · free 맞은 뒤 다시 칠 수 있을 때까지 · gap 이어 칠 때 한 번의 간격. 번쩍임은 1초에 3번을 넘지 않는다. */
  const BEAT = {
    normal: { wind: 200, free: 330, gap: 1000 },
    zone: { wind: 170, free: 260, gap: 600 },
    fast: { wind: 130, free: 200, gap: 420 },
  };
  const VALUE_LAG = 130;
  const DOT = ' · ';
  /** 이보다 오래 응답이 없으면 기다린다고 알린다. */
  const WAIT_NOTE_MS = 1200;
  const RETRY_MS = 700;
  const COACH_KEY = 'ft_focus_coach';
  const ORDER: readonly FocusKind[] = ['down', 'keep', 'up', 'great'];
  const TABS = ['auto', 'record', 'rules'] as const;
  const TONE: Record<FocusKind, string> = { great: 'var(--k-great)', up: 'var(--k-up)', keep: 'var(--k-keep)', down: 'var(--k-down)' };
  type Tab = (typeof TABS)[number];

  // 열 때의 카드 · 상태로 시작한다(창이 열린 동안 부모가 다른 카드를 골라도 이 창은 이 카드만 다룬다).
  // svelte-ignore state_referenced_locally
  const card = player;
  const careerId = card.careerId;
  // svelte-ignore state_referenced_locally
  let info = $state.raw(initial);
  const still = dur(1) === 0;
  const saved = loadKey<string>(COACH_KEY);
  const savedCoach = FOCUS_COACHES.find((c) => c === saved);
  let coach = $state<FocusCoach>(savedCoach ?? 'steady');

  let dialog: HTMLDialogElement;
  let setup: HTMLDialogElement;
  let menu: HTMLDialogElement;
  let stage: HTMLElement;
  let arena: HTMLElement;
  let cam: HTMLElement;
  let hitArea: HTMLElement;
  let board: HTMLElement;
  let scene: Scene | null = null;
  let sceneKind = $state<SceneKind | null>(null);
  let sound = $state(sfxEnabled() && !sheetOn());

  // 서버가 focus 없이 답하면 바로 옛 화면으로 돌아가므로 이 화면에서는 늘 있다.
  const focus = $derived(info.focus!);
  const run = $derived(focus.run);
  const level = $derived(focus.card.level);
  const maxed = $derived(level >= ENHANCE_MAX);
  const next = $derived(focusNextOf(focus, coach));
  const coachNow = $derived(run?.coach ?? coach);
  const gained = $derived(run ? run.level - run.start : 0);
  const inZone = $derived(focus.card.zone > 0 && !maxed);
  // 훈련 전에도 이번 첫 시도가 확정 성공이면 까닭을 적는다.
  const why = $derived(
    !run && next?.sure ? [{ why: L.sureNow, change: L.sureWhy({ n: focus.card.miss }), good: true }] : focusOddsWhy(focus),
  );
  const short = $derived(!!next && info.balance < next.cost);
  const block = $derived(
    maxed ? L.endMax : !focus.open ? (run ? L.closed : CE.closed) : card.listing ? CE.listed : short ? CE.short : null,
  );
  const canHit = $derived(!!next && block === null);

  let busy = $state(false);
  let autoOn = $state(false);
  /** 자동이 마지막 한 번을 끝내는 동안까지 참. 멈추는 중에 한 번 더 눌러도 훈련을 닫지 않는다. */
  let autoLoop = $state(false);
  let stopping = $state(false);
  let held = false;
  let closed = false;
  let msg = $state<{ kind: FocusKind | ''; text: string; gain: string }>({ kind: '', text: '', gain: '' });
  let titles = $state<string | null>(null);
  let last = $state<{ why: 'down' | 'tries' | 'max' | 'stop'; from: number; to: number } | null>(null);
  const LAST = { down: () => L.endDown, tries: () => L.endTries({ max: FOCUS_RULES.maxTries }), max: () => L.endMax, stop: () => L.endStop };
  // 맞은 뒤 한 박자 늦게 바뀌는 강화 가치.
  // svelte-ignore state_referenced_locally
  let value = $state(enhanceValue(initial.focus!.card.level));
  // 집중 상태의 배경은 마지막 시도가 맞은 뒤에 꺼진다.
  // svelte-ignore state_referenced_locally
  let hot = $state(initial.focus!.card.zone > 0 && initial.focus!.card.level < ENHANCE_MAX);
  let hotTimer: ReturnType<typeof setTimeout> | undefined;

  const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, Math.max(0, ms)));
  const say = (kind: FocusKind | '', text: string, gain = '') => (msg = { kind, text, gain });
  const gainText = (from: number, to: number) => {
    const d = enhanceValue(to) - enhanceValue(from);
    return d ? `${d > 0 ? '+' : '−'}${fmtValue(Math.abs(d))}` : '';
  };
  const idleText = () => (run ? L.resumed : maxed ? '' : L.tapCard);
  // svelte-ignore state_referenced_locally
  if (notice) say('', notice);
  else say('', idleText());

  function setHot(on: boolean, after = 0) {
    clearTimeout(hotTimer);
    const apply = () => {
      hot = on;
      scene?.zone(on);
    };
    if (after) hotTimer = setTimeout(apply, after);
    else apply();
  }

  // ───────── 치기 ─────────
  type Attempt = { coach: FocusCoach; key: string; send: (key: string) => Promise<ApiResult<FocusTryResponse>> };
  /** 응답을 받지 못한 시도. 다시 치면 이 시도를 같은 키로 보낸다(서버가 이미 판정했으면 그 결과가 온다). */
  let pending: Attempt | null = null;
  function attempt(): Attempt | null {
    if (pending) return pending;
    if (!canHit) return null;
    const key = crypto.randomUUID();
    const cont = focusTryBody(focus);
    if (cont) return { coach: coachNow, key, send: (k) => focusTry(careerId, cont, k) };
    const start = focusStartBody(focus, coach);
    return start && { coach, key, send: (k) => focusStart(careerId, start, k) };
  }

  /** 상태를 다시 받는다. 방식이 옛것으로 돌아갔으면 옛 화면에 넘긴다. */
  async function reload(): Promise<boolean> {
    const r = await fetchEnhanceState(careerId);
    if (closed || !r.ok) return false;
    pending = null;
    if (!r.data.focus) {
      onlegacy(r.data);
      return true;
    }
    info = r.data;
    value = enhanceValue(r.data.focus.card.level);
    onlevel(r.data.focus.card.level);
    scene?.reset();
    scene?.card(r.data.focus.card.level);
    setHot(r.data.focus.card.zone > 0 && r.data.focus.card.level < ENHANCE_MAX);
    return true;
  }

  async function fail(e: Extract<ApiResult<unknown>, { ok: false }>['error'], a: Attempt | null) {
    held = autoOn = false;
    scene?.lower();
    if (a && e.retryable) {
      pending = a;
      say('', L.lost);
      return;
    }
    pending = null;
    const { text, reload: again } = focusErrorText(e);
    await tell(text, again, L.tryFail, e.reason);
  }
  /** 거절 안내. '새로 불러왔어요'는 정말 불러왔을 때만 적는다. */
  async function tell(text: string, again: boolean, failText: string, reason: string | undefined) {
    const loaded = again && (await reload());
    say('', !again || loaded || reason === 'ENHANCE_CLOSED' ? text : failText);
  }

  type Hit = { end: FocusTryResponse['end']; t0: number; gap: number };
  /** 한 번 치기. 끝까지 갔으면 결과, 실패했거나 창이 닫혔으면 null. */
  async function hit(fast = false): Promise<Hit | null> {
    const a = attempt();
    if (!a) return null;
    const wasZone = inZone;
    const before = { level, miss: focus.card.miss };
    const beat = fast ? BEAT.fast : wasZone ? BEAT.zone : BEAT.normal;
    const t0 = performance.now();
    scene?.raise(beat.wind - DROP_MS);
    const note = setTimeout(() => !closed && say('', L.waiting), WAIT_NOTE_MS);
    const ask = async () => {
      const r = await a.send(a.key);
      if (r.ok || !r.error.retryable || closed) return r;
      await sleep(RETRY_MS);
      return a.send(a.key);
    };
    const [r] = await Promise.all([ask(), sleep(beat.wind - DROP_MS)]);
    clearTimeout(note);
    if (!r.ok) {
      if (!closed) await fail(r.error, a);
      return null;
    }
    pending = null;
    const out = r.data;
    // 연출 중에 창을 닫아도 팀 화면의 단계는 맞는다.
    onlevel(out.focus.card.level);
    trackEnhanceTry({ level: out.from, gauge: before.miss, max: FOCUS_RULES.sure[out.from] ?? 1, success: out.to > out.from, sure: out.sure, mode: autoOn ? 'auto' : 'one' });
    if (closed) return null;
    await (scene?.drop() ?? sleep(DROP_MS));
    if (closed) return null;
    const startLv = run?.start ?? before.level;
    info = { ...info, balance: out.balance, focus: out.focus };
    say(out.kind, focusResultText(out), gainText(out.from, out.to));
    titles = enhanceTitleText(out.titles);
    last = out.end ? { why: out.end, from: startLv, to: out.to } : null;
    scene?.impact(out);
    const zoneNow = out.focus.card.zone > 0 && out.to < ENHANCE_MAX;
    setHot(zoneNow, !zoneNow && wasZone && !still ? 520 : 0);
    if (still) value = enhanceValue(out.to);
    else setTimeout(() => (value = enhanceValue(focus.card.level)), VALUE_LAG);
    if (out.kind !== 'keep') buzz(out.kind === 'great' ? 30 : 10);
    await sleep(beat.free);
    return closed ? null : { end: out.end, t0, gap: beat.gap };
  }

  const dialogOpen = () => setup.open || menu.open;
  async function go() {
    if (busy || autoOn || dialogOpen()) return;
    if (!pending && !canHit) return;
    busy = true;
    stopping = false;
    for (;;) {
      const out = await hit();
      if (!out) break;
      if (out.end) {
        held = false;
        await sleep(450);
        break;
      }
      if (!held || stopping) break;
      await sleep(out.gap - (performance.now() - out.t0));
      if (!held || stopping || closed || !canHit) break;
    }
    await rest();
  }
  /** 치기가 끝난 뒤: 그사이 멈추기를 눌렀으면 멈춘다. */
  async function rest() {
    if (!closed && stopping && run && !pending) await stopNow();
    stopping = false;
    busy = false;
    refreshMine();
  }

  // ───────── 멈추기 ─────────
  async function stopNow() {
    if (!run) return;
    const { id, start, level: at } = run;
    const r = await focusStop(careerId, { runId: id });
    if (closed) return;
    if (!r.ok) {
      const { text, reload: again } = focusErrorText(r.error);
      await tell(r.error.retryable ? L.stopFail : text, again, L.stopFail, r.error.reason);
      return;
    }
    info = { ...info, balance: r.data.balance, focus: r.data.focus };
    titles = enhanceTitleText(r.data.titles);
    const now = r.data.focus.card.level;
    last = { why: 'stop', from: start, to: now };
    say(at > start ? 'up' : 'keep', at > start ? L.fixedAt({ lv: now }) : L.stopped, gainText(start, now));
    onlevel(now);
    if (now !== at) scene?.card(now);
  }
  async function stop() {
    held = false;
    if (busy) {
      // 치는 중이면 이번 결과를 보인 뒤에 멈춘다. 자동은 이어 치기만 멈추고 훈련은 남긴다.
      // 첫 시도의 응답을 기다리는 동안에는 버튼이 '코치 바꾸기'이므로 아무 일도 하지 않는다.
      if (autoLoop) autoOn = false;
      else if (run) stopping = true;
      return;
    }
    if (!run) return openSetup();
    busy = true;
    // 응답을 받지 못한 시도가 있으면 먼저 지금 상태부터 확인한다.
    if (pending) await settle();
    else await stopNow();
    busy = false;
  }

  /** 응답을 받지 못한 시도가 있을 때 지금 상태부터 확인한다. 확인하지 못하면 그 시도(와 그 코치)를 그대로 둔다. */
  async function settle() {
    if (await reload()) say('', idleText());
    else if (pending) {
      coach = pending.coach;
      say('', L.lost);
    }
  }

  // ───────── 자동 ─────────
  let autoUntil = $state(2);
  let fast = $state(false);
  async function auto() {
    if (busy || !canHit) return;
    menu.close();
    busy = autoOn = autoLoop = true;
    const base = level;
    while (autoOn) {
      const out = await hit(fast);
      if (!out) break;
      if (out.end) {
        await sleep(300);
        break;
      }
      if (level - base >= autoUntil) {
        await sleep(200);
        if (!closed && autoOn) await stopNow();
        break;
      }
      if (!canHit) break;
      await sleep(out.gap - (performance.now() - out.t0));
      if (closed) break;
    }
    autoOn = autoLoop = busy = false;
    refreshMine();
  }

  // ───────── 코치 · 자동 · 기록 · 규칙 창 ─────────
  function openSetup() {
    if (!setup.open) setup.showModal();
  }
  function pickCoach() {
    setup.close();
    hitArea.focus({ preventScroll: true });
    scene?.wake();
  }
  /** 버튼으로 정했든 Esc로 닫았든 화면에 보이는 코치가 고른 코치다. */
  async function coachPicked() {
    if (closed) return;
    // 답을 못 받은 시도가 있으면 새 코치로 치기 전에 지금 상태부터 확인한다.
    if (pending && !busy) {
      busy = true;
      await settle();
      busy = false;
    }
    saveKey(COACH_KEY, coach);
  }
  let tab = $state<Tab>('auto');
  const tabName = (t: Tab) => (t === 'auto' ? L.tabAuto : t === 'record' ? L.tabRecord : L.tabRules);
  // 내 강화 기록은 기록 탭을 볼 때만 받는다. 치고 나면 메모가 비워져 다음에 열 때 새 숫자가 온다.
  let mine = $state.raw<{ view: EnhanceMineView | null; tally: string[] } | 'error' | null>(null);
  let mineOpen = false;
  function openTab(t: Tab) {
    tab = t;
    if (t !== 'record') return;
    mineOpen = true;
    if (mine === 'error') mine = null;
    fetchMine();
  }
  /** 기록을 펼친 채 쳤으면 끝난 뒤 한 번 새 숫자로 바꾼다. */
  const refreshMine = () => {
    if (mineOpen && tab === 'record' && !closed) fetchMine();
  };
  function fetchMine() {
    void fetchEnhanceMine().then((r) => {
      if (!closed) mine = r.ok ? { view: enhanceMineView(r.data), tally: focusTallyLines(r.data.focus) } : 'error';
    });
  }
  function openMenu() {
    held = false;
    openTab(tab);
    menu.showModal();
  }
  function toggleSound() {
    sound = !sound;
    setSfxEnabled(sound);
    scene?.sound(sound);
    if (sound) scene?.wake();
  }

  const rookieText = $derived.by(() => {
    const r = info.rules.rookie;
    const left = r ? Date.parse(r.until) - Date.now() : 0;
    return r && left > 0 ? CE.rookie({ off: Math.round((1 - r.scale) * 100), days: Math.max(1, Math.ceil(left / 86_400_000)) }) : null;
  });
  // T-11-934 자금이 모자랄 때 랭크 경기 수입 안내.
  const rankHint = $derived(onrank && short ? rankIncomeHint(matchesLeft) : null);
  $effect(() => {
    if (rankHint) trackOfferHint('view', 'rank_short');
  });
  function goRank() {
    if (busy) return;
    trackOfferHint('click', 'rank_short', 'go');
    dialog.close();
    onrank?.();
  }
  function openOdds() {
    dialog.close();
    goFairness();
  }

  const foot = $derived.by((): { text: string; bad?: boolean }[] => {
    if (!next) return [];
    const stay = gained > 0 ? L.stopFixes({ lv: level }) : L.stopSame({ lv: level });
    if (run) return [next.odds.down ? { text: L.downEnds({ lv: next.fallTo }), bad: true } : { text: L.noDown }, { text: stay }];
    const first = !next.odds.down
      ? { text: L.firstNoDown }
      : next.fallTo < level
        ? { text: L.firstDown({ lv: next.fallTo }), bad: true }
        : { text: L.firstDownSame({ lv: next.fallTo }) };
    return [...(last ? [{ text: last.from === last.to ? LAST[last.why]() : `${LAST[last.why]()} (+${last.from} → +${last.to})` }] : []), first];
  });
  const goText = $derived.by(() => {
    if (maxed || !next) return { main: L.endMax, sub: '', list: '' };
    const cost = fmtValue(next.cost);
    return {
      main: run ? L.again : L.start,
      sub: next.fee ? L.costWithFee({ cost, fee: fmtValue(next.fee) }) : cost,
      list: next.listCost ? fmtValue(next.listCost) : '',
    };
  });

  // ───────── 누르기 · 키보드 ─────────
  function press(e: PointerEvent) {
    if (e.button) return;
    held = true;
    void go();
  }
  function keydown(e: KeyboardEvent) {
    if (dialogOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
    const at = document.activeElement as HTMLElement | null;
    const other = at?.closest('button') && !at.closest('[data-training-hit]');
    if ((e.code === 'Space' && !other) || (e.key === 'Enter' && at === hitArea)) {
      e.preventDefault();
      if (e.repeat) return;
      scene?.wake();
      held = e.code === 'Space';
      void go();
    } else if (e.code === 'KeyS' && !e.repeat && (run || autoOn)) void stop();
  }
  function keyup(e: KeyboardEvent) {
    if (e.code !== 'Space') return;
    held = false;
    // 치기 버튼에 초점이 있을 때 스페이스를 떼면 클릭이 한 번 더 나는 것을 막는다.
    if (document.activeElement?.closest('[data-training-hit]')) e.preventDefault();
  }

  const DISPLAY_800 = 'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@800&display=swap';
  /** 카드에 새길 글꼴. 못 받으면 기본 글꼴로 새긴다. */
  async function loadFonts() {
    if (!document.querySelector(`link[href="${DISPLAY_800}"]`))
      await new Promise<void>((done) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = DISPLAY_800;
        link.onload = link.onerror = () => done();
        document.head.append(link);
      });
    await Promise.allSettled([
      document.fonts.load("800 40px 'Barlow Condensed'", '0'),
      document.fonts.load("700 40px 'Barlow Condensed'", 'S'),
      document.fonts.load("700 40px 'Pretendard Variable'", name),
    ]);
  }

  onMount(() => {
    dialog.showModal();
    // 첫 초점이 닫기 버튼에 가면 Space가 창을 닫는다. 치는 자리에 둔다.
    hitArea.focus({ preventScroll: true });
    if (!savedCoach && !run && !maxed) openSetup();
    const release = () => (held = false);
    // 치기는 누르는 순간 시작했으므로 뒤따라오는 클릭(과 공용 클릭음)은 버린다. 키보드 · 보조 기기의 클릭(detail 0)만 남긴다.
    const click = (e: MouseEvent) => {
      scene?.wake();
      if (e.detail && (e.target as Element | null)?.closest?.('[data-training-hit]')) e.stopImmediatePropagation();
    };
    const hidden = () => document.hidden && release();
    window.addEventListener('click', click, true);
    for (const t of ['pointerup', 'pointercancel', 'blur'] as const) window.addEventListener(t, release);
    document.addEventListener('visibilitychange', hidden);

    const base = {
      ovr: card.peak,
      pos: detailPosOf(card),
      name,
      flag: flagOf(card.nation ?? DEFAULT_NATION),
    };
    const art = composeAvatar(avatarImagePlan(cardAvatarSpec(card), true)).catch(() => null);
    const fonts = loadFonts();
    const ready = Promise.all([art, fonts]);
    void (async () => {
      // 글꼴 · 선수 그림을 잠깐 기다리되, 늦으면 먼저 열고 도착한 뒤 다시 새긴다.
      const early = await Promise.race([ready, sleep(1500).then(() => null)]);
      if (closed) return;
      scene = createScene({
        stage,
        arena,
        cam,
        hit: hitArea,
        board,
        still,
        sound,
        look: { ...base, art: early?.[0] ?? null },
        level: focus.card.level,
        onkind: (k) => (sceneKind = k),
      });
      if (hot) scene.zone(true);
      if (early) return;
      const [late] = await ready;
      if (!closed) scene.card(focus.card.level, { ...base, art: late });
    })();
    return () => {
      closed = true;
      held = autoOn = false;
      clearTimeout(hotTimer);
      window.removeEventListener('click', click, true);
      for (const t of ['pointerup', 'pointercancel', 'blur'] as const) window.removeEventListener(t, release);
      document.removeEventListener('visibilitychange', hidden);
      scene?.destroy();
      scene = null;
    };
  });
</script>

{#snippet strike(main: string, sub: string, list: string)}
  {main}{#if sub}<small>{#if list}<s data-training-list-cost>{list}</s> {/if}{sub}</small>{/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog class="tr night" bind:this={dialog} aria-label={L.sceneAria} {onclose} onkeydown={keydown} onkeyup={keyup} data-training data-scene={sceneKind} data-busy={busy ? '' : undefined} data-zone={hot ? '' : undefined} data-sure={next?.sure ? '' : undefined}>
  <div class="t-cam" bind:this={cam}>
    <div class="t-stage" bind:this={stage} aria-hidden="true"></div>
    <section class="t-board" bind:this={board} aria-label={L.boardAria}>
      <div class="t-r1"><h2>{name}</h2><b class="t-num t-lv" data-training-level>+{level}</b><button type="button" class="t-x" aria-label={CE.close} onclick={() => dialog.close()} data-act="training-close">×</button></div>
      <div class="t-r2"><span>{L.value}</span><b class="t-num" class:t-long={fmtValue(value).length > 9} data-training-value>{fmtValue(value)}</b></div>
      <div class="t-r3">
        <div class="t-res"><b role="status" data-k={msg.kind || undefined} data-training-result={msg.kind}>{msg.text}</b><small class="t-num">{msg.gain}</small></div>
        <div class="t-fo">
          <span>{L.focus} <b class="t-num" data-training-focus>{maxed ? '' : inZone ? L.zoneReady({ n: focus.card.zone }) : L.focusCount({ n: focus.card.focus, max: FOCUS_RULES.focusMax })}</b></span>
          <div class="t-cells" role="meter" aria-label={L.focus} aria-valuemin={0} aria-valuemax={FOCUS_RULES.focusMax} aria-valuenow={inZone ? FOCUS_RULES.focusMax : focus.card.focus}>{#each { length: FOCUS_RULES.focusMax }, i (i)}<i class:t-on={inZone || i < focus.card.focus}></i>{/each}</div>
          <small class="t-sure" data-training-sure={focus.card.sureLeft ?? ''}>{maxed || focus.card.sureLeft === null ? '' : next?.sure ? L.sureNow : L.sureLeft({ n: focus.card.sureLeft })}</small>
        </div>
      </div>
      {#if next}
        <dl class="t-odds">
          {#each ORDER as k (k)}
            <div style:--c={TONE[k]}><dt>{k === 'great' ? L.greatStep({ n: next.greatTo - level }) : focusKindName(k)}</dt><dd class:t-lit={(k === 'up' || k === 'great') && next.odds[k] > next.base[k]} data-training-odds={k}>{focusPct(next.odds[k])}</dd></div>
          {/each}
        </dl>
        <div class="t-line" aria-hidden="true">{#each ORDER as k (k)}<i style:background={TONE[k]} style:width="{next.odds[k] / 100}%"></i>{/each}</div>
      {/if}
      <div class="t-foot" data-training-foot>
        {#if block}<p><b class="t-dn" data-training-block>{block}</b></p>{:else}<p>{#each foot as f, i (i)}{#if i}{DOT}{/if}<span class:t-dn={f.bad}>{f.text}</span>{/each}</p>{/if}
        {#if !maxed}<p>{focusCoachName(coachNow)}{#if run}{DOT}{L.triesOf({ n: run.tries, max: FOCUS_RULES.maxTries })}{:else if rookieText && next?.listCost}{DOT}<span data-training-rookie>{rookieText}</span>{/if}</p>{/if}
      </div>
      <div class="t-why" role="status">
        {#if titles}<p class="t-title" data-training-title>{titles}</p>
        {:else if rankHint}<p data-enhance-rank="rank_short">{rankHint} <button type="button" class="t-link" onclick={goRank} data-act="enhance-rank">{CE.rankIncomeGo} ›</button></p>
        {:else}{#each why as w (w.why)}<p data-training-why><b>{w.why}</b> <span data-k={w.good ? 'up' : 'down'}>{w.change}</span></p>{/each}{/if}
      </div>
    </section>
    <div class="t-arena" bind:this={arena}>
      <!-- 카드를 눌러 치기. 키보드(Enter · Space)는 창의 keydown이 받는다. -->
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <div class="t-hit" bind:this={hitArea} role="button" tabindex="0" aria-label={L.cardAria({ name, ovr: card.peak, lv: level })} aria-disabled={!canHit} onpointerdown={press} onclick={() => void go()} oncontextmenu={(e) => e.preventDefault()} data-training-hit data-act="training-card"></div>
    </div>
  </div>
  <footer class="t-hud">
    <div class="t-funds"><small>{CE.balance}</small><b class="t-num" data-training-funds>{fundsText(info.balance)}</b></div>
    <div class="t-btns">
      <button type="button" class="btn t-tb" onclick={() => void stop()} data-act="training-stop">
        {#if autoLoop}{autoOn ? L.autoStop : L.autoStopping}{:else if run}{@render strike(L.stop, `+${level} ${gained > 0 ? L.fixed : L.same}`, '')}{:else}{@render strike(L.coachChange, focusCoachName(coach), '')}{/if}
      </button>
      <button type="button" class="btn btn-primary t-tb" aria-disabled={!canHit} onpointerdown={press} onclick={() => void go()} oncontextmenu={(e) => e.preventDefault()} data-training-hit data-act="training-go">{@render strike(goText.main, goText.sub, goText.list)}</button>
    </div>
    <div class="t-tips">
      <button type="button" onclick={openMenu} data-act="training-menu">{L.menu}</button>
      <button type="button" aria-pressed={sound} onclick={toggleSound} data-act="training-sound">{sound ? L.soundOn : L.soundOff}</button>
      <span class="t-keys">{L.keys}</span>
    </div>
  </footer>

  <dialog class="t-pane" bind:this={setup} onclose={() => void coachPicked()} aria-labelledby="training-setup" data-training-setup>
    <h2 id="training-setup">{L.title}</h2>
    <p class="t-mut">{L.lead}</p>
    {#if rookieText}<p class="t-mut">{rookieText}</p>{/if}
    <fieldset>
      <legend>{L.coachLabel}</legend>
      {#each FOCUS_COACHES as c (c)}
        {@const o = focus.coaches.find((x) => x.coach === c)?.next.odds}
        <label class="t-coach">
          <input type="radio" name="training-coach" value={c} bind:group={coach} data-training-coach={c} />
          <span>
            <b>{focusCoachName(c)}</b>
            {#if o}<em>{#if o.great}{focusKindName('great')} {focusPct(o.great)}{DOT}{/if}{focusKindName('up')} {focusPct(o.up)} · {focusKindName('down')} {focusPct(o.down)}</em>{/if}
            {focusCoachNote(c)}
          </span>
        </label>
      {/each}
    </fieldset>
    <button type="button" class="btn btn-primary t-tb" onclick={pickCoach} data-act="training-coach-ok">{L.coachPick}</button>
  </dialog>

  <dialog class="t-pane t-side" bind:this={menu} aria-label={L.menu} onclose={() => (mineOpen = false)} data-training-menu>
    <Tabs tabs={TABS.map((key) => ({ key, label: tabName(key) }))} value={tab} label={L.menu} onpick={openTab} data="training-tab" activate="auto" />
    <div role="tabpanel" aria-label={tabName(tab)} class="t-panel">
      {#if tab === 'auto'}
        <p>{L.autoNote}</p>
        <label class="t-pick">{L.autoStopAt}
          <select bind:value={autoUntil} data-training-until>
            {#each [1, 2, 3] as n (n)}<option value={n}>{L.autoUntil({ n })}</option>{/each}
            <option value={99}>{L.autoUntilEnd}</option>
          </select>
        </label>
        <label class="t-chk"><span>{L.autoFast}</span><input type="checkbox" bind:checked={fast} data-training-fast /></label>
        {#if block}<p class="t-dn">{block}</p>{/if}
        <button type="button" class="btn btn-primary t-tb" disabled={busy || !canHit} onclick={() => void auto()} data-act="training-auto">{run ? L.autoResume : L.autoStart}</button>
      {:else if tab === 'record'}
        {#if mine === null}
          <Skeleton height={96} />
        {:else if mine === 'error'}
          <p class="t-mut">{CE.statsFail}</p>
        {:else if !mine.view}
          <p class="t-mut" data-training-mine-empty>{CE.mineEmpty}</p>
        {:else}
          <p data-training-mine>{mine.view.summary}</p>
          {#each mine.tally as t (t)}<p>{t}</p>{/each}
          <table>
            <thead><tr><th>{CE.mineStep}</th><th>{CE.mineTries}</th><th>{CE.mineSuccess}</th><th>{CE.mineExpected}</th></tr></thead>
            <tbody>{#each mine.view.lines as l (l.from)}<tr><td>+{l.from}</td><td>{l.tries}</td><td>{l.success}</td><td>{l.expected}</td></tr>{/each}</tbody>
          </table>
          <p class="t-mut">{mine.view.spent}<br />{CE.mineNote}{mine.view.since ? ` ${mine.view.since}` : ''}</p>
        {/if}
        <button type="button" class="t-link" onclick={openOdds} data-act="enhance-odds">{CE.statsMore} ›</button>
      {:else}
        <p>{CE.effectNote}</p>
        {#each focusRuleLines() as line (line)}<p>{line}</p>{/each}
        <p>{L.gaugeMoved}</p>
        {#each FOCUS_COACHES as c (c)}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <div class="t-wide" tabindex="0" role="group" aria-label={focusCoachName(c)}>
            <table>
              <thead><tr><th>{focusCoachName(c)} (%)</th>{#each { length: ENHANCE_MAX }, i (i)}<th>+{i}</th>{/each}</tr></thead>
              <tbody>
                <tr><td>{L.great}</td>{#each FOCUS_RULES.coach[c].great as v, i (i)}<td>{v}</td>{/each}</tr>
                <tr><td>{L.up}</td>{#each FOCUS_RULES.coach[c].up as v, i (i)}<td>{v}</td>{/each}</tr>
                <tr><td>{L.downFirst}</td>{#each FOCUS_RULES.coach[c].down as v, i (i)}<td>{v}</td>{/each}</tr>
              </tbody>
            </table>
          </div>
        {/each}
      {/if}
    </div>
    <button type="button" class="btn" onclick={() => menu.close()} data-act="training-menu-close">{CE.close}</button>
  </dialog>
</dialog>

<style>
  /* 밤의 훈련장: 화면 전체를 쓰고 밝은 테마에서도 어둡게 둔다(.night = 다크 토큰). 작업대 장면만 연출이고 정보판 · 버튼 · 시트는 디자인 시스템을 따른다. */
  .tr{--k-great:var(--accent);--k-up:var(--good);--k-keep:var(--on-pitch-2);--k-down:var(--bad);--mut:var(--muted);--hud:124px;
    position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:clip;overscroll-behavior:contain;background:var(--bg);color:var(--ink);font-size:var(--fs-body2);line-height:1.45;word-break:keep-all;overflow-wrap:anywhere;user-select:none;-webkit-user-select:none;touch-action:manipulation;}
  .tr:not([open]){display:none;}
  .tr::backdrop{background:var(--bg);}
  .tr :global(*){box-sizing:border-box;}
  .tr p,.tr h2,.tr dl,.tr dd{margin:0;}
  .tr :focus-visible{outline:2px solid var(--tint);outline-offset:2px;}
  .t-num{font-family:var(--display);font-variant-numeric:tabular-nums;}
  .t-mut{color:var(--mut);font-size:var(--fs-label);}
  .t-dn{color:var(--k-down);}
  [data-k='great']{color:var(--k-great);}
  [data-k='up']{color:var(--k-up);}
  [data-k='keep']{color:var(--k-keep);}
  [data-k='down']{color:var(--k-down);}
  .t-cam{position:absolute;inset:0;display:grid;grid-template-rows:auto minmax(0,1fr) calc(var(--hud) + env(safe-area-inset-bottom));}

  /* 정보판: 다른 화면의 머리와 같은 잔디 면 */
  .t-board{--mut:var(--on-pitch-2);position:relative;z-index:2;margin:calc(10px + env(safe-area-inset-top)) 12px 0;padding:14px 18px 12px;border-radius:var(--radius-lg);background:var(--pitch);color:var(--on-pitch);}
  .t-r1,.t-r2,.t-r3{display:flex;justify-content:space-between;align-items:baseline;gap:10px;}
  .t-r1{align-items:center;}
  .t-r1 h2{flex:1;min-width:0;font:700 var(--fs-title3)/1.2 var(--body);color:inherit;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .t-lv{font-size:var(--fs-title1);font-weight:700;line-height:1;}
  .t-x{position:relative;flex:none;width:32px;height:32px;margin-right:-4px;padding:0;border:0;border-radius:var(--radius-pill);background:var(--chalk);color:inherit;font:400 var(--fs-title3)/1 var(--body);cursor:pointer;}
  .t-x::after{content:'';position:absolute;inset:-6px;}
  .t-r2 span,.t-fo>span{font-size:var(--fs-caption);color:var(--mut);}
  .t-r2 b{font-size:var(--fs-display);font-weight:700;line-height:1.1;white-space:nowrap;}
  .t-r2 span{white-space:nowrap;}
  .t-r2 b.t-long{font-size:var(--fs-title1);}
  .t-r3{align-items:flex-start;min-height:42px;margin-top:2px;}
  .t-res{min-width:0;}
  .t-res b{display:block;font-size:var(--fs-body1);line-height:1.3;min-height:21px;}
  .t-res small{display:block;font-size:var(--fs-body2);color:var(--mut);font-weight:600;line-height:1.2;min-height:18px;}
  .t-fo{flex:none;max-width:58%;text-align:right;}
  .t-fo>span b{font-size:var(--fs-body1);font-weight:600;color:var(--on-pitch);}
  .t-cells{display:flex;gap:4px;margin-top:4px;justify-content:flex-end;}
  .t-cells i{width:15px;height:8px;border-radius:var(--radius-pill);background:var(--chalk);}
  .t-cells i.t-on{background:var(--accent);}
  [data-zone] .t-cells i.t-on{background:color-mix(in srgb,var(--bad) 60%,var(--accent));}
  .t-sure{display:block;margin-top:4px;font-size:var(--fs-caption);line-height:1.2;color:var(--mut);}
  [data-sure] .t-sure{color:var(--accent);font-weight:700;}
  .t-odds{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0 !important;text-align:center;}
  .t-odds div{display:flex;flex-direction:column;justify-content:space-between;gap:2px;min-width:0;padding:7px 2px 6px;border-radius:var(--radius-sm);background:color-mix(in srgb,var(--bg) 45%,transparent);}
  .t-odds dt{font-size:var(--fs-caption);font-weight:600;color:var(--c);line-height:1.2;}
  .t-odds dd{font:700 var(--fs-title3)/1.1 var(--display);font-variant-numeric:tabular-nums;color:var(--on-pitch);}
  .t-odds dd.t-lit,[data-sure] .t-odds dd[data-training-odds='up']{color:var(--accent);}
  .t-line{display:flex;gap:2px;height:6px;overflow:hidden;border-radius:var(--radius-pill);}
  .t-line i{height:100%;transition:width .18s;}
  .t-foot{margin-top:8px;font-size:var(--fs-label);line-height:1.4;min-height:37px;color:var(--mut);}
  .t-why{min-height:27px;margin-top:6px;padding-top:6px;border-top:1px solid var(--chalk);font-size:var(--fs-label);line-height:1.4;color:var(--mut);}
  .t-why b{color:var(--on-pitch);}
  .t-why span{font-weight:700;}
  .t-title{color:var(--accent);font-weight:700;}
  .t-link{position:relative;min-height:32px;padding:0;border:0;background:none;color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:4px;cursor:pointer;text-align:left;}
  .t-link::after{content:'';position:absolute;inset:-6px 0;}

  /* 작업대: 미리 그린 바탕과 받침, 셰이더로 그리는 카드, 미리 그린 망치(scene.ts가 채운다) */
  .t-stage{position:absolute;left:0;top:0;width:0;height:0;z-index:1;pointer-events:none;will-change:transform;}
  .t-stage>:global(img),.t-stage>:global(canvas){position:absolute;max-width:none;}
  .t-stage :global(.tr-hot){opacity:0;transition:opacity .45s;}
  .t-stage:global([data-hot]) :global(.tr-hot){opacity:1;}
  .t-stage :global(.tr-tool){position:absolute;transition:filter .45s;}
  .t-stage :global(.tr-tool img){position:absolute;left:0;top:0;transform-origin:0 0;opacity:0;max-width:none;will-change:transform;}
  .t-stage:global([data-hot]) :global(.tr-tool){filter:brightness(.42) sepia(.5) saturate(1.5);}
  .t-arena{position:relative;z-index:3;min-height:0;}
  .t-hit{position:absolute;cursor:pointer;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;touch-action:manipulation;}
  .t-hit[aria-disabled='true']{cursor:default;}

  /* 아래 조작 */
  .t-hud{position:absolute;z-index:6;left:0;right:0;bottom:0;padding:0 12px calc(10px + env(safe-area-inset-bottom));display:grid;grid-template:'b b' auto 'f t' auto/auto 1fr;gap:6px 10px;align-items:center;}
  .t-hud::before{content:'';position:absolute;inset:-26px 0 0;background:linear-gradient(transparent,color-mix(in srgb,var(--bg) 90%,transparent) 38%);z-index:-1;pointer-events:none;}
  .t-funds{grid-area:f;line-height:1.15;padding-left:6px;}
  .t-funds small{display:block;font-size:var(--fs-caption2);color:var(--mut);}
  .t-funds b{font-size:var(--fs-title3);font-weight:700;white-space:nowrap;}
  .t-btns{grid-area:b;display:grid;grid-template-columns:1fr 1.6fr;gap:8px;}
  .t-tb{flex-direction:column;gap:1px;min-height:var(--size-cta);padding:6px 14px;font-size:var(--fs-body1);line-height:1.2;touch-action:manipulation;-webkit-touch-callout:none;}
  .t-tb:not(:global(.btn-primary)),.t-tb:not(:global(.btn-primary)):hover{background:var(--surface-2);}
  .t-tb small{display:block;font-weight:500;font-size:var(--fs-caption);}
  .t-tb[aria-disabled='true'],.t-tb:disabled{background:var(--surface-2);border-color:transparent;color:var(--muted);opacity:1;cursor:default;}
  .t-tips{grid-area:t;display:flex;justify-content:flex-end;gap:6px;align-items:center;}
  .t-tips button{position:relative;min-height:36px;padding:0 12px;border:0;border-radius:var(--radius-pill);background:var(--surface-2);color:var(--ink);font-size:var(--fs-label);font-weight:600;cursor:pointer;}
  .t-tips button::after{content:'';position:absolute;inset:-4px 0;}
  .t-keys{display:none;font-size:var(--fs-caption);color:var(--mut);}

  /* 코치 고르기 · 자동 · 기록 · 규칙: 다른 화면의 시트와 같은 틀 */
  .t-pane{margin:auto auto 0;width:min(100%,480px);max-width:none;max-height:90svh;overflow:auto;overscroll-behavior:contain;border:0;border-radius:var(--radius-xl) var(--radius-xl) 0 0;padding:10px 18px calc(18px + env(safe-area-inset-bottom));background:var(--surface);color:var(--ink);}
  .t-pane::before{content:'';display:block;width:36px;height:5px;margin:0 auto 14px;border-radius:var(--radius-pill);background:var(--line);}
  .t-pane::backdrop{background:var(--scrim);}
  .t-pane h2{font-size:var(--fs-title3);margin-bottom:4px;color:inherit;}
  .t-pane>:global(.btn){width:100%;}
  fieldset{display:grid;gap:8px;border:0;padding:0;margin:16px 0;min-width:0;}
  legend{font-weight:700;padding:0;margin-bottom:8px;}
  .t-coach{position:relative;display:block;padding:0;border:0;background:none;cursor:pointer;}
  .t-coach input{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:pointer;}
  .t-coach span{display:block;padding:11px 14px;border-radius:var(--radius-md);border:1.5px solid transparent;font-size:var(--fs-label);color:var(--muted);background:var(--fill);}
  .t-coach b{font-size:var(--fs-body1);color:var(--ink);}
  .t-coach em{display:block;font:600 var(--fs-body2)/1.5 var(--display);color:var(--ink);}
  .t-coach input:checked+span{border-color:var(--tint);background:var(--tint-fill);}
  .t-coach input:focus-visible+span{outline:2px solid var(--tint);outline-offset:2px;}
  .t-panel{display:grid;gap:12px;font-size:var(--fs-body2);margin:16px 0;}
  .t-pick{display:block;font-size:var(--fs-label);color:var(--muted);}
  .t-pick select{display:block;width:100%;min-height:var(--size-btn);margin-top:6px;padding:0 12px;border-radius:var(--radius-md);border:0;background:var(--surface-2);color:var(--ink);font:inherit;font-size:var(--fs-body1);}
  .t-chk{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:var(--size-row);color:var(--ink);cursor:pointer;}
  .t-chk input{appearance:none;flex:none;width:48px;height:28px;margin:0;border-radius:var(--radius-pill);background:var(--line);cursor:pointer;transition:background .2s;}
  .t-chk input::before{content:'';display:block;width:22px;height:22px;margin:3px;border-radius:50%;background:var(--ink);transition:transform .2s;}
  .t-chk input:checked{background:var(--good);}
  .t-chk input:checked::before{transform:translateX(20px);}
  .t-wide{min-width:0;overflow-x:auto;}
  table{width:100%;border-collapse:collapse;font-size:var(--fs-label);font-variant-numeric:tabular-nums;}
  th,td{padding:6px 4px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap;}
  th:first-child,td:first-child{text-align:left;}
  th{color:var(--muted);font-weight:400;}

  @media (max-height:760px) and (max-width:859px){
    .tr{--hud:112px;}
    .t-board{margin-top:calc(8px + env(safe-area-inset-top));padding:9px 16px 8px;}
    .t-r1 h2{font-size:var(--fs-body);}
    .t-lv{font-size:var(--fs-title2);}
    .t-r2{margin-top:-2px;}
    .t-r2 b,.t-r2 b.t-long{font-size:var(--fs-title2);}
    .t-r3{min-height:36px;}
    .t-odds{margin:4px 0 6px !important;}
    .t-odds div{padding:4px 2px 3px;gap:0;}
    .t-foot{margin-top:5px;line-height:1.35;min-height:35px;}
    .t-why{margin-top:4px;padding-top:4px;min-height:23px;}
    .t-tb{min-height:var(--size-btn);padding:4px 12px;}
  }
  @media (max-width:350px){
    .t-cells i{width:11px;}
    .t-tips button{padding:0 9px;font-size:var(--fs-caption);}
    .t-funds b{font-size:var(--fs-body);}
  }
  /* 가로로 든 휴대폰: 높이가 모자라 정보판을 왼쪽에 두고 넘치면 그 안에서 스크롤한다. */
  @media (max-width:859px) and (max-height:500px){
    .t-cam{grid-template:minmax(0,1fr) calc(var(--hud) + env(safe-area-inset-bottom))/minmax(300px,46%) minmax(0,1fr);}
    .t-board{align-self:start;max-height:calc(100% - 8px);overflow:auto;margin-right:0;}
    .tr{--hud:64px;}
    .t-hud{grid-template:'f b t' auto/auto 1fr auto;}
    .t-tb{min-height:var(--size-touch);}
  }
  /* 넓은 화면: 정보판은 왼쪽, 작업대는 오른쪽. 카드와 든 망치가 정보판 쪽으로 넘어오지 않는다. */
  @media (min-width:860px){
    .tr{--hud:84px;}
    .t-cam{grid-template:minmax(0,1fr) calc(var(--hud) + env(safe-area-inset-bottom))/minmax(400px,38%) minmax(0,1fr);max-width:1500px;margin:0 auto;}
    .t-board{align-self:center;margin:0 0 0 26px;padding:20px 24px 14px;}
    .t-r1 h2{font-size:var(--fs-title2);}
    .t-lv{font-size:44px;}
    .t-r2 b{font-size:50px;}
    .t-r2 b.t-long{font-size:38px;}
    .t-res b{font-size:var(--fs-title3);}
    .t-res small{font-size:var(--fs-body);}
    .t-r3{min-height:50px;margin-top:6px;}
    .t-cells i{width:18px;height:9px;}
    .t-odds{margin:12px 0 10px !important;}
    .t-odds dd{font-size:var(--fs-title1);}
    .t-odds dt{font-size:var(--fs-label);}
    .t-foot{margin-top:12px;font-size:var(--fs-body2);}
    .t-why{margin-top:12px;padding-top:10px;font-size:var(--fs-body2);min-height:50px;}
    .t-hud{grid-template:'f b t' auto/1fr 440px 1fr;padding:0 26px calc(14px + env(safe-area-inset-bottom));}
    .t-funds b{font-size:var(--fs-title1);}
    .t-tips{flex-wrap:wrap;gap:0 6px;}
    .t-keys{display:block;width:100%;text-align:right;}
    .t-pane{margin:auto;padding:24px;border-radius:var(--radius-xl);}
    .t-pane::before{display:none;}
    .t-side{margin:0 0 0 auto;height:100svh;max-height:none;width:420px;border-radius:var(--radius-xl) 0 0 var(--radius-xl);}
  }
  @media (prefers-reduced-motion:reduce){
    .tr :global(*){transition:none !important;animation:none !important;}
  }
</style>
