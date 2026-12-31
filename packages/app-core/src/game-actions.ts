import { appendLocalHof } from '@offside/game/hof-store';
import { legacyRetireLine } from './legacy-view';
import { canClaimSeasonAdBonus, claimSeasonAdBonus, seasonAdBonus } from '@offside/game/adBonus';
import type { SfxId } from './sfxKind';
import { adText as AD } from './i18n/ko/ad.js';
import { createScoutingActions, releaseScoutSeed } from './scouting-actions.js';
import { transferDestination } from './transferDestination.js';
import { careerMomentText as CM } from './i18n/ko/careerMoment';
import { careerTrophy } from './career-trophy';
import { compOfTrophy, medalOfTrophy } from './compEmblem';
import { measureOperation } from './measurement.js';
import { keyMomentsOn } from './keyMomentPref.js';
import type { Progress } from './player-metrics.js';
import { marketFeedback, offerFeedback } from './career-feedback.js';
import { dailyRetired, dailyStepOf, isDailyRun } from './dailyHook.js';
import { dailyChallengeText as DL } from './i18n/ko/dailyChallenge.js';
// ───────── 게임 진행 액션 (웹·앱 공용, T-11-002) ─────────
// 게임 로직을 호출하고, 그 결과를 시트 뷰 모델(sheets.ts)로 바꿔 시트에 띄운다. 상태·시트·저장·업로드·분석은
// 클라이언트가 host로 넘긴다(웹은 Svelte `$state` 프록시, 앱은 자기 스토어 — 넘긴 객체를 그대로 고친다).
// 게임 로직 호출 순서(=RNG 소비 순서)는 포팅 전 ui.ts와 동일하게 유지한다.
import type { SeasonGrowth } from '@offside/contracts';
import { isHofEligible, SHORT_CAREER_NOTE } from '@offside/contracts/hof-rules';
import { PHASES, LAST_PHASE, attrLabels, posLabel, type AttrKey } from '@offside/game/data';
import { retiredText as RT } from './i18n/ko/retired.js';
import { sameDraftOf, type NextCta } from './retireNext.js';
import { setStartVia, takeStartVia, type StartVia } from './startVia.js';
import { clamp, createRng, freshSeed, getActiveRng, setActiveRng } from '@offside/game/rng';
import type { CandidatePotential } from '@offside/game/candidates';
import {
  leagueOf,
  clubsIn,
  fmtMoney,
  snapshot,
  diffChips,
  newGame,
  isPro,
  isSafe,
  resolveChoice,
  txt,
  roleOf,
  STORIES,
  teamRank,
  roundRange,
} from '@offside/game/engine';
import { playPhase, type PhaseResult } from '@offside/game/turn';
import { eventById } from '@offside/game/events-data';
import { choiceOdds } from '@offside/game/balance';
import { offsetToRoll, tapOffset, timingNote, zoneLabel, zoneWidth } from '@offside/game/minigame';
import { isHiddenEvent } from '@offside/game/dexGroups';
import { bracketLine } from './bracket.js';
import { isMilOption, milAbroad, sangmuChance } from '@offside/game/military';
import {
  endSeason,
  market,
  acceptOption,
  canAcceptRenewal,
  retirementEntry,
  MIN_RETIRE_AGE,
  type SeasonEndResult,
} from '@offside/game/season';
import { saveKey } from '@offside/game/storage';
import { nextSeasonTraining } from '@offside/game/training';
import { pickFanLines } from '@offside/game/fanfeed';
import { chLabel } from '@offside/game/records';
import { titleView } from '@offside/game/titles';
import type {
  AfterPhase,
  CareerRecord,
  Choice,
  EventDef,
  EventLogEntry,
  GameState,
  HofEntry,
  MarketResult,
  MarketOption,
  OfferOption,
  RenewOption,
} from '@offside/game/types';
import { eventChips } from './chipValue.js';
import { markDexSeen } from './dex.js';
import { clearPhaseReport, keepPhaseReport, pushEvLog, seasonLabel } from './career.js';
import { scoutHint, seasonTrend, seasonTrendLine } from './scoutHint.js';
import { eraCard } from './era-view.js';
import { recordPhaseOvr, seasonOvrLine, takeSeasonGrowth } from './growth.js';
import { seasonAction } from './seasonAction.js';
import { publicNameOf } from './namePublic.js';
import { fmtValue, growthDirFor, seasonLabelOf } from './format.js';
import { crossesBorder, flightHours, hubOf } from './flight.js';
import { gameActionsText as L } from './i18n/ko/gameActions';
import { legendScore } from '@offside/game/legend';
import { legendGain } from './legendGain.js';
import { choiceChipsFor } from './eventPeek';
import { tn } from '@offside/game/i18n/names';

/** 비행 지도는 육지 데이터가 커서 해외 이적일 때만 불러온다(계약서를 여는 순간 미리 받아 둔다). */
const loadFlightMap = () => import('./flight-map.js');
/** 엔딩 표와 문구는 은퇴할 때만 쓴다. 은퇴를 묻는 창에서 미리 받아 두고, 못 받았으면 엔딩 없이 은퇴한다. */
let endings: typeof import('./careerEnding.js') | undefined;
async function loadCareerEnding() {
  try {
    endings ??= await import('./careerEnding.js');
    await endings.loadEndings();
  } catch {
    // 은퇴 화면이 열릴 때 다시 불러온다.
  }
}
import { matchRows, type SheetController } from './sheet-controller.js';
import {
  draftBody,
  draftCareerRules,
  randomName,
  randomNumber,
  draftIdentity,
  DRAFT_IDENTITY_KEY,
  type AppState,
  type Screen,
} from './state.js';
import { type PhaseReport, type SheetButton, type TickerRow } from './sheets.js';

import { compGameViews, natViews, tourView } from './game-report.js';

import type { WingerAction } from './funnelEvents.js';
import { eligibleWinger, wingerSceneDue, wingerGroup } from '@offside/game/winger-path';

export interface GameHost {
  styleMember?: () => boolean;
  wingerPlaytest?: boolean | 'sample';
  observeWinger?(action: WingerAction): void;
  state: AppState;
  sheet: SheetController;
  /** 진행 중 세이브(state.G)를 저장한다. */
  save(): void;
  toast(text: string): void;
  /** 화면 맨 위로(smooth: 부드럽게 — 감속 모션이면 클라이언트가 바로 옮긴다). */
  scrollTop(smooth: boolean): void;
  uploadSeason(s: GameState, rec: CareerRecord, growth?: SeasonGrowth): void;
  uploadRetirement(careerId: string, entry: HofEntry): void;
  analytics: {
    complete?(p: Progress): void;
    replace(): void;
    start(s: GameState, previous: GameState | null, via?: StartVia): void;
    play(s: GameState, firstAction?: boolean): void;
    firstSeason(s: GameState): void;
    /** ending: 엔딩 id. 맞는 엔딩이 없으면 'none', 문구를 못 불러왔으면 undefined. */
    retire(s: GameState, ending?: string): void;
  };
  trackPage(screen: Screen): void;
  /** T-11-970 오늘의 커리어 판을 은퇴까지 끝냈다(계측). */
  dailyMilestone?(action: 'phase_one' | 'season_one' | 'season_five'): void;
  dailyFinished?(): void;
  /** T-11-455 은퇴 화면으로 넘어간 직후(앱은 여기서 전면광고를 띄운다). */
  retired?(): void;
  /**
   * T-11-720 보상형 광고 자리(앱 전용, 웹은 없다). offer는 'free'(광고 제거 · 멤버십) · 'ad' · null(버튼 없음).
   * claim은 끝까지 봤으면(또는 free) onEarned를 부르고 ''를, 아니면 띄울 안내를 돌려준다.
   */
  /** T-11-738 결과 효과음(앱만 넘긴다 — 웹의 결과음은 화면에서 직접 낸다). */
  sfx?(id: SfxId): void;
  reward?: {
    offer(place: 'season'): 'free' | 'ad' | null;
    prepare?(place: 'season'): void;
    claim(place: 'season', onEarned: () => void, skipped: string): Promise<string>;
  };
}

/** 오늘의 커리어 판은 커리어 분석 · 업로드에 넣지 않는다(카드 · 명예의 전당 · 기록실에 들어가지 않는다). */
const NO_ANALYTICS: GameHost['analytics'] = {
  replace() {},
  start() {},
  play() {},
  firstSeason() {},
  retire() {},
};

type Step = ReturnType<typeof dailyStepOf>;
const narrow =
  <K extends Step['t']>(t: K) =>
  (r: Step): Extract<Step, { t: K }> => {
    if (r.t !== t) throw new Error(`daily step ${r.t} != ${t}`);
    return r as Extract<Step, { t: K }>;
  };
const phaseOf = (r: Step) => narrow('phase')(r).r;
const evOf = (r: Step) => narrow('ev')(r).r;
const endOf = (r: Step) => narrow('end')(r).r;
const mktOf = (r: Step) => narrow('mkt')(r).m;
const optOf = (r: Step) => narrow('opt')(r);

export function createGameActions(host: GameHost) {
  const appState = host.state;
  const an = () => (isDailyRun(appState.G) ? NO_ANALYTICS : host.analytics);
  const sheet = host.sheet;
  const scouting = createScoutingActions(appState);

  // T-10-024: 구간 진행 시트(T-10-028부터 경기는 중계 시트)를 닫은 뒤, 결과를 시즌 탭 맨 위 리포트 카드로
  // 그린다. 이벤트·시즌 결산은 액션바 버튼으로 이어서 연다(nextPending).
  // T-11-990 기다리는 장면이 있으면 그 이름, 없으면 null. 결과 창의 버튼이 바로 그 장면을 연다.
  const nextLabel = (p = appState.G?.pending) =>
    p ? `${seasonAction({ ...appState.G!, pending: p }).label} →` : null;
  /** 결과 창 버튼: 다음 장면 열기 + 잠시 닫기(아래 진행 바에 그대로 남는다). 기다리는 장면이 없으면 빈 배열. */
  const nextButtons = (p = appState.G?.pending): SheetButton[] => {
    const label = nextLabel(p);
    return label
      ? [
          { label, cls: 'btn-primary', fn: nextPending },
          { label: L.eventLater, fn: backToSeason },
        ]
      : [];
  };
  // 세리머니 · 친정팀 장면은 따로 받는다. 한 번 받으면 기다림 없이 바로 띄운다.
  let goalScene: typeof import('./celebrations.js') | undefined;
  let visitScene: typeof import('./former-away.js') | undefined;
  async function loadScene(p = appState.G?.pending) {
    if (p?.type === 'celebration') goalScene ??= await import('./celebrations.js');
    else if (p?.type === 'formerAway') visitScene ??= await import('./former-away.js');
  }
  let advancing = false;
  async function advance() {
    if (
      advancing ||
      sheet.state.busy ||
      !appState.G ||
      appState.G.retired ||
      appState.G.pending ||
      appState.G.phase > LAST_PHASE
    )
      return;
    advancing = true;
    try {
      const s = appState.G,
        ph = s.phase;
      if (host.wingerPlaytest && wingerSceneDue(s)) {
        // If the optional UI chunk is offline, the normal season must still advance.
        const scene = await import('./winger-scene.js').catch(() => null);
        if (
          scene &&
          !(await scene.playWingerScene(
            s,
            sheet,
            host.save,
            s.wingerGroup === 'trial' ? host.observeWinger : undefined,
          ))
        )
          return;
      }
      // T-11-865 오늘의 커리어는 구간을 입력(dailyStep)으로 진행한다. 결정적 장면 · 옛 구단 원정 장면은 아직 데일리 판에 열지 않는다.
      const daily = isDailyRun(s);
      const km = ph > 0 ? await import('./keyMoments.js') : null;
      const visit = daily ? null : km?.formerAwayFixture(s);
      const reply = visit && km ? await km.askFormerAway(sheet, visit) : null;
      if (visit && !reply) return;
      const before = snapshot(s);
      const rankBefore = teamRank(s);
      // T-10-046: 한 구간의 게임 로직(훈련 → 경기 → 대회 → A매치 → 이벤트 추첨 → 칭호)은 game/turn.ts가 진행한다.
      recordPhaseOvr(s); // T-11-048 구간에 들어갈 때의 OVR(성장 기록).
      // T-11-390 결정적 장면을 고르면 구간 전 상태 · 난수로 되돌려 다시 진행한다(고르기 전 결과도 먼저 저장해 둔다).
      const pre = JSON.stringify(s);
      const rngPre = getActiveRng().getState().seed;
      // T-11-426 설정에서 끄면 장면을 열지 않는다(결과는 감독에게 맡겼을 때와 같다).
      const moOn = !daily && keyMomentsOn();
      let r: PhaseResult;
      try {
        r = daily
          ? phaseOf(dailyStepOf(s, { t: 'phase', tr: s.training, inv: s.invest }))
          : playPhase(s, moOn ? km?.momentHooks(s) : undefined);
        measureOperation('progress', 'success');
      } catch (error) {
        measureOperation('progress', 'failed', 'progress_blocked');
        throw error;
      }
      an().complete?.({ cid: s.cid, year: s.year, phase: ph, matches: r.block?.n ?? 0 });
      // The ticker and saved report share the rows for the settled engine result.
      const made = new WeakMap<PhaseResult, { rows: TickerRow[]; extras: string[] }>();
      const lines = (x: PhaseResult) => {
        let v = made.get(x);
        if (!v) {
          v = {
            rows: x.block ? matchRows(s, x.block) : [],
            extras: [
              // T-11-186 대회 결과를 묶음 문구 대신 대회마다 한 줄로 띄운다.
              ...x.comp.map((c) => c.t),
              // T-11-990 장면으로 열지 않는 해트트릭은 결과 창 한 줄로 알린다.
              ...(x.block && km ? km.hatLines(s, x.block) : []),
              ...(x.nt ? [L.stepNat] : []),
              ...(x.ev ? [L.stepEvent] : []),
            ],
          };
          made.set(x, v);
        }
        return v;
      };
      const range = r.block ? roundRange(s, ph) : '';
      const back = s.pos === 'DF' || s.pos === 'GK';
      const title = ph === 0 ? L.preseasonDone : L.phaseResult({ phase: PHASES[ph]! });
      /** 구간 결과 리포트(시즌 탭 맨 위 카드). 상태는 x로 정해진 뒤의 s를 읽는다. */
      const reportOf = (x: PhaseResult, games: TickerRow[]): PhaseReport => {
        const { block: b, comp, nt } = x;
        return {
          key: Date.now(),
          year: s.year,
          ph,
          eyebrow: `${s.year} · ${title}`,
          title: b ? L.blockTitle({ range, n: b.n }) : L.preseasonReady,
          back,
          block: b
            ? {
                w: b.w,
                d: b.d,
                l: b.l,
                apps: b.apps,
                goals: b.goals,
                assists: b.assists,
                rating: b.apps ? (b.rs / b.apps).toFixed(2) : null,
                cs: b.cs,
                hl: b.hl,
              }
            : null,
          games,
          rank: { before: rankBefore, after: teamRank(s) },
          role: roleOf(s),
          comps: comp.map((c) => ({ t: c.t, good: c.k === 'good', games: compGameViews(c.games) })),
          nat: natViews(nt),
          chips: diffChips(s, before, x.after, true),
          titles: x.titles.map(titleView),
        };
      };
      const settle = (x: PhaseResult) => {
        // 부상 소식은 로그 문장이 아니라 엔진이 알려 주는 신호로 기록한다(언어가 달라도 같다).
        // 데일리 판은 입력 밖에서 상태를 바꾸지 않는다(서버 재현과 같아야 한다).
        if (x.block?.injured && !daily) s.flags.injuredYear = s.year;
        const next: AfterPhase | null = x.ev
          ? { type: 'event', id: x.ev, then: s.phase > LAST_PHASE ? 'seasonEnd' : null }
          : s.phase > LAST_PHASE
            ? { type: 'seasonEnd' }
            : null;
        s.pending = visit && reply && km ? km.afterFormerAway(visit, reply, x.block, next) : next;
        if (!daily && km && x.block) km.planGoal(s, x.block, host.styleMember?.() ?? false);
        host.save();
        if (daily && s.career.length === 0 && s.phase === 1) host.dailyMilestone?.('phase_one');
        // T-11-438 저장은 중계 전에 끝나므로, 중계 도중 앱을 끄면 리포트도 함께 남겨 다음 실행 때 보여 준다(세이브와 따로 둔다).
        // 데일리 판의 리포트는 일반 커리어의 남긴 리포트(한 칸)를 덮지 않는다.
        if (!daily) keepPhaseReport(s.cid, reportOf(x, lines(x).rows));
      };
      settle(r);
      an().play(s, ph === 0 && s.career.length === 0);
      const first = lines(r);
      const extras = first.extras;
      let games = first.rows;
      let goNext = false;
      // T-10-028: 경기는 중계 시트로 한 경기씩 보여 주고(승무패·스코어가 쌓이는 맛), 끝나면 리포트로 넘어간다.
      if (r.block && km) {
        const mo = moOn
          ? km.createMomentDriver({
              s,
              first: r,
              rows: games,
              extras,
              pre,
              rng: rngPre,
              settle,
              lines,
            })
          : undefined;
        goNext = await km.playBlock(
          sheet,
          {
            eyebrow: L.phaseRunning({ year: s.year, phase: PHASES[ph]! }),
            title: L.blockTitle({ range, n: r.block.n }),
            back,
            matches: leagueOf(s.leagueId).matches,
          },
          r.block,
          games,
          extras,
          mo,
          () => nextLabel(),
        );
        if (mo) ({ cur: r, rows: games } = mo);
      } else
        await sheet.playSteps(L.preseasonRunning({ year: s.year }), [
          isPro(s) ? L.stepCampPro : L.stepCampAmateur,
          L.stepFitness,
          L.stepTactics,
          L.stepFriendly,
          ...extras,
        ]);
      // T-11-990 장면을 먼저 받아 두고 창을 바꾼다. 닫고 나서 받으면 그 사이에 시즌 탭의 결과 안내가 시작돼 장면에 덮인다.
      if (goNext) await loadScene().catch(() => {});
      // 중계 도중 화면을 떠나 다른 커리어(데일리 판에서 나온 일반 커리어 등)가 열렸으면 이 구간 결과를 그리지 않는다.
      if (appState.G !== s) return;
      sheet.closeSheet();
      appState.report = reportOf(r, games);
      if (!daily) clearPhaseReport();
      appState.tab = 'season';
      host.scrollTop(true);
      // '잠시 닫기'를 골랐으면 리포트를 보여 주고, 기다리는 장면은 아래 진행 바에서 연다.
      if (goNext) nextPending();
    } finally {
      advancing = false;
    }
  }

  function nextPending() {
    const s = appState.G;
    if (!s) return;
    const p = s.pending;
    if (!p) return backToSeason();
    sheet.hold();
    if (p.type === 'celebration' || p.type === 'formerAway') {
      const open = () => {
        if (appState.G !== s || s.pending !== p) return;
        sheet.hold();
        if (p.type === 'celebration')
          goalScene!.showGoal(
            sheet,
            s,
            p,
            host.styleMember ?? (() => false),
            host.save,
            backToSeason,
            nextButtons,
          );
        else
          visitScene!.showFormerAway(sheet, s, p, host.save, backToSeason, () =>
            nextButtons(p.next),
          );
      };
      if (p.type === 'celebration' ? goalScene : visitScene) open();
      else void loadScene(p).then(open);
      return;
    }
    if (p.type === 'event') return showEvent(p.id);
    if (p.type === 'seasonEnd') {
      if (sheet.state.busy) return;
      appState.report = null;
      const growth = takeSeasonGrowth(s); // endSeason이 시즌 끝 값을 다음 시즌으로 넘기기 전에 뜬다.
      const legendBefore = legendScore(s);
      const daily = isDailyRun(s);
      const res = daily ? endOf(dailyStepOf(s, { t: 'end' })) : endSeason(s);
      res.legendBefore = legendBefore;
      // T-11-990 시즌 결산의 'OVR 60 → 68'. 프리시즌에 들어갈 때 남긴 값, 없으면 시즌 시작 기록.
      res.ovrStart = growth?.ph[0] ?? growth?.o0;
      if (!daily) host.uploadSeason(s, res.rec, growth);
      s.pending = { type: 'market', res, m: null };
      host.save();
      an().play(s);
      an().firstSeason(s);
      if (daily && s.career.length === 1) host.dailyMilestone?.('season_one');
      if (daily && s.career.length === 5) host.dailyMilestone?.('season_five');
      if (!daily && s.career.length === 1 && s.wingerGroup)
        host.observeWinger?.(s.wingerGroup === 'trial' ? 'trial_finish' : 'control_finish');
      const steps = [
        L.endTable,
        ...(res.tours.length ? [L.endTours] : []),
        L.endAwards,
        L.endRecords,
      ];
      void sheet.playSteps(L.endRunning({ year: res.rec.year }), steps, 560).then(nextPending);
      return;
    }
    if (p.type === 'market') {
      if (p.res) return showSeasonEnd(p.res);
      // Old saves may be paused at a forced retirement before the new minimum.
      const daily = isDailyRun(s);
      if (!p.m || (!daily && s.age < MIN_RETIRE_AGE && !p.m.options.length)) {
        p.m = daily ? mktOf(dailyStepOf(s, { t: 'mkt' })) : market(s);
        host.save();
      }
      return showMarket(p.m);
    }
  }

  /** T-10-089: 원터치 미니게임으로 가릴 선택지의 장면(감속 모션이면 지금처럼 확률 판정). */
  const activeMg = (c: Choice) => (sheet.motionOK() && c.p ? c.mg : undefined);

  function choiceView(s: GameState, ev: EventDef, c: Choice, i: number) {
    const label = txt(c.label, s);
    // T-11-432 득실 칩은 생성된 표만 읽는다(효과를 미리 돌리지 않는다).
    // T-11-438 '안전' · '원터치' 설명은 선택지마다 붙이지 않고 시트 아래 한 줄(eventLegend)로 늘 보인다.
    if (!c.p) {
      const safe = isSafe(ev, c);
      return {
        label,
        odds: safe ? L.oddsSafe : L.oddsSure,
        chips: choiceChipsFor(ev.id, i, safe ? 'safe' : 'sure'),
      };
    }
    const odds = choiceOdds(c.p(s), ev.id, i);
    const chips = choiceChipsFor(ev.id, i, 'roll');
    const mg = activeMg(c);
    if (!mg) return { label, odds: L.oddsPct({ p: Math.round(odds * 100) }), chips };
    return {
      label,
      odds: L.oddsMinigame({ zone: zoneLabel(zoneWidth(odds, mg.kind)) }),
      chips,
    };
  }

  /**
   * T-11-438 이 이벤트에 '안전' · '원터치' 선택지가 있으면 그 뜻을 한 줄씩. 전엔 hover · 접근성 라벨(칩이 없을 때만 화면)에만 있어
   * 터치에서는 볼 수 없었고, 선택지 아래에서도 뜻을 바로 확인할 수 있다.
   */
  function eventLegend(ev: EventDef): { term: string; text: string }[] {
    const out: { term: string; text: string }[] = [];
    if (ev.choices.some((c) => !c.p && isSafe(ev, c)))
      out.push({ term: L.oddsSafe, text: L.oddsSafeHint });
    if (ev.choices.some((c) => activeMg(c)))
      out.push({ term: L.oddsMinigameTerm, text: L.oddsMinigameHint });
    return out;
  }

  function showEvent(id: string) {
    const s = appState.G!;
    const ev = eventById(id)!;
    sheet.showSheet(
      {
        kind: 'event',
        eyebrow: `Event · ${s.year} ${PHASES[Math.max(0, s.phase - 1)]}`,
        title: ev.title,
        text: ev.text(s),
        story: ev.story
          ? {
              name: tn(STORIES[ev.story]!.name),
              stage: ev.stage ?? 0,
              total: STORIES[ev.story]!.total,
            }
          : null,
        choices: ev.choices.map((c, i) => choiceView(s, ev, c, i)),
        legend: eventLegend(ev),
      },
      [{ label: L.eventLater, fn: backToSeason }],
    );
  }

  async function chooseEvent(i: number) {
    if (sheet.state.busy || !appState.G) return;
    const s = appState.G,
      p = s.pending;
    if (p?.type !== 'event') return;
    const ev = eventById(p.id)!,
      c = ev.choices[i]!,
      label = txt(c.label, s);
    // 판정·기록·저장은 한 번에 끝낸다(연출 도중 새로고침해도 결과가 바뀌지 않게). 미니게임이면 탭 결과로 판정한다.
    const settle = (tap?: { roll: number; d: number }) => {
      // T-11-940 데일리 입력의 탭 오차는 0~2로 줄여 남긴다. 크게 빗나가거나(2 초과) 시간이 지나면(Infinity) 엔진이 입력을
      // 거절해 판정 장면이 멈췄다. offsetToRoll은 2 이상이면 같은 값이라 판정은 그대로다.
      const r = isDailyRun(s)
        ? evOf(
            dailyStepOf(s, {
              t: 'ev',
              id: p.id,
              c: i,
              d: tap ? Math.min(2, tap.d) : undefined,
            }),
          )
        : resolveChoice(s, p.id, i, tap?.roll);
      // T-10-012: 처음 겪은 스토리·특별 이벤트는 도감에서 열린다 — 결과 시트 안에서 알린다(토스트는 확인 버튼을 가린다).
      // 데일리 판에서 겪은 이벤트는 기기 도감에 넣지 않는다(일반 커리어 기록과 따로 둔다).
      const dexNew =
        !isDailyRun(s) && markDexSeen(p.id, appState.G) && isHiddenEvent(ev) ? ev.title : null;
      const entry: EventLogEntry = { k: 'ev', id: p.id, c: i, ok: r.ok, h: s.phase };
      if (tap) entry.mg = Math.min(1000, Math.round(tap.d * 100));
      pushEvLog(s, entry);
      s.pending = p.then === 'seasonEnd' ? { type: 'seasonEnd' } : null;
      host.save();
      an().play(s);
      return { ...r, dexNew, timing: tap ? timingNote(tap.d) : null };
    };
    const mg = activeMg(c);
    let r: ReturnType<typeof settle>;
    if (mg) {
      const odds = choiceOdds(c.p?.(s), p.id, i),
        w = zoneWidth(odds, mg.kind);
      r = await sheet.playMinigame(label, mg.kind, w, mg.side ?? null, (x, center) => {
        const d = tapOffset(x, center, w);
        return settle({ roll: offsetToRoll(d, odds), d });
      });
    } else {
      r = settle();
      if (r.p < 1) await sheet.playJudge(label, r.p, r.roll);
    }
    if (appState.G !== s) return;
    sheet.hold(); // T-11-990 선택지를 두 번 누른 둘째 탭이 결과를 넘기지 않게.
    sheet.showSheet(
      {
        kind: 'eventResult',
        label,
        outcome: r.p < 1 ? (r.ok ? L.outcomeOk : L.outcomeFail) : L.outcomeDecided,
        ok: r.ok,
        text: r.text,
        chips: eventChips(r.chips),
        twist: r.twist || null,
        story: r.story && {
          ...r.story,
          name: tn(r.story.name),
          ending: r.story.ending && tn(r.story.ending),
        },
        dexNew: r.dexNew,
        timing: r.timing,
      },
      s.pending ? nextButtons() : [{ label: L.ok, cls: 'btn-primary', fn: nextPending }],
      backToSeason,
    );
  }

  function showSeasonEnd(res: SeasonEndResult) {
    // pending.res로 복원된 옛 세이브에는 뒤에 추가된 필드(titles 등)가 없을 수 있다.
    const {
      rec,
      trophies,
      awards,
      notes,
      gala = [],
      tours = [],
      miles = [],
      titles = [],
      promo,
      era,
      legendBefore,
    } = res;
    const s = appState.G!;
    // T-10-112 고3 첫 시즌이 끝났다. 다음 커리어는 새 후보를 받는다.
    // 데일리 판의 첫 시즌은 일반 커리어의 스카우트 시드를 풀지 않는다.
    const firstScout = !isDailyRun(s) && s.career.length === 1;
    if (firstScout) releaseScoutSeed();
    const [col, colLabel] =
      s.pos === 'GK' || s.pos === 'DF' ? [rec.cs, L.colCs] : [rec.assists, L.colAssists];
    // T-10-034: indexOf(rec)는 $state 프록시라 늘 -1이었다(이적 팬 반응이 안 나옴) — 연도로 찾는다.
    const idx = s.career.findIndex((r) => r.year === rec.year);
    const prev = idx > 0 ? s.career[idx - 1] : null;
    const fans = pickFanLines(s, rec, {
      // T-11-264 지난(군 복무 아닌) 시즌과 견준 흐름 — 좋아진 시즌·나빠진 시즌 반응.
      trend: seasonTrend(
        rec,
        s.career
          .slice(0, Math.max(idx, 0))
          .filter((r) => !r.mil)
          .pop(),
      ),
      gotTrophy: trophies.length > 0,
      // 구간 경기에서 다친 시즌이거나 지금도 결장 중이면(로그 문장을 읽지 않는다).
      injuredThisSeason: s.flags.injuredYear === rec.year || s.injury > 0,
      transferredThisSeason: !!prev && prev.club !== rec.club,
      hasMilestone: miles.length > 0,
    });
    const toMarket: SheetButton = {
      label: L.toMarket,
      cls: 'btn-primary',
      fn: () => {
        const p = appState.G!.pending;
        if (p?.type === 'market') p.res = null;
        host.save();
        nextPending();
      },
    };
    sheet.showSheet(
      {
        kind: 'season',
        eyebrow: `${seasonLabelOf(rec)} Season Review`,
        title: L.seasonTitle({ club: tn(rec.club), league: tn(rec.league), rank: rec.rank }),
        ch: (rec.ch || []).map(chLabel),
        stats: {
          apps: rec.apps,
          goals: rec.goals,
          col: col ?? 0,
          colLabel,
          rating: rec.rating ? rec.rating.toFixed(2) : '-',
        },
        honors: awards.map(tn),
        // T-11-695 리그 · 대회 우승 · 금메달은 그 대회 로고(트로피 탭과 같게). comp가 없으면 트로피 그림.
        trophyHonors: trophies.map((name) => ({
          name: tn(name),
          art: careerTrophy(name),
          comp: compOfTrophy(name),
          medal: medalOfTrophy(name),
        })),
        comps: (rec.comps || []).map((c) =>
          L.compLine({ name: tn(c.name), stage: tn(c.stage), apps: c.apps, g: c.g, a: c.a }),
        ),
        // T-11-261 endSeason은 s.season을 비우지 않으므로 녹아웃 경로는 아직 여기 있다(새 시즌은 시장에서 팀을 고른 뒤).
        compPaths: (s.season.comps ?? []).flatMap((c) => {
          const line = bracketLine(c);
          return line && c.key ? [{ key: c.key, name: tn(c.name), line }] : [];
        }),
        tours: tours.map(tourView),
        gala,
        miles: miles.map(tn),
        ovr: seasonOvrLine(res.ovrStart, rec.ovr),
        titles,
        promo: promo && { club: tn(promo.club), down: tn(promo.down) },
        era: era ? eraCard(s, era, rec) : null,
        legend: legendGain(legendBefore, legendScore(s)),
        notes,
        ...(res.rescoutEnd ? { rescoutEnd: true } : {}),
        scoutHint: scoutHint(s, rec.year),
        seasonTrend: seasonTrendLine(s, rec.year),
        growthDir: growthDirFor(s),
        fans,
        age: s.age,
      },
      [...seasonBonusButton(rec.year), toMarket],
    );
  }

  // T-11-720 시즌 결산 보너스 버튼. 앱이 보상형 광고를 줄 수 있고 이 시즌 보너스를 아직 안 받았을 때만 보인다.
  function seasonBonusButton(year: number): SheetButton[] {
    const s = appState.G!;
    if (isDailyRun(s)) return [];
    const offer = host.reward?.offer('season');
    if (!offer || !canClaimSeasonAdBonus(s, year)) return [];
    host.reward!.prepare?.('season');
    const money = fmtMoney(seasonAdBonus(s));
    let pressed = false;
    const btn: SheetButton = {
      label: offer === 'free' ? AD.seasonBonusFree({ money }) : AD.seasonBonusAd({ money }),
      // T-11-731 회색 버튼이라 광고 시청이 1.1%였다(11-15). 금액이 보이는 강조 버튼으로 둔다.
      cls: 'btn-accent',
      reward: 'season',
      fn: () => {
        if (pressed || sheet.state.busy) return;
        pressed = true;
        sheet.state.busy = true;
        void host
          .reward!.claim(
            'season',
            () => {
              const got = claimSeasonAdBonus(appState.G!, year);
              if (!got) return;
              host.save();
              host.toast(AD.seasonBonusDone({ money: fmtMoney(got) }));
              host.sfx?.('reward');
            },
            AD.seasonBonusWatch,
          )
          .then((msg) => {
            if (msg) host.toast(msg);
          })
          .finally(() => {
            sheet.state.busy = false;
            pressed = false;
            // 받았으면 버튼을 지운다(같은 시트를 다시 그리지 않아 스크롤이 그대로다). 상태 프록시가 버튼을 감싸 같은 객체 비교는 안 되니 이름으로 찾는다.
            if (!canClaimSeasonAdBonus(appState.G!, year))
              sheet.state.buttons = sheet.state.buttons.filter((b) => b.label !== btn.label);
          });
      },
    };
    return [btn];
  }

  function showMarket(m: MarketResult) {
    const G = appState.G!;
    // T-11-076 구단 전력 옆에 그 리그 구단들의 평균 전력(커리어 승강 반영)을 붙여 리그 안 수준을 가늠하게 한다.
    // League.avg는 경기 계산 기준값이라 구단 평균보다 2 낮다 — 여기서는 쓰지 않는다.
    const strLine = (leagueId: string, str: number) => {
      const cs = clubsIn(leagueId, G);
      const avg = Math.round(cs.reduce((t, c) => t + c.str, 0) / Math.max(1, cs.length));
      return L.strLine({ league: tn(leagueOf(leagueId).name), str, avg });
    };
    // 지금 구단(잔류·재계약·연장)도 제의처럼 팀 전력을 보여 줘야 비교할 수 있다.
    const own = () => ({ clubId: G.club.id, lg: strLine(G.leagueId, G.club.str) });
    sheet.showSheet(
      {
        kind: 'market',
        assessment: marketFeedback(G, m),
        eyebrow: `${seasonLabel(G)} Transfer Window`,
        note: m.note,
        options: m.options.map((o) => {
          if (o.kind === 'offer') {
            const destination = transferDestination(G, o);
            // T-11-257 임대는 이적료·FA 표시가 없다(원소속 구단 계약 그대로).
            const extra = `${o.role ? ` · ${tn(o.role)}` : ''}${o.loan === 'out' ? '' : o.fee ? ` · ${L.feeAbout({ fee: fmtValue(o.fee) })}` : G.contract && !leagueOf(G.leagueId).amateur ? ` · ${L.freeAgent}` : ''}`;
            return {
              clubId: o.clubId,
              reason: offerFeedback(G, o),
              destination: destination ? `${destination.label} · ${destination.value}` : undefined,
              name: tn(o.name),
              lg: strLine(o.leagueId, o.str),
              salary: fmtMoney(o.salary),
              sub: `${o.loan === 'out' ? L.loanSeason : L.contractYears({ years: o.years })}${extra}`,
            };
          }
          if (o.kind === 'renew')
            return {
              ...own(),
              name: o.name,
              salary: fmtMoney(o.salary),
              sub: o.extension
                ? L.renewExtension({ ext: o.extension.years, total: o.years, desc: o.desc })
                : `${L.contractYears({ years: o.years })}${o.desc ? ` · ${o.desc}` : ''}`,
            };
          if (o.kind === 'stay') return { ...own(), name: o.name, salary: null, sub: o.desc };
          return { name: o.name, lg: o.desc ?? '', salary: null, sub: null };
        }),
      },
      // T-11-118: 25세부터 은퇴할 수 있다. T-11-633 되돌릴 수 없으니 언제나 한 번 더 묻는다.
      G.age >= MIN_RETIRE_AGE
        ? [{ label: L.retireBtn, fn: () => retireAsk(nextPending, L.returnOffers) }]
        : [],
    );
  }

  function pickOption(i: number) {
    // 이적시장 옵션은 G.pending.m에 이미 저장돼 있다(nextPending이 만든 그 목록).
    const p = appState.G?.pending;
    const options = p?.type === 'market' ? (p.m?.options ?? []) : [];
    const o = options[i];
    if (!o || !appState.G) return;
    // T-11-039 다른 구단의 오퍼는 계약서에 사인해야 확정된다(×로 닫으면 이적시장으로 돌아온다).
    if (o.kind === 'offer' || (o.kind === 'renew' && o.extension))
      return showContract(i, o, options);
    if (needsPathConfirm(o, options)) return confirmPath(i, o, options);
    if (settleOption(i, o, options)) startSeason();
  }

  /**
   * T-11-431 대학 진학 · 상무 지원 · 현역 입대는 되돌릴 수 없는 진로라 결과를 요약한 확인 시트를 거친다. 다른 길이 없는
   * 선택(제의 없는 고3의 대학 진학, 입영 통지 뒤 현역 입대)은 묻지 않는다. 확인 시트는 난수를 쓰지 않는다.
   */
  const needsPathConfirm = (o: MarketOption, options: MarketOption[]) =>
    (o.kind === 'uni' || o.kind === 'sangmu' || o.kind === 'army') && options.length > 1;

  function confirmPath(i: number, o: MarketOption, options: MarketOption[]) {
    const G = appState.G!;
    const abroad = milAbroad(G);
    const noTeam = !G.contract || G.contract.years <= 0;
    const view =
      o.kind === 'uni'
        ? { eyebrow: 'University', title: L.pathUniTitle, text: L.pathUniText, cta: L.pathUniCta }
        : o.kind === 'sangmu'
          ? {
              eyebrow: 'Military Service',
              title: L.pathSangmuTitle,
              text: L.pathSangmuText({
                pct: Math.round(sangmuChance(G) * 100),
                abroad,
                fail: o.due ? 'army' : noTeam ? 'market' : 'stay',
              }),
              cta: L.pathSangmuCta,
            }
          : {
              eyebrow: 'Military Service',
              title: L.pathArmyTitle,
              text: L.pathArmyText({ abroad }),
              cta: L.pathArmyCta,
            };
    sheet.showSheet(
      { kind: 'notice', eyebrow: view.eyebrow, title: view.title, muted: true, text: view.text },
      [
        {
          label: view.cta,
          cls: 'btn-primary',
          fn: () => {
            if (settleOption(i, o, options)) startSeason();
          },
        },
        { label: L.pathBack, fn: nextPending },
      ],
      nextPending,
    );
  }

  /** T-11-039 계약서. 아마추어(고교·대학)에서 처음 프로 구단에 가면 입단 계약, 그 밖에는 이적 계약. */
  function showContract(i: number, o: OfferOption | RenewOption, options: MarketOption[]) {
    const G = appState.G!;
    const extension = o.kind === 'renew' ? o.extension : undefined;
    const destination = o.kind === 'offer' ? transferDestination(G, o) : undefined;
    const rookie = o.kind === 'offer' && !!leagueOf(G.leagueId).amateur;
    const loan = o.kind === 'offer' && o.loan === 'out';
    if (o.kind === 'offer' && crossesBorder(G.leagueId, o.leagueId))
      void loadFlightMap().catch(() => {});
    sheet.showSheet({
      kind: 'contract',
      eyebrow: extension
        ? 'Extension Contract'
        : rookie
          ? 'Rookie Contract'
          : loan
            ? 'Loan Contract'
            : 'Transfer Contract',
      title: extension
        ? L.contractTitleExt
        : rookie
          ? L.contractTitleRookie
          : loan
            ? L.contractTitleLoan
            : L.contractTitleTransfer,
      text: extension
        ? L.contractTextExt
        : loan
          ? L.contractTextLoan({ club: tn(o.name) })
          : L.contractTextStart({ club: tn(o.name), rookie }),
      club: {
        id: o.kind === 'offer' ? o.clubId : G.club.id,
        name: o.kind === 'offer' ? o.name : G.club.name,
      },
      terms: [
        { label: L.termSalary, value: fmtMoney(o.salary) },
        ...(extension
          ? [
              { label: L.termLeft, value: L.termLeftValue },
              { label: L.termExtra, value: L.termYears({ n: extension.years }) },
              { label: L.termTotal, value: L.termYears({ n: o.years }) },
            ]
          : [{ label: L.termPeriod, value: loan ? L.loanSeason : L.termYears({ n: o.years }) }]),
        ...(o.kind === 'offer' && o.fee
          ? [{ label: L.termFee, value: L.termFeeValue({ fee: fmtValue(o.fee) }) }]
          : []),
        ...(o.kind === 'offer' && o.role ? [{ label: L.termRole, value: tn(o.role) }] : []),
        // T-11-990 긴 줄은 조건 뒤에서 한 줄을 다 쓴다(짧은 조건은 두 칸으로 맞춘다).
        ...(destination
          ? [
              { ...destination, wide: true },
              { label: CM.estimateNote, value: '', wide: true },
            ]
          : []),
      ],
      name: G.name,
      cta: extension ? L.ctaExt : rookie ? L.ctaRookie : loan ? L.ctaLoan : L.ctaTransfer,
      // 두 번 눌러도 한 번만 부른다(본문이 도장을 찍으며 버튼을 잠근다).
      onSign: () => void signContract(i, o, options),
      onClose: nextPending,
    });
  }

  /** 사인한 오퍼를 확정하고, 나라가 바뀌면 새 리그의 나라로 날아가는 장면을 보여 준 뒤 시즌을 연다. */
  async function signContract(i: number, o: OfferOption | RenewOption, options: MarketOption[]) {
    const fromLg = appState.G?.leagueId;
    if (!fromLg) return;
    if (!settleOption(i, o, options)) return;
    if (o.kind === 'offer' && crossesBorder(fromLg, o.leagueId)) {
      const from = hubOf(fromLg),
        to = hubOf(o.leagueId);
      // 지도를 못 불러오면(오프라인 등) 비행 장면만 건너뛴다 — 이적은 이미 확정됐다.
      const map = await loadFlightMap().then(
        (m) => m.flightMap(from, to),
        () => null,
      );
      if (map)
        await sheet.playFlight({
          eyebrow: 'Transfer Flight',
          title: L.flyingTo({ city: to.city }),
          sub: L.flightSub({
            country: to.country,
            league: tn(leagueOf(o.leagueId).name),
            hours: flightHours(from, to),
          }),
          from: { code: from.code, city: from.city },
          to: { code: to.code, city: to.city },
          map,
        });
    }
    startSeason();
  }

  /** 고른 옵션을 확정·저장한다. 병역 결과처럼 따로 시트를 띄웠으면 false(시즌 시작은 그 시트가 맡는다). */
  function settleOption(i: number, o: MarketOption, options: MarketOption[]): boolean {
    const G = appState.G;
    const p = G?.pending;
    // 계약서의 오래된 콜백·중복 사인은 이미 소비한 시장을 다시 확정할 수 없다.
    if (!G || p?.type !== 'market' || p.m?.options !== options || options[i] !== o) return false;
    if (o.kind === 'renew' && !canAcceptRenewal(G, o)) return false;
    // T-11-865 데일리 판은 확정 · 훈련 · 시장 다시 열기를 입력 하나(opt)가 한다(엔진 daily.ts apply가 이 함수와 같은 순서다).
    const daily = isDailyRun(G);
    const step = daily
      ? optOf(
          dailyStepOf(G, {
            t: 'opt',
            i,
            k: o.kind,
            club: o.kind === 'offer' ? o.clubId : undefined,
          }),
        )
      : null;
    const r = step ? step.r : acceptOption(G, o, options);
    const logEntry: EventLogEntry = {
      k: isMilOption(o) ? 'mil' : 'mkt',
      id: o.kind,
      c: o.kind === 'offer' ? o.clubId : i,
      h: G.phase,
    };
    if (r?.ok !== undefined) logEntry.ok = r.ok;
    pushEvLog(G, logEntry);
    if (r) {
      // T-11-798 병역으로 확정되면 지금처럼 휴식으로 시작한다. 시장이 다시 열리면(상무 불합격 · 현역 뒤) 아직 떠나지 않았으니
      // 그대로 두고, 다시 고를 때 정한다.
      if (!r.reopen && !daily) G.training = 'rest';
      if (r.reopen) {
        G.pending = { type: 'market', res: null, m: step?.reopen ?? market(G) };
        host.save();
        an().play(G);
        sheet.showSheet({ kind: 'notice', eyebrow: L.milEyebrow, text: r.text }, [
          { label: L.toMarket, cls: 'btn-primary', fn: nextPending },
        ]);
        return false;
      }
      G.pending = null;
      host.save();
      an().play(G);
      appState.tab = 'season';
      sheet.showSheet(
        {
          kind: 'notice',
          eyebrow: L.milEyebrow,
          big: {
            text: o.kind === 'serve' ? L.milServe : r.ok ? L.milPass : L.milDecided,
            ok: r.ok !== false,
          },
          text: r.text,
        },
        [
          {
            label: L.startSeasonBtn({ year: G.year }),
            cls: 'btn-primary',
            fn: backToSeason,
          },
        ],
        backToSeason,
      );
      return false;
    }
    G.pending = null;
    // T-11-798 고른 능력치 훈련은 새 시즌에도 이어 간다(개인 코치 · 미디어 활동만 휴식으로).
    if (!daily) G.training = nextSeasonTraining(G.training);
    host.save();
    an().play(G);
    return true;
  }

  function startSeason() {
    backToSeason();
    host.toast(L.startSeasonToast({ year: appState.G!.year }));
  }

  /** T-11-090 이벤트·이적시장 시트를 닫고 시즌 탭 맨 위로 돌아간다(훈련을 마친 뒤와 같다). */
  function backToSeason() {
    sheet.closeSheet();
    appState.tab = 'season';
    host.scrollTop(true);
  }

  function doRetire() {
    if (!appState.G || appState.G.retired || appState.G.age < MIN_RETIRE_AGE) return;
    if (isDailyRun(appState.G)) return dailyRetire();
    const entry = retirementEntry(appState.G!, publicNameOf(appState.G!.name) !== null);
    const ending = endings?.stampEnding(entry);
    appendLocalHof(entry);
    appState.lastRetired = entry;
    host.uploadRetirement(appState.G!.cid, appState.lastRetired);
    appState.G!.pending = null;
    host.save();
    sheet.closeSheet();
    appState.screen = 'retired';
    host.trackPage('retired');
    an().retire(appState.G!, ending);
    // 은퇴한 뒤의 선수 만들기는 무작위 이름·등번호로 시작한다(은퇴 세이브를 쓴 뒤에 뽑는다).
    saveKey(DRAFT_IDENTITY_KEY, null);
    Object.assign(appState.C, draftIdentity());
    host.scrollTop(false);
    host.retired?.();
  }

  /**
   * T-11-865 오늘의 커리어 은퇴: 입력(retire)으로 은퇴하고 결과 화면으로 간다. 이 기기 명예의 전당 · 서버 커리어 · 은퇴 분석에는 넣지
   * 않는다. 결과 업로드는 결과 화면(dailyRun.ts)이 맡는다.
   */
  function dailyRetire() {
    const G = appState.G!;
    // 엔진은 이벤트가 걸려 있으면 은퇴를 받지 않는다(서버 재현과 같은 흐름). 미뤄 둔 이벤트부터 연다.
    if (G.pending?.type === 'event') {
      sheet.closeSheet();
      nextPending();
      return;
    }
    const step = dailyStepOf(G, { t: 'retire' });
    if (step.t !== 'retire') return;
    G.pending = null;
    host.save();
    sheet.closeSheet();
    dailyRetired(step.entry);
    appState.screen = 'dailyResult';
    host.trackPage('dailyResult');
    host.dailyFinished?.();
    host.scrollTop(false);
  }

  function confirmNew() {
    sheet.showSheet(
      {
        kind: 'notice',
        eyebrow: 'New Life',
        title: L.newTitle,
        muted: true,
        text: L.newText({ name: appState.G!.name }),
      },
      [
        {
          label: L.newBtn,
          cls: 'btn-primary',
          // T-11-431 진행 중인 세이브는 새 선수로 킥오프할 때(startCareer) 바꾼다. 만들기 화면에서 취소하거나 새로고침해도
          // 이어하기할 수 있다.
          fn: () => {
            sheet.closeSheet();
            appState.screen = 'create';
            Object.assign(appState.C, draftIdentity());
          },
        },
        { label: L.cancel, fn: sheet.closeSheet },
      ],
    );
  }

  /** 은퇴 확인. onCancel: '조금 더 뛴다'를 누르면 할 일(기본은 닫기, 이적 시장에선 시장으로 돌아간다). */
  function retireAsk(onCancel: () => void = sheet.closeSheet, cancelLabel = L.retireStay) {
    if (!appState.G || appState.G.age < MIN_RETIRE_AGE) {
      host.toast(L.retireAgeLimit({ age: MIN_RETIRE_AGE }));
      return;
    }
    if (!isDailyRun(appState.G)) void loadCareerEnding();
    // T-10-032: 짧은 커리어는 전체 명예의 전당에 오르지 않는다 — 은퇴 전에 미리 알린다.
    const base = isDailyRun(appState.G)
      ? DL.retireText
      : isHofEligible(appState.G!.age)
        ? L.retireTextHof
        : L.retireTextShort({ note: SHORT_CAREER_NOTE });
    // T-11-733 고른 은퇴 유산이 있으면 은퇴 전에 등급을 알린다.
    const legacy = legacyRetireLine(appState.G!);
    const text = legacy ? `${base} ${legacy}` : base;
    sheet.showSheet(
      {
        kind: 'notice',
        eyebrow: L.retiringPlayer({ name: appState.G.name, age: appState.G.age }),
        title: L.retireTitle,
        muted: true,
        text,
      },
      [
        { label: cancelLabel, cls: 'btn-primary', fn: onCancel },
        { label: L.retireYes, fn: doRetire },
      ],
    );
  }

  /**
   * T-11-856 은퇴 화면 '다음 선수'(실험군). 방금 은퇴한 선수의 조건이 있으면 시트로 '이 조건으로 후보 보기'(후보 카드 단계를
   * 바로 연다) · '다른 포지션으로'(지금 만들기 단계)를 고르게 하고, 조건이 없으면(옛 커리어) 바로 만들기 단계로 간다.
   * openCreate는 화면이 만들기로 가는 길(웹은 고르던 입력 기록을 지운 뒤 goNew, 앱은 goNew). 스카우트 시드 규칙은 그대로다.
   */
  const draftKey = (c: {
    pos: string;
    dpos?: string | null | undefined;
    focus: readonly string[];
  }) => `${c.pos}|${c.dpos ?? ''}|${[...c.focus].sort().join(',')}`;

  function nextRunAsk(openCreate: () => void, track: (cta: Exclude<NextCta, 'next'>) => void) {
    const g = appState.G;
    if (!g?.retired) return;
    const same = sameDraftOf(g);
    const other = () => {
      appState.candidates = null;
      appState.createStep = 'pos';
      openCreate();
      setStartVia('retire_full');
    };
    if (!same) return other();
    // 후보를 뽑을 때와 같은 규칙으로 세부 포지션을 정한다. 지금 고를 수 없는 시기면 없음, 은퇴 선수에게 없었는데 지금 열려
    // 있으면 그 포지션의 첫 세부 포지션(만들기 화면이 열리며 기본값으로 바꾸다 주력까지 덮지 않게 미리 넣는다).
    const dpos = draftCareerRules({ pos: same.pos, dpos: same.dpos }).dpos ?? null;
    const labels = attrLabels(same.pos);
    sheet.showSheet(
      {
        kind: 'notice',
        eyebrow: 'Next',
        title: RT.nextTitle,
        muted: true,
        text: RT.nextSameText({
          pos: posLabel({ pos: same.pos, dpos }),
          focus: same.focus.map((k) => labels[k]).join('·'),
        }),
      },
      [
        {
          label: RT.nextSame,
          cls: 'btn-primary',
          fn: () => {
            track('same');
            sheet.closeSheet();
            appState.C.pos = same.pos;
            appState.C.dpos = dpos;
            appState.C.focus = [...same.focus];
            appState.createStep = 'pos';
            scouting.actions.rollCandidates();
            openCreate();
            setStartVia('retire_quick', draftKey({ pos: same.pos, dpos, focus: same.focus }));
          },
        },
        {
          label: RT.nextOther,
          fn: () => {
            track('other_pos');
            sheet.closeSheet();
            other();
          },
        },
      ],
    );
  }

  function startCareer(
    name: string,
    number: number,
    presetAttrs?: Record<AttrKey, number>,
    presetPotential?: CandidatePotential,
  ) {
    const previous = appState.G;
    if (previous && !previous.retired) an().replace();
    const finalName = name.trim() || randomName();
    const finalNumber = clamp(+number || randomNumber(), 1, 99);
    const seed = freshSeed();
    setActiveRng(createRng(seed));
    // T-11-327 후보로 시작하면 그 후보를 뽑은 입력(포지션 · 세부 포지션 · 주력)을 쓴다. 뽑은 뒤 입력이 바뀌어도 고른
    // 후보와 같은 플레이스타일로 시작한다.
    const C = scouting.draftForStart(presetAttrs);
    appState.G = newGame(
      {
        ...C,
        ...draftCareerRules(C),
        body: draftBody(C),
        name: finalName,
        number: finalNumber,
      },
      seed,
      presetAttrs,
      presetPotential,
    );
    // T-11-990 첫 훈련을 휴식 대신 고른 주력으로 미리 골라 둔다. 엔진 기본값(휴식)은 시뮬레이터 · 데일리 판이 쓰니 그대로다.
    appState.G.training = nextSeasonTraining(appState.G.focus?.[0] ?? '');
    if (host.wingerPlaytest && eligibleWinger(appState.G)) {
      const group = host.wingerPlaytest === 'sample' ? wingerGroup(appState.G.cid) : 'trial';
      if (group === 'trial') appState.G.wingerPath = { next: 0 };
      if (group && host.wingerPlaytest === 'sample') {
        appState.G.wingerGroup = group;
        host.observeWinger?.(group === 'trial' ? 'trial_start' : 'control_start');
      }
    }
    // T-11-545 미리보기에 쓴 ID는 이 선수에게 주었으니 다음 선수는 새 ID를 받는다.
    appState.C.cid = undefined;
    host.save();
    appState.screen = 'game';
    host.trackPage('game');
    // 같은 조건으로 들어왔어도 입력을 바꿔 다시 뽑고 시작했으면 retire_full로 센다.
    an().start(
      appState.G!,
      previous,
      takeStartVia(draftKey({ ...C, dpos: draftCareerRules(C).dpos ?? null })),
    );
    saveKey(DRAFT_IDENTITY_KEY, { name: finalName, number: finalNumber });
    appState.tab = 'season';
    appState.candidates = null;
    appState.createStep = 'pos';
    scouting.careerStarted(presetAttrs);
    appState.report = null;
    host.scrollTop(false);
    // The season tutorial already introduces the first action. Keep its controls clear.
  }

  return {
    ...scouting.actions,
    advance,
    nextPending,
    chooseEvent,
    pickOption,
    doRetire,
    confirmNew,
    retireAsk,
    nextRunAsk,
    startCareer,
  };
}
