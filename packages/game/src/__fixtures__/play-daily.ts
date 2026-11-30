// 데일리 판 하나를 기록한다 — 데일리 결정성 스냅샷(daily.test.ts)과 시뮬레이터의 대량 재현 점검(tooling/fulltime-sim/daily-replay.ts)이
// 함께 쓴다. 화면이 하는 일을 흉내 낸다: 입력은 모두 dailyStep으로 넣고, 입력 사이에는 화면이 부르는 표시 함수들을 불러(audit)
// 게임 RNG를 쓰지 않는지 감시하고, 가끔 세이브 → 다시 불러오기(reload)를 끼운다. 선택은 정책 전용 RNG로 고른다(게임 RNG와 따로).
import { retireAtNow } from '@offside/contracts/service-seasons';
import { auctionLots, auctionOpen } from '../auction.js';
import { useCareerBalance } from '../balance.js';
import { boostChance, boostStatus } from '../boost.js';
import { careStatus } from '../care.js';
import { CLUB_STRENGTH } from '../club-strength-data.js';
import { useCareerClubStrength } from '../clubStrength.js';
import { transferOutlook } from '../comps.js';
import { ATTR_KEYS, DETAILS_OF, LAST_PHASE, TRAITS, typesFor, type Pos } from '../data.js';
import { clubByName } from '../clubs.js';
import { momentChoices } from '../moment-choices.js';
import { leagueOf } from '../player.js';
import {
  armDailyFence,
  dailyRedoPhase,
  dailyStep,
  hasJob,
  startDaily,
  type DailyOp,
  type DailyRun,
  type DailySpec,
} from '../daily.js';
import { ENGINE_REV } from '../engine-rev.js';
import { isSafe, leagueTable, roleOf, teamRank } from '../engine.js';
import { txt } from '../event-runner.js';
import { eventById } from '../events-data.js';
import { choiceOdds } from '../balance.js';
import { pickFanLines } from '../fanfeed.js';
import { legendScore } from '../legend.js';
import { LOOK_ITEMS } from '../look.js';
import { LOOK_RECORDS } from '../look-shop.js';
import { primeChance, primeStatus } from '../prime.js';
import { nextMilestones } from '../records.js';
import { createRng, getActiveRng } from '../rng.js';
import { loadSave } from '../save.js';
import { canAcceptRenewal, legendScoreBreakdown, marketValue } from '../season.js';
import { snapshot } from '../stats.js';
import { INVESTS } from '../training.js';
import type { CareTier } from '../care.js';
import type { GameState, LookItem, MarketOption } from '../types.js';

const POSES: readonly Pos[] = ['FW', 'MF', 'DF', 'GK'];
const NATIONS = [undefined, 'BR', 'JP', 'ES'] as const;

/** i번째 날의 조건(시뮬레이터 · 테스트용). 서버 발행(PR-1)은 후보 생성기로 고른다. */
export function dailySpecOf(i: number): DailySpec {
  const pos = POSES[i % 4]!;
  const types = typesFor(pos);
  const dposList = DETAILS_OF[pos];
  return {
    day: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
    seed: (0xda11 + i * 104729) >>> 0,
    rev: ENGINE_REV,
    player: {
      pos,
      dpos: i % 3 ? dposList[i % dposList.length] : undefined,
      nation: NATIONS[i % NATIONS.length],
      retireAt: retireAtNow('2026-11-30T00:00:00.000Z'),
      foot: i % 3 ? '오른발' : '왼발',
      type: types[i % types.length]!.id,
      trait: TRAITS[i % TRAITS.length]!.id,
      ...(i % 5 === 0 && { pot: { value: 70 + (i % 20), scouted: 68 + (i % 22) } }),
    },
    bal: i % 2 ? { v: 9, values: { potMean: 77, premiumSMult: 3 } } : { v: 8, values: {} },
    cs: { v: CLUB_STRENGTH.v, values: { ...CLUB_STRENGTH.values } },
  };
}

export interface PlayDailyOptions {
  /** 입력 사이에 화면 표시 함수를 부른다(저널 밖 난수 감시). */
  audit?: boolean | undefined;
  /** 이 확률로 입력 뒤에 세이브 → 다시 불러오기를 끼운다. */
  reload?: number | undefined;
  /** 입력 사이에 이 함수를 부른다(시뮬레이터가 '최신' 밸런스 · 전력표를 바꿔 고정 모드를 시험한다). */
  between?: ((r: () => number) => void) | undefined;
}

export interface PlayDailyResult {
  run: DailyRun;
  /** 저널 밖에서 게임 RNG를 쓴 횟수와 첫 몇 개의 위치. */
  stray: number;
  strayAt: string[];
  /** 표시 함수가 상태를 바꾼 횟수(0이어야 한다). */
  mutated: number;
  rng: number;
}

/** 화면이 입력 사이에 부르는 표시 함수들. 게임 RNG를 쓰면 감시에 걸리고, 상태를 바꾸면 mutated가 늘어난다. */
function audit(s: GameState, evId: string | null, m: DailyRun['m'], out: { mutated: number }) {
  const before = JSON.stringify(s);
  render(s, evId, m);
  if (JSON.stringify(s) !== before) out.mutated++;
}

function render(s: GameState, evId: string | null, m: DailyRun['m']) {
  legendScore(s);
  legendScoreBreakdown(s);
  leagueTable(s);
  marketValue(s);
  snapshot(s);
  nextMilestones(s);
  roleOf(s);
  teamRank(s);
  boostChance(s);
  boostStatus(s);
  careStatus(s);
  primeChance(s);
  primeStatus(s);
  if (auctionOpen(s)) auctionLots(s);
  if (evId) {
    const ev = eventById(evId)!;
    txt(ev.title, s);
    txt(ev.text, s);
    ev.choices.forEach((c, i) => {
      txt(c.label, s);
      choiceOdds(c.p?.(s), evId, i);
      isSafe(ev, c);
    });
  }
  for (const o of m?.options ?? [])
    if (o.kind === 'offer') transferOutlook(s, o.clubId, o.leagueId);
}

const LOOK_KEYS = Object.keys(LOOK_ITEMS) as LookItem[];
const NAME_LEN = 6;

export function playDaily(
  spec: DailySpec,
  policySeed: number,
  opts: PlayDailyOptions = {},
): PlayDailyResult {
  const r = createRng(policySeed).next;
  const pickR = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  let stray = 0;
  const strayAt: string[] = [];
  const out = { mutated: 0 };
  const disarm = armDailyFence(() => {
    stray++;
    if (strayAt.length < 3)
      strayAt.push(new Error().stack?.split('\n').slice(2, 8).join(' | ') ?? '');
  });
  const run = startDaily(spec, {
    name: 'DAILY',
    number: 1 + Math.floor(r() * 99),
    cid: '00000000-0000-4000-8000-' + policySeed.toString(16).padStart(12, '0').slice(-12),
  });
  const step = (op: DailyOp) => {
    const res = dailyStep(run, op);
    opts.between?.(r);
    if (opts.reload && r() < opts.reload) reload(run);
    if (opts.audit) audit(run.s, null, run.m, out);
    return res;
  };

  try {
    let faYear = -1;
    for (let y = 0; y < 30 && !run.s.retired; y++) {
      for (let ph = 0; ph <= LAST_PHASE; ph++) {
        extras(run, r, pickR, step);
        const s = run.s;
        const tr = s.cond < 45 ? 'rest' : r() < 0.1 ? pickR(['coach', 'media']) : pickR(ATTR_KEYS);
        const inv = r() < 0.15 ? pickR(INVESTS).id : s.invest;
        const withMo = r() < 0.35;
        const pre = withMo ? JSON.stringify(s) : '';
        const rngPre = getActiveRng().getState().seed;
        const res = dailyStep(run, { t: 'phase', tr, inv, mo: withMo ? {} : undefined });
        if (res.t !== 'phase') throw new Error('phase');
        let pr = res.r;
        // 결정적 장면: 화면처럼 처음 진행으로 장면을 알고, 고르면 구간 전 상태로 되돌려 다시 진행한다.
        // 장면이 열린 순서대로(다시 진행한 결과의 다음 장면) 고르거나 맡긴다. 선택지 id만 보내고 확률은 엔진이 다시 계산한다.
        if (withMo) {
          const picks: Record<string, string> = {};
          for (let k = 0; k < 4; k++) {
            const m = pr.moments.find((x) => !(x.key in picks));
            if (!m || r() < 0.3) break;
            picks[m.key] = pickR(momentChoices(run.s, m, leagueOf(run.s.leagueId).avg)).id;
            pr = dailyRedoPhase(run, pre, rngPre, { ...picks });
          }
        }
        opts.between?.(r);
        if (opts.reload && r() < opts.reload) reload(run);
        if (opts.audit) audit(run.s, pr.ev, run.m, out);
        if (pr.ev) {
          const ev = eventById(pr.ev)!;
          const c = Math.floor(r() * ev.choices.length);
          // 원터치 미니게임이면 탭 오차가 들어온다(판정값은 엔진이 offsetToRoll로 계산). 여기선 정책 RNG로 흉내 낸다.
          const ch = ev.choices[c]!;
          const d = ch.p && ch.mg && r() < 0.6 ? (r() < 0.1 ? 2 : r() * 1.5) : undefined;
          step({ t: 'ev', id: pr.ev, c, d });
        }
        // 옛 구단 원정 장면(화면 formerAwayFixture): 지난해 다른 구단이었으면 시즌 중 한 번.
        const last = run.s.career[run.s.career.length - 1];
        const lastId = last && (last.clubId ?? clubByName(last.club)?.id);
        if (
          ph >= 1 &&
          faYear !== run.s.year &&
          last?.year === run.s.year - 1 &&
          lastId &&
          lastId !== run.s.club.id &&
          r() < 0.5
        ) {
          faYear = run.s.year;
          step({ t: 'fa', club: lastId, ending: pickR(['hands', 'run', 'played'] as const) });
        }
      }
      const end = step({ t: 'end' });
      if (end.t === 'end' && opts.audit) {
        const rec = end.r.rec;
        pickFanLines(run.s, rec, {
          trend: null,
          gotTrophy: end.r.trophies.length > 0,
          injuredThisSeason: run.s.injury > 0,
          transferredThisSeason: false,
          hasMilestone: false,
        });
      }
      step({ t: 'mkt' });
      for (let reopen = 0; ;) {
        const m = run.m!;
        if (!m.options.length || (m.canRetire && (run.s.age >= 35 || !hasJob(m)))) {
          step({ t: 'retire' });
          break;
        }
        const i = chooseOption(run.s, m.options, r);
        const o = m.options[i]!;
        const res = step({
          t: 'opt',
          i,
          k: o.kind,
          club: o.kind === 'offer' ? o.clubId : undefined,
        });
        if (res.t === 'opt' && res.reopen && reopen++ < 5) continue;
        if (res.t === 'opt' && res.reopen) {
          step({ t: 'retire' });
        }
        break;
      }
    }
    if (!run.s.retired) step({ t: 'retire' });
  } finally {
    disarm();
  }
  return { run, stray, strayAt, mutated: out.mutated, rng: getActiveRng().getState().seed };
}

/** 선수 자금으로 하는 화면 입력(강화 · 정점 · 몸 관리 · 유산 · 꾸미기 · 이름). */
function extras(
  run: DailyRun,
  r: () => number,
  pickR: <T>(a: readonly T[]) => T,
  step: (op: DailyOp) => unknown,
) {
  const s = run.s;
  if (r() < 0.3) step({ t: 'boost' });
  if (r() < 0.1) step({ t: 'prime' });
  if (r() < 0.1) step({ t: 'care', tier: pickR([1, 2, 3] as CareTier[]) });
  if (s.age >= 30 && r() < 0.05)
    step({ t: 'legacy', k: pickR(['academy', 'charity', 'club'] as const) });
  if (r() < 0.05) {
    const item = pickR(LOOK_KEYS);
    step({ t: 'look', item, value: Math.floor(r() * LOOK_ITEMS[item].options) });
  }
  if (r() < 0.03) {
    const item = pickR(LOOK_KEYS);
    step({ t: 'lookSet', item, value: Math.floor(r() * LOOK_ITEMS[item].options) });
  }
  if (r() < 0.03) step({ t: 'lookRec', id: pickR(LOOK_RECORDS).id });
  if (auctionOpen(s) && r() < 0.15) step({ t: 'lot', i: Math.floor(r() * 3) });
  if (s.titles?.length && r() < 0.03)
    step({ t: 'title', id: r() < 0.2 ? undefined : pickR(s.titles).id });
  if (r() < 0.02) step({ t: 'lookWear', id: pickR(LOOK_RECORDS).id, on: r() < 0.5 });
  if (s.career.length === 0 && r() < 0.1)
    step({ t: 'name', name: 'D' + Math.floor(r() * 10 ** NAME_LEN).toString(36) });
}

function chooseOption(s: GameState, options: MarketOption[], r: () => number): number {
  const ok = (o: MarketOption) => o.kind !== 'renew' || canAcceptRenewal(s, o);
  const due = options.findIndex((o) => (o.kind === 'sangmu' && o.due) || o.kind === 'serve');
  if (due >= 0) return due;
  if (r() < 0.3) {
    const any = options.map((o, i) => [o, i] as const).filter(([o]) => ok(o));
    if (any.length) return any[Math.floor(r() * any.length)]![1];
  }
  const offers = options
    .map((o, i) => [o, i] as const)
    .filter(([o]) => o.kind === 'offer')
    .sort(([a], [b]) => (b as { str: number }).str - (a as { str: number }).str);
  const stay = options.findIndex((o) => (o.kind === 'stay' || o.kind === 'renew') && ok(o));
  const best = offers[0];
  if (best && (stay < 0 || (best[0] as { str: number }).str > s.club.str + 2)) return best[1];
  if (stay >= 0) return stay;
  const other = options.findIndex((o) => o.kind !== 'sangmu' && ok(o));
  return other >= 0 ? other : 0;
}

/** 앱을 껐다 켠 것처럼: 세이브(RNG 포함)를 JSON으로 쓰고 다시 읽어 형식을 맞추고 밸런스 · 전력표를 이어 붙인다. */
function reload(run: DailyRun) {
  run.s.rng = getActiveRng().getState();
  const loaded = loadSave(JSON.parse(JSON.stringify(run.s)) as GameState);
  if (!loaded) throw new Error('reload');
  useCareerBalance(loaded.G);
  useCareerClubStrength(loaded.G);
  run.s = loaded.G;
  run.m = run.m ? (JSON.parse(JSON.stringify(run.m)) as DailyRun['m']) : null;
}
