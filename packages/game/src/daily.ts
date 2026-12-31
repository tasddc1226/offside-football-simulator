// ───────── 데일리 시드 챌린지: 입력 저널과 재현 (PR-0 스파이크) ─────────
// 모두가 같은 선수 · 같은 시드 · 같은 고정 수치로 하루 한 판을 뛴다. 기기는 결과를 바꾸는 입력만 순서대로 저널에 남기고, 서버는
// 그 저널을 이 파일의 replayDaily로 다시 돌려 기기가 보낸 결과와 비교한다(검증 V1: 0시 확정 때 상위 50명).
//
// 규칙:
//   - 데일리 판의 게임 상태 변경은 모두 dailyStep을 거친다. dailyStep이 입력을 적용하고 저널에 덧붙이므로 기록과 재현이 같은 코드다.
//   - 게임 RNG는 dailyStep 안에서만 쓴다. armDailyFence를 걸면 그 밖의 소비(화면 · 연출)를 잡는다 — 한 번이라도 새면 뒤 난수가
//     모두 밀려 재현이 깨진다.
//   - 데일리 판은 그날 고정한 밸런스 · 구단 전력표 · 기본 구단명으로 돈다(GameState.daily, engine.ts newGame의 daily).
//   - 선수 자금 밖의 도움(보상형 광고 보너스 · 광고 강화 · 잠재력 평가 구매 · 구단 자금 · 강화권)은 저널 입력에 없어 쓸 수 없다.
//   - 일반 커리어는 이 파일을 거치지 않는다. 일반 커리어의 결과 · 난수 순서는 그대로다(golden.test.ts).
import { applyClubNames, clubById, clubByName, resetClubNameIndex } from './clubs.js';
import { SANGMU } from './sangmu-data.js';
import { BAL, choiceOdds } from './balance.js';
import { offsetToRoll } from './minigame.js';
import { momentChoices, momentPick } from './moment-choices.js';
import { leagueOf } from './player.js';
import { LOOK_ITEMS } from './look.js';
import { CLUBS, LAST_PHASE, type AttrKey } from './data.js';
import { newGame } from './engine.js';
import { resolveChoice, txt } from './event-runner.js';
import { eventById } from './events-data.js';
import './event-registry.js';
import { ENGINE_REV } from './engine-rev.js';
import { buyCare, type CareTier } from './care.js';
import { tryBoost } from './boost.js';
import { buyLot } from './auction.js';
import { tryPrime } from './prime.js';
import { pickLegacy } from './legacy.js';
import { editPlayerInfo } from './player-edit.js';
import { buyLook, buyLookRecord, LOOK_RECORDS, setLook, wearLookRecord } from './look-shop.js';
import { momentHooks, type MomentPicks } from './moments.js';
import { createRng, getActiveRng, setActiveRng, setRngFence } from './rng.js';
import {
  acceptOption,
  canAcceptRenewal,
  endSeason,
  market,
  MIN_RETIRE_AGE,
  retirementEntry,
} from './season.js';
import { INVESTS, nextSeasonTraining, TRAININGS } from './training.js';
import { playPhase, type PhaseResult } from './turn.js';
import { formerAwayMilestone } from './i18n/ko/gTurn.js';
import type { CareerBalance } from './balance.js';
import type { CareerClubStrength } from './clubStrength.js';
import type { GameState, LegacyKind, LookItem, MarketOption, MarketResult } from './types.js';

type NewGameInput = Parameters<typeof newGame>[0];

/** 그날의 선수(모두에게 같다). 이름 · 등번호 · 커리어 ID · 외형은 사람마다 다르므로 저널에 둔다. */
export type DailyPlayer = Omit<NewGameInput, 'name' | 'number' | 'cid' | 'look' | 'daily'> & {
  /** 시작 능력치(후보 고르기와 같은 preset). 없으면 시드로 뽑는다. */
  attrs?: Record<AttrKey, number> | undefined;
  /** 시작 잠재력(실제 · 스카우트 평가). 없으면 시드로 뽑는다. */
  pot?: { value: number; scouted: number } | undefined;
};

/** 서버가 그날 발행하는 실행 조건. */
export interface DailySpec {
  /** 한국 날짜 YYYY-MM-DD. */
  day: string;
  seed: number;
  /** 발행 때의 ENGINE_REV. 기기 · 서버 판이 다르면 시작 · 재현하지 않는다. */
  rev: number;
  player: DailyPlayer;
  bal: CareerBalance;
  cs: CareerClubStrength;
}

/** 결과를 바꾸는 입력 하나. 화면 액션(app-core game-actions)과 1:1이다. */
export type DailyOp =
  /**
   * 한 구간 진행. tr · inv는 진행 직전의 훈련 · 투자. mo가 있으면 결정적 장면을 켠 진행이고, 장면 키 → 고른 선택지 id를 고른
   * 순서대로 담는다(맡긴 장면은 없음). 확률은 저널에 두지 않고 화면(keyMoments)과 같은 순서로 다시 계산한다.
   */
  | { t: 'phase'; tr: string; inv?: string | undefined; mo?: Record<string, string> | undefined }
  /**
   * 이벤트 선택. d는 원터치 미니게임의 탭 오차(minigame tapOffset, 0~2, 시간 초과는 2). 판정값은 화면과 같은 offsetToRoll로
   * 다시 계산한다. 없으면 확률 판정.
   */
  | { t: 'ev'; id: string; c: number; d?: number | undefined }
  /** 시즌 결산. */
  | { t: 'end' }
  /** 이적 시장 열기(선택지 생성). */
  | { t: 'mkt' }
  /** 이적 시장 선택. k · club은 재현 때 같은 선택지인지 확인하는 표식. */
  | { t: 'opt'; i: number; k: string; club?: string | undefined }
  /** 잠재력 강화 · 정점 연장(선수 자금만). */
  | { t: 'boost' }
  | { t: 'prime' }
  | { t: 'care'; tier: CareTier }
  | { t: 'legacy'; k: LegacyKind }
  /** 명품 경매 i번째 경매품 사기(선수 자금). 광고로 경매품 새로 받기는 데일리 판에 없다. */
  | { t: 'lot'; i: number }
  /** 대표 칭호 고르기(id 없으면 내림). */
  | { t: 'title'; id?: string | undefined }
  /** 꾸미기(선수 자금). */
  | { t: 'look'; item: LookItem; value: number }
  | { t: 'lookSet'; item: LookItem; value: number }
  | { t: 'lookRec'; id: string }
  | { t: 'lookWear'; id: string; on: boolean }
  /** 첫 시즌 이름 고치기(데일리 판은 주발 · 체격을 고칠 수 없다 — 그날 선수가 같아야 한다). */
  | { t: 'name'; name: string }
  /** 옛 구단 원정 장면의 마무리(기록 한 줄). */
  | { t: 'fa'; club: string; ending: Parameters<typeof formerAwayMilestone>[1] }
  | { t: 'retire' };

export interface DailyJournal {
  v: 1;
  rev: number;
  day: string;
  seed: number;
  cid: string;
  name: string;
  number: number;
  ops: DailyOp[];
}

/**
 * 진행 중인 데일리 판. m은 열려 있는 이적 시장(화면은 pending.m에 같은 값을 둔다). f는 진행 흐름으로, 화면이 낼 수 없는 순서의
 * 입력을 거절한다. broken이면 더 받지 않는다.
 */
export interface DailyRun {
  s: GameState;
  j: DailyJournal;
  m: MarketResult | null;
  f: DailyFlow;
  broken?: true;
}
export interface DailyFlow {
  /** season: 구간 진행 중 · ended: 결산 끝(시장 열기 전) · market: 시장 열림. */
  at: 'season' | 'ended' | 'market';
  /** 추첨됐지만 아직 고르지 않은 이벤트. */
  ev: string | null;
  /** 옛 구단 원정 기록을 남긴 해(한 해 한 번). */
  fa?: number | undefined;
}

export class DailyError extends Error {}

// ───────── 저널 밖 난수 감시 ─────────
let inStep = 0;
/**
 * 데일리 판 동안 dailyStep 밖에서 게임 RNG를 쓰면 onStray를 부른다(앱은 기록 · 개발 빌드는 throw). 해제 함수를 돌려준다.
 * 일반 커리어로 돌아가면 반드시 해제한다.
 */
export function armDailyFence(onStray: () => void): () => void {
  setRngFence(() => {
    if (!inStep) onStray();
  });
  return () => setRngFence(null);
}

function inside<T>(fn: () => T): T {
  inStep++;
  try {
    return fn();
  } finally {
    inStep--;
  }
}

/**
 * 데일리 판이 바꾸는 전역 상태(구단명 · 밸런스 · 구단 전력 · 활성 RNG)를 담아 두고 되돌리는 함수를 돌려준다. 앱은 데일리 판에 들어가기
 * 전에 부르고 일반 커리어로 돌아갈 때 되돌린다. replayDaily는 스스로 되돌린다.
 */
export function captureWorld(): () => void {
  const names = CLUBS.map((c) => c.name);
  const strs = CLUBS.map((c) => c.str);
  const sangmu = SANGMU.name;
  const bal = structuredClone(BAL);
  const rng = getActiveRng().getState().seed;
  return () => {
    CLUBS.forEach((c, i) => {
      c.name = names[i]!;
      c.str = strs[i]!;
    });
    SANGMU.name = sangmu;
    resetClubNameIndex();
    Object.assign(BAL, bal);
    setActiveRng(createRng(rng));
  };
}

/** 그날의 고정 세계를 끼운다: 기본 구단명(구단명 커스텀은 결과 · 기록을 바꾼다). 밸런스 · 전력표는 newGame · newSeason이 끼운다. */
function enterDailyWorld(): void {
  applyClubNames({});
}

/** 데일리 판을 시작한다. 활성 RNG를 그날 시드로 바꾼다. */
export function startDaily(
  spec: DailySpec,
  who: { name: string; number: number; cid: string },
): DailyRun {
  if (spec.rev !== ENGINE_REV) throw new DailyError(`engine rev ${spec.rev} != ${ENGINE_REV}`);
  enterDailyWorld();
  setActiveRng(createRng(spec.seed));
  const { attrs, pot, ...player } = spec.player;
  const s = inside(() =>
    newGame(
      {
        ...player,
        name: who.name,
        number: who.number,
        cid: who.cid,
        daily: { day: spec.day, seed: spec.seed, bal: spec.bal, cs: spec.cs },
      } as NewGameInput,
      spec.seed,
      attrs,
      pot,
    ),
  );
  return {
    s,
    j: {
      v: 1,
      rev: ENGINE_REV,
      day: spec.day,
      seed: spec.seed,
      cid: s.cid,
      name: who.name,
      number: who.number,
      ops: [],
    },
    m: null,
    f: { at: 'season', ev: null },
  };
}

export type DailyStepResult =
  | { t: 'phase'; r: PhaseResult }
  | { t: 'ev'; r: ReturnType<typeof resolveChoice> }
  | { t: 'end'; r: ReturnType<typeof endSeason> }
  | { t: 'mkt'; m: MarketResult }
  | { t: 'opt'; r: ReturnType<typeof acceptOption>; reopen: MarketResult | null }
  | { t: 'retire'; entry: ReturnType<typeof retirementEntry> }
  /** v: 엔진 함수가 돌려준 값(화면이 결과 문구를 그린다). */
  | { t: 'other'; ok: boolean; v?: unknown };

/**
 * 추첨된 이벤트의 문구를 입력 안에서 한 번 그린다. 이벤트 문구 중에는 처음 그릴 때 상태에 값을 남기는 것이 있다(라이벌 이름
 * flags.rivalName — 시대의 라이벌이 이 이름을 이어받는다). 화면이 언제 · 몇 번 그리든 재현이 같도록 데일리 판은 여기서 먼저 정해 둔다.
 */
function prerender(s: GameState, evId: string): void {
  const ev = eventById(evId);
  if (!ev) return;
  txt(ev.title, s);
  txt(ev.text, s);
  for (const c of ev.choices) txt(c.label, s);
}

const jobKinds = new Set(['offer', 'renew', 'stay', 'uni', 'sangmu', 'army', 'serve']);
const optMark = (o: MarketOption) => (o.kind === 'offer' ? o.clubId : undefined);

/**
 * 입력 하나를 적용하고 저널에 덧붙인다. 흐름 · 형식이 맞지 않는 입력은 상태를 바꾸기 전에 DailyError로 거절한다(저널에도 남지 않는다).
 * 적용 도중 엔진이 예외를 내면 상태가 반쯤 바뀌었을 수 있으므로 판을 broken으로 두고 더 받지 않는다.
 */
export function dailyStep(run: DailyRun, op: DailyOp): DailyStepResult {
  if (run.broken) throw new DailyError('broken');
  check(run, op);
  let res: DailyStepResult;
  try {
    res = inside(() => apply(run, op));
  } catch (e) {
    run.broken = true;
    throw e;
  }
  run.j.ops.push(op);
  return res;
}

const TRAINING_IDS = new Set<string>(TRAININGS.map((t) => t.id));
const INVEST_IDS = new Set<string>(INVESTS.map((d) => d.id));
const FA_ENDINGS = new Set(['hands', 'run', 'assist', 'played', 'unused', 'injured', 'bench']);

/** 상태를 바꾸지 않고 입력이 지금 흐름 · 형식에 맞는지 본다. 화면 액션(game-actions)이 거치는 조건과 같다. */
function check(run: DailyRun, op: DailyOp): void {
  const s = run.s;
  const f = run.f;
  const t = (op as { t?: unknown } | null)?.t;
  const no = (why: string): never => {
    throw new DailyError(`${String(t)}: ${why}`);
  };
  if (s.retired) no('retired');
  switch (op.t) {
    case 'phase':
      if (f.at !== 'season' || f.ev || s.phase > LAST_PHASE) no('flow');
      if (!TRAINING_IDS.has(op.tr)) no('training');
      if (op.inv !== undefined && !INVEST_IDS.has(op.inv)) no('invest');
      if (
        op.mo !== undefined &&
        (typeof op.mo !== 'object' || op.mo === null || Array.isArray(op.mo))
      )
        no('mo');
      return;
    case 'ev': {
      if (f.ev === null || op.id !== f.ev) no('not drawn');
      const c = Number.isInteger(op.c) ? eventById(op.id)?.choices[op.c] : undefined;
      if (!c) no('choice');
      if (op.d !== undefined && (!c!.p || !c!.mg || !(op.d >= 0 && op.d <= 2))) no('tap');
      return;
    }
    case 'end':
      if (f.at !== 'season' || f.ev || s.phase <= LAST_PHASE) no('flow');
      return;
    case 'mkt':
      if (f.at !== 'ended') no('flow');
      return;
    case 'opt': {
      if (f.at !== 'market') no('flow');
      const o = run.m?.options[op.i];
      if (!o || o.kind !== op.k || optMark(o) !== op.club) no(`option ${op.i}`);
      if (o!.kind === 'renew' && !canAcceptRenewal(s, o!)) no('renew');
      return;
    }
    case 'retire': {
      // 화면: 25세부터 은퇴 버튼(retireAsk), 그 전엔 시장에 고를 것이 없을 때(강제 은퇴)만.
      const forced = f.at === 'market' && !!run.m && !run.m.options.length;
      if (f.ev) no('flow');
      if (s.age < MIN_RETIRE_AGE && !forced) no('age');
      return;
    }
    case 'fa': {
      // 화면 formerAwayFixture: 시즌 중, 지난해 다른 구단에서 뛰었고 그 구단 원정일 때. 한 해 한 번.
      const last = s.career[s.career.length - 1];
      if (f.at !== 'season' || f.fa === s.year || !last || last.year !== s.year - 1) no('flow');
      if (op.club === s.club.id || (last!.clubId ?? clubByName(last!.club)?.id) !== op.club)
        no('club');
      if (!FA_ENDINGS.has(op.ending)) no('ending');
      return;
    }
    case 'care':
      if (![1, 2, 3].includes(op.tier)) no('tier');
      return;
    case 'legacy':
      if (!['academy', 'charity', 'club'].includes(op.k)) no('kind');
      return;
    case 'lot':
      if (!Number.isInteger(op.i) || op.i < 0) no('lot');
      return;
    case 'title':
      if (op.id !== undefined && !s.titles?.some((x) => x.id === op.id)) no('title');
      return;
    case 'look':
    case 'lookSet':
      if (!(op.item in LOOK_ITEMS) || !Number.isInteger(op.value)) no('look');
      return;
    case 'lookRec':
    case 'lookWear':
      if (!LOOK_RECORDS.some((x) => x.id === op.id)) no('look');
      return;
    case 'name':
      if (typeof op.name !== 'string') no('name');
      return;
    case 'boost':
    case 'prime':
      return;
    default:
      no('unknown');
  }
}

/**
 * 결정적 장면을 켠 구간 진행(keyMoments createMomentDriver.decide와 같은 순서): 맡긴 채 한 번 진행한 뒤, 고른 순서대로 그때 상태의
 * 선택지 확률을 다시 계산해 구간 전부터 다시 진행한다.
 */
function playPhaseWithMoments(s: GameState, mo: Record<string, string>): PhaseResult {
  const pre = JSON.stringify(s);
  const rngPre = getActiveRng().getState().seed;
  const picks: MomentPicks = {};
  let r = playPhase(s, momentHooks(s, picks));
  for (const [key, id] of Object.entries(mo)) {
    const m = r.moments.find((x) => x.key === key);
    const c = m && momentChoices(s, m, leagueOf(s.leagueId).avg).find((x) => x.id === id);
    if (!c) throw new DailyError(`moment ${key}:${id}`);
    picks[key] = momentPick(c);
    restoreState(s, pre);
    setActiveRng(createRng(rngPre));
    r = playPhase(s, momentHooks(s, picks));
  }
  return r;
}

function restoreState(s: GameState, json: string): void {
  const o = s as unknown as Record<string, unknown>;
  for (const k of Object.keys(o)) delete o[k];
  Object.assign(o, JSON.parse(json));
}

const other = (v: unknown): DailyStepResult => ({ t: 'other', ok: !!v, v });

function apply(run: DailyRun, op: DailyOp): DailyStepResult {
  const s = run.s;
  const f = run.f;
  switch (op.t) {
    case 'phase': {
      s.training = op.tr;
      if (op.inv === undefined) delete s.invest;
      else s.invest = op.inv;
      const r = op.mo ? playPhaseWithMoments(s, op.mo) : playPhase(s);
      f.ev = r.ev;
      if (r.ev) prerender(s, r.ev);
      return { t: 'phase', r };
    }
    case 'ev': {
      const c = eventById(op.id)!.choices[op.c]!;
      // 화면 chooseEvent와 같은 판정: 탭 오차 → offsetToRoll(오차, 서버 가감을 더한 확률).
      const roll =
        op.d === undefined ? undefined : offsetToRoll(op.d, choiceOdds(c.p!(s), op.id, op.c));
      f.ev = null;
      return { t: 'ev', r: resolveChoice(s, op.id, op.c, roll) };
    }
    case 'end':
      f.at = 'ended';
      return { t: 'end', r: endSeason(s) };
    case 'mkt':
      run.m = market(s);
      f.at = 'market';
      return { t: 'mkt', m: run.m };
    case 'opt': {
      const options = run.m!.options;
      const o = options[op.i]!;
      // 화면 settleOption과 같은 순서: 확정 → (병역) 훈련 휴식 · 시장 다시 열기 / (그 밖) 다음 시즌 훈련.
      const r = acceptOption(s, o, options);
      let reopen: MarketResult | null = null;
      if (r) {
        if (!r.reopen) s.training = 'rest';
        if (r.reopen) reopen = market(s);
      } else s.training = nextSeasonTraining(s.training);
      run.m = reopen;
      if (!reopen) run.f.at = 'season';
      return { t: 'opt', r, reopen };
    }
    case 'boost':
      return other(tryBoost(s, 'money'));
    case 'prime':
      return other(tryPrime(s, 'money'));
    case 'care':
      return other(buyCare(s, op.tier));
    case 'legacy':
      pickLegacy(s, op.k);
      return { t: 'other', ok: true };
    case 'lot':
      return other(buyLot(s, op.i));
    case 'title':
      // 화면 TitleDex와 같다: 가진 칭호만(check), 같은 칭호를 다시 고르면 내린다.
      if (!op.id || s.titleSel === op.id) delete s.titleSel;
      else s.titleSel = op.id;
      return { t: 'other', ok: true };
    case 'look':
      return other(buyLook(s, op.item, op.value));
    case 'lookSet':
      return other(setLook(s, op.item, op.value));
    case 'lookRec':
    case 'lookWear': {
      const rec = LOOK_RECORDS.find((x) => x.id === op.id)!;
      return other(op.t === 'lookRec' ? buyLookRecord(s, rec) : wearLookRecord(s, rec, op.on));
    }
    case 'name':
      return other(editPlayerInfo(s, { name: op.name }));
    case 'fa': {
      // 화면 former-away.ts showFormerAway의 finish와 같다(난수 없음).
      const base =
        CLUBS.find((c) => c.id === op.club)?.baseName ?? clubById(op.club)?.name ?? op.club;
      s.miles = [...(s.miles ?? []), { year: s.year, t: formerAwayMilestone(base, op.ending) }];
      run.f.fa = s.year;
      return { t: 'other', ok: true };
    }
    case 'retire':
      return { t: 'retire', entry: retirementEntry(s, false) };
  }
}

/**
 * 화면이 결정적 장면을 고른 뒤 구간을 처음부터 다시 진행할 때: 구간 전 상태(pre · rngPre)로 되돌리고 마지막 구간 입력을 지금까지
 * 고른 선택(mo, 고른 순서)으로 바꿔 다시 적용한다.
 */
export function dailyRedoPhase(
  run: DailyRun,
  pre: string,
  rngPre: number,
  mo: Record<string, string>,
): PhaseResult {
  const last = run.j.ops[run.j.ops.length - 1];
  if (last?.t !== 'phase') throw new DailyError('redo without phase');
  restoreState(run.s, pre);
  setActiveRng(createRng(rngPre));
  run.j.ops.pop();
  run.f.ev = null;
  const r = dailyStep(run, { ...last, mo });
  if (r.t !== 'phase') throw new DailyError('redo');
  return r.r;
}

/** 이적 시장에서 은퇴 말고 고를 직업이 있는지(시뮬레이터 · 테스트 정책용). */
export const hasJob = (m: MarketResult) => m.options.some((o) => jobKinds.has(o.kind));

export type ReplayResult =
  /** entry: 마지막 은퇴 입력이 만든 명예의 전당 기록(레전드 점수 · 요약 비교용). */
  | { ok: true; s: GameState; rng: number; entry: ReturnType<typeof retirementEntry> }
  | { ok: false; at: number; error: string };

/**
 * 서버 재현: 그날 조건과 저널로 처음부터 다시 돌린다. 활성 RNG · 밸런스 · 구단 전력 · 구단명(전역)을 바꾸므로 기기에서 부르면
 * 부른 쪽이 되돌린다. 판이 다르거나 적용할 수 없는 입력이 있으면 ok: false.
 */
export function replayDaily(spec: DailySpec, j: DailyJournal): ReplayResult {
  if (j.v !== 1 || j.rev !== ENGINE_REV || spec.rev !== ENGINE_REV)
    return { ok: false, at: -1, error: 'rev' };
  if (j.day !== spec.day || j.seed !== spec.seed) return { ok: false, at: -1, error: 'spec' };
  // 커리어 ID가 UUID가 아니면 newGame이 새로 만들어 재현마다 달라진다.
  if (typeof j.cid !== 'string' || !UUID.test(j.cid) || !Array.isArray(j.ops))
    return { ok: false, at: -1, error: 'journal' };
  const restore = captureWorld();
  try {
    let run: DailyRun;
    try {
      run = startDaily(spec, { name: j.name, number: j.number, cid: j.cid });
    } catch (e) {
      return { ok: false, at: -1, error: String(e) };
    }
    let last: DailyStepResult | null = null;
    for (let i = 0; i < j.ops.length; i++) {
      try {
        last = dailyStep(run, j.ops[i]!);
      } catch (e) {
        return { ok: false, at: i, error: String(e) };
      }
    }
    // 결과는 은퇴로 끝난 판만 센다(마지막 입력이 은퇴여야 한다).
    if (!run.s.retired || last?.t !== 'retire')
      return { ok: false, at: j.ops.length, error: 'not retired' };
    return { ok: true, s: run.s, rng: getActiveRng().getState().seed, entry: last.entry };
  } finally {
    restore();
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 결과 비교용 상태. 화면 전용 칸(pending · 업로드용 버퍼), 계산이 읽지 않는 결말 기록(fin)과 세이브 때만 갱신되는 rng를 빼고, 지금 RNG 위치를 따로 넣는다.
 * 정수가 아닌 수는 10자리로 줄인다(golden.test.ts와 같은 이유: Math.log · exp 끝자리가 기기마다 다를 수 있다).
 * 키는 정렬한다 — 세이브를 다시 불러오면 undefined 칸이 빠졌다가 나중에 뒤에 붙어 순서만 달라진다.
 */
const NOT_COMPARED = new Set(['pending', 'evBuf', 'ovrBuf', 'momentBuf', 'rng', 'fin']);
export function dailyCanonical(s: GameState, rng: number): string {
  const rest = Object.fromEntries(Object.entries(s).filter(([k]) => !NOT_COMPARED.has(k)));
  return JSON.stringify({ ...rest, rngPos: rng }, (_, v: unknown) => {
    if (typeof v === 'number') return Number.isInteger(v) ? v : Number(v.toPrecision(10));
    if (v && typeof v === 'object' && !Array.isArray(v))
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, (v as Record<string, unknown>)[k]]),
      );
    return v;
  });
}
