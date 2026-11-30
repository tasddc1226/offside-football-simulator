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
import { applyClubNames, clubById } from './clubs.js';
import { CLUBS, type AttrKey } from './data.js';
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
import { acceptOption, canAcceptRenewal, endSeason, market, retirementEntry } from './season.js';
import { nextSeasonTraining } from './training.js';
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
  /** 한 구간 진행. tr · inv는 진행 직전의 훈련 · 투자, mo는 결정적 장면에서 고른 선택(맡긴 장면은 없음). */
  | { t: 'phase'; tr: string; inv?: string | undefined; mo?: MomentPicks | undefined }
  /** 이벤트 선택. roll은 원터치 미니게임 탭 판정값(없으면 확률 판정). */
  | { t: 'ev'; id: string; c: number; roll?: number | undefined }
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

/** 진행 중인 데일리 판. m은 열려 있는 이적 시장(화면은 pending.m에 같은 값을 둔다). */
export interface DailyRun {
  s: GameState;
  j: DailyJournal;
  m: MarketResult | null;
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
  };
}

export type DailyStepResult =
  | { t: 'phase'; r: PhaseResult }
  | { t: 'ev'; r: ReturnType<typeof resolveChoice> }
  | { t: 'end'; r: ReturnType<typeof endSeason> }
  | { t: 'mkt'; m: MarketResult }
  | { t: 'opt'; r: ReturnType<typeof acceptOption>; reopen: MarketResult | null }
  | { t: 'retire'; entry: ReturnType<typeof retirementEntry> }
  | { t: 'other'; ok: boolean };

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

/** 입력 하나를 적용하고 저널에 덧붙인다. 적용할 수 없는 입력이면 DailyError(상태 · 저널을 바꾸지 않는다). */
export function dailyStep(run: DailyRun, op: DailyOp): DailyStepResult {
  const res = inside(() => apply(run, op));
  run.j.ops.push(op);
  return res;
}

function apply(run: DailyRun, op: DailyOp): DailyStepResult {
  const s = run.s;
  if (s.retired) throw new DailyError('retired');
  switch (op.t) {
    case 'phase': {
      s.training = op.tr;
      if (op.inv === undefined) delete s.invest;
      else s.invest = op.inv;
      const r = playPhase(s, op.mo ? momentHooks(s, op.mo) : undefined);
      if (r.ev) prerender(s, r.ev);
      return { t: 'phase', r };
    }
    case 'ev': {
      const ev = eventById(op.id);
      if (!ev?.choices[op.c]) throw new DailyError(`event ${op.id}:${op.c}`);
      return { t: 'ev', r: resolveChoice(s, op.id, op.c, op.roll) };
    }
    case 'end':
      return { t: 'end', r: endSeason(s) };
    case 'mkt':
      run.m = market(s);
      return { t: 'mkt', m: run.m };
    case 'opt': {
      const options = run.m?.options ?? [];
      const o = options[op.i];
      if (!o || o.kind !== op.k || optMark(o) !== op.club) throw new DailyError(`option ${op.i}`);
      if (o.kind === 'renew' && !canAcceptRenewal(s, o)) throw new DailyError('renew');
      // 화면 settleOption과 같은 순서: 확정 → (병역) 훈련 휴식 · 시장 다시 열기 / (그 밖) 다음 시즌 훈련.
      const r = acceptOption(s, o, options);
      let reopen: MarketResult | null = null;
      if (r) {
        if (!r.reopen) s.training = 'rest';
        if (r.reopen) reopen = market(s);
      } else s.training = nextSeasonTraining(s.training);
      run.m = reopen;
      return { t: 'opt', r, reopen };
    }
    case 'boost':
      return { t: 'other', ok: !!tryBoost(s, 'money') };
    case 'prime':
      return { t: 'other', ok: !!tryPrime(s, 'money') };
    case 'care':
      return { t: 'other', ok: !!buyCare(s, op.tier) };
    case 'legacy':
      pickLegacy(s, op.k);
      return { t: 'other', ok: true };
    case 'lot':
      return { t: 'other', ok: !!buyLot(s, op.i) };
    case 'title':
      // 화면 TitleDex와 같다: 가진 칭호만, 같은 칭호를 다시 고르면 내린다.
      if (op.id && !s.titles?.some((x) => x.id === op.id)) throw new DailyError(`title ${op.id}`);
      if (!op.id || s.titleSel === op.id) delete s.titleSel;
      else s.titleSel = op.id;
      return { t: 'other', ok: true };
    case 'look':
      return { t: 'other', ok: buyLook(s, op.item, op.value) };
    case 'lookSet':
      return { t: 'other', ok: setLook(s, op.item, op.value) };
    case 'lookRec':
    case 'lookWear': {
      const rec = LOOK_RECORDS.find((x) => x.id === op.id);
      if (!rec) throw new DailyError(`look ${op.id}`);
      return {
        t: 'other',
        ok: op.t === 'lookRec' ? buyLookRecord(s, rec) : wearLookRecord(s, rec, op.on),
      };
    }
    case 'name':
      return { t: 'other', ok: editPlayerInfo(s, { name: op.name }) };
    case 'fa': {
      // 화면 former-away.ts showFormerAway의 finish와 같다(난수 없음).
      const base =
        CLUBS.find((c) => c.id === op.club)?.baseName ?? clubById(op.club)?.name ?? op.club;
      s.miles = [...(s.miles ?? []), { year: s.year, t: formerAwayMilestone(base, op.ending) }];
      return { t: 'other', ok: true };
    }
    case 'retire':
      return { t: 'retire', entry: retirementEntry(s, false) };
  }
}

/** 화면이 결정적 장면을 고른 뒤 구간을 처음부터 다시 진행할 때: 마지막 구간 입력을 고른 선택으로 바꿔 다시 적용한다. */
export function dailyRedoPhase(
  run: DailyRun,
  pre: string,
  rngPre: number,
  mo: MomentPicks,
): PhaseResult {
  const last = run.j.ops[run.j.ops.length - 1];
  if (last?.t !== 'phase') throw new DailyError('redo without phase');
  const s = run.s as unknown as Record<string, unknown>;
  for (const k of Object.keys(s)) delete s[k];
  Object.assign(s, JSON.parse(pre));
  setActiveRng(createRng(rngPre));
  run.j.ops.pop();
  const r = dailyStep(run, { ...last, mo });
  if (r.t !== 'phase') throw new DailyError('redo');
  return r.r;
}

/** 이적 시장에서 은퇴 말고 고를 직업이 있는지(시뮬레이터 · 테스트 정책용). */
export const hasJob = (m: MarketResult) => m.options.some((o) => jobKinds.has(o.kind));

export type ReplayResult =
  { ok: true; s: GameState; rng: number } | { ok: false; at: number; error: string };

/**
 * 서버 재현: 그날 조건과 저널로 처음부터 다시 돌린다. 활성 RNG · 밸런스 · 구단 전력 · 구단명(전역)을 바꾸므로 기기에서 부르면
 * 부른 쪽이 되돌린다. 판이 다르거나 적용할 수 없는 입력이 있으면 ok: false.
 */
export function replayDaily(spec: DailySpec, j: DailyJournal): ReplayResult {
  if (j.v !== 1 || j.rev !== ENGINE_REV || spec.rev !== ENGINE_REV)
    return { ok: false, at: -1, error: 'rev' };
  if (j.day !== spec.day || j.seed !== spec.seed) return { ok: false, at: -1, error: 'spec' };
  let run: DailyRun;
  try {
    run = startDaily(spec, { name: j.name, number: j.number, cid: j.cid });
  } catch (e) {
    return { ok: false, at: -1, error: String(e) };
  }
  for (let i = 0; i < j.ops.length; i++) {
    try {
      dailyStep(run, j.ops[i]!);
    } catch (e) {
      return { ok: false, at: i, error: String(e) };
    }
  }
  return { ok: true, s: run.s, rng: getActiveRng().getState().seed };
}

/**
 * 결과 비교용 상태. 화면 전용 칸(pending · 업로드용 버퍼)과 세이브 때만 갱신되는 rng를 빼고, 지금 RNG 위치를 따로 넣는다.
 * 정수가 아닌 수는 10자리로 줄인다(golden.test.ts와 같은 이유: Math.log · exp 끝자리가 기기마다 다를 수 있다).
 * 키는 정렬한다 — 세이브를 다시 불러오면 undefined 칸이 빠졌다가 나중에 뒤에 붙어 순서만 달라진다.
 */
const NOT_COMPARED = new Set(['pending', 'evBuf', 'ovrBuf', 'momentBuf', 'rng']);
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
