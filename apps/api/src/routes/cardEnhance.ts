import {
  CareerIdParamSchema,
  EnhanceAutoBodySchema,
  EnhanceAutoResponseSchema,
  EnhanceBodySchema,
  EnhanceMineResponseSchema,
  EnhanceResponseSchema,
  EnhanceStateResponseSchema,
  EnhanceStatsResponseSchema,
  IDEMPOTENCY_KEY_HEADER,
  type EnhanceMineResponse,
  type EnhanceStatsResponse,
  type FocusTally,
} from '@offside/contracts';
import {
  ENHANCE_AUTO_CHUNK,
  ENHANCE_MAX,
  enhanceCost,
  enhanceDownBp,
  enhanceOddsBp,
  enhanceOutcomeGauge,
  enhanceRateBp,
  enhanceTierRules,
  type EnhanceAutoStop,
  type EnhanceCardState,
  type EnhanceRules,
} from '@offside/contracts/card-enhance';
import { type FormationId } from '@offside/contracts/owner-team';
import { teamSeasonAt } from '@offside/contracts/service-seasons';
import type { Context, Hono } from 'hono';
import {
  attemptEnhance,
  attemptEnhanceAuto,
  enhanceAutoByRequestKey,
  enhanceByRequestKey,
  enhanceRulesFor,
  enhanceSnapshot,
  gaugeNow,
  type EnhanceAutoRow,
  type EnhanceCardRow,
  type EnhanceTeamChange,
} from '../db/repos/cardEnhance.js';
import { enhanceTitlesAfter } from '../db/repos/ownerTitles.js';
import {
  careersByIds,
  cupPresetOf,
  eligibleMap,
  layoutOf,
  myTeamIn,
  presetsOf,
  slotIdsOf,
  type OwnerTeamRow,
} from '../db/repos/ownerTeams.js';
import { edgeCached, purgeEdge } from '../edgeCache.js';
import { EDGE, STALE } from '../edgeKeys.js';
import { buildLineup, lineupOvr } from '../team/sim.js';
import type { Db } from '../db/client.js';
import { newId } from '../db/ids.js';
import { AppError, parseWithAppError } from '../errors.js';
import { getDb, type AppEnv } from '../env.js';
import { focusStateOf } from '../team/focusState.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { requireProfile } from '../middleware/requireProfile.js';
import { checkCupEnhance, cupEnhanceGuard } from '../team/competitionLineup.js';
import {
  conflictError,
  fundsShort,
  isFundsCheck,
  NO_STORE,
  notFoundError,
  nowIso,
  ok,
  readBody,
} from './shared.js';

// T-11-373 카드 강화(docs/tracking/card-enhance-plan.md). 구단 자금을 쓰고, 판정은 여기서만 한다(crypto
// 난수). 화면은 강화 창을 열 때 그 카드 상태를 한 번 읽고, 시도마다 본 단계 · 실패 수 · 비용 · 성공 · 실패 확률을 보내 어긋나면 409를
// 받는다. 재시도는 같은 Idempotency-Key로 보내면 판정 · 차감과 같은 batch에 남은 기록으로 한 번만 처리한다.

const stale = () => conflictError('강화 상태가 바뀌었어요. 다시 확인해 주세요.', 'ENHANCE_STALE');

export const cardMissing = () => notFoundError('내 선수 카드를 찾을 수 없어요.', 'CARD_NOT_FOUND');

/** 강화 한 번 · 자동 강화가 함께 쓰는 확인 — 감독 · 옛 기록 · 판매 중 · 최고 단계 · 쉬는 중이면 막는다. */
export function checkEnhanceable(card: EnhanceCardRow, rules: { open: boolean }) {
  if (card.manager) throw conflictError('감독 카드는 강화할 수 없어요.', 'CARD_MANAGER');
  if (card.cardValue === null)
    throw conflictError('기준가가 없는 옛 기록은 강화할 수 없어요.', 'CARD_NOT_TRADABLE');
  if (card.listed) throw conflictError('판매 등록 중인 선수는 강화할 수 없어요.', 'CARD_LISTED');
  if (card.level >= ENHANCE_MAX) throw conflictError('이미 가장 높은 단계예요.', 'ENHANCE_MAX');
  if (!rules.open) throw conflictError('지금은 카드 강화를 쉬고 있어요.', 'ENHANCE_CLOSED');
}

const REQUEST_KEY = /^[A-Za-z0-9_-]{8,128}$/;
/** T-11-679 자동 강화는 기록 키에 `~차례`를 붙이므로 멱등 키를 조금 짧게 받는다. */
const AUTO_REQUEST_KEY = /^[A-Za-z0-9_-]{8,120}$/;

/** [0, 10000) 정수 난수(만분율 판정). */
export const roll = () => crypto.getRandomValues(new Uint32Array(1))[0]! % 10_000;

/** 응답의 카드 상태. T-11-939 게이지는 켜졌을 때만 싣는다(꺼져 있으면 게이지 이전 응답과 같다). */
const stateOf = (
  card: Pick<EnhanceCardRow, 'level' | 'fails' | 'tier' | 'gauge' | 'miss'>,
  rules: Pick<EnhanceRules, 'gauge'>,
): EnhanceCardState => ({
  level: card.level,
  fails: card.fails,
  tier: card.tier,
  ...(rules.gauge ? { gauge: gaugeNow(card, rules) } : {}),
});

export function requestKeyOf(c: Context<AppEnv>, pattern = REQUEST_KEY): string {
  const key = c.req.header(IDEMPOTENCY_KEY_HEADER);
  if (!key || !pattern.test(key))
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: '요청 식별 정보가 없어요. 다시 시도해 주세요.',
      details: { reason: 'IDEMPOTENCY_KEY_REQUIRED' },
    });
  return key;
}

/** 이 카드가 든 이번 시즌 편성(팀 선발 · 컵 명단). 어디에도 없으면 null이라 카드 · 밸런스를 읽지 않는다(시도당 쿼리 최소화). */
export async function lineupsWith(db: Db, careerId: string, team: OwnerTeamRow | undefined) {
  if (!team) return null;
  const slots = slotIdsOf(team);
  const cup = cupPresetOf(team);
  const inTeam = slots.includes(careerId);
  const inCup = !!cup?.slots.includes(careerId);
  if (!inTeam && !inCup) return null;
  const ids = [...slots, ...(cup?.slots ?? [])].filter((x): x is string => !!x);
  return { team, slots, cup, inTeam, inCup, rows: await careersByIds(db, [...new Set(ids)]) };
}
type EnhanceLineups = NonNullable<Awaited<ReturnType<typeof lineupsWith>>>;

/** 이 카드가 level 단계라면 그 시즌 편성에 넣을 수 있는 카드들. */
const eligibleAt = (
  l: EnhanceLineups,
  profileId: string,
  careerId: string,
  season: number,
  level: number,
) =>
  eligibleMap(
    l.rows.map((r) => (r.id === careerId ? { ...r, enhance: level } : r)),
    profileId,
    season,
    true,
  );

/**
 * 단계가 바뀐 뒤의 팀 OVR · 컵 명단 OVR. 저장된 값이 곧 랭킹 · 매칭 · 컵 구간의 기준이므로, 강화 batch에서 함께 고친다.
 * 편성을 저장할 때와 같은 계산이다.
 */
export function teamOvrAfter(
  l: EnhanceLineups,
  profileId: string,
  careerId: string,
  season: number,
  level: number,
): EnhanceTeamChange {
  const eligible = eligibleAt(l, profileId, careerId, season, level);
  const { team, cup } = l;
  const cupOvr =
    l.inCup && cup
      ? lineupOvr(buildLineup(cup.formation, cup.slots, eligible, cup.layout))
      : team.cupOvr;
  return {
    id: team.id,
    slotsJson: team.slotsJson,
    presetsJsonBefore: team.presetsJson,
    ovr: l.inTeam
      ? lineupOvr(buildLineup(team.formation as FormationId, l.slots, eligible, layoutOf(team)))
      : team.ovr,
    cupOvr,
    presetsJson:
      l.inCup && cup
        ? JSON.stringify(presetsOf(team).map((p) => (p.cup ? { ...p, ovr: cupOvr ?? 0 } : p)))
        : team.presetsJson,
  };
}

// T-11-758 강화 실제 결과. 표시한 확률대로 판정하는지 누구나 볼 수 있게 최근 시도를 표시 확률별로 묶는다. 표 전체가 아니라 가장 최근
// 10만 줄만 rowid 범위로 읽어 기록이 쌓여도 한 번에 읽는 양이 같다. 누구에게나 같은 응답이라 엣지에 6시간 담고 세션은 읽지 않는다.
export const ENHANCE_STATS_WINDOW = 100_000;
/** 이보다 적게 모인 확률은 표에서 뺀다(몇 번 안 되는 줄은 운에 크게 흔들려 오해를 부른다). */
export const ENHANCE_STATS_MIN = 200;
const ENHANCE_STATS_TTL = 6 * 60 * 60;

// T-11-1001 새 방식 시도(run_id 있음)의 대성공 · 확정 성공 집계. 두 통계가 읽던 같은 줄에서 함께 센다.
const FOCUS_TALLY = `COUNT(run_id) AS ftTries, COALESCE(SUM(kind = 'great'), 0) AS ftGreat, COALESCE(SUM(great_bp), 0) AS ftGreatBp,
              COALESCE(SUM(sure), 0) AS ftSure, COALESCE(SUM(sure AND success), 0) AS ftSureSuccess`;
type FocusTallyRow = Record<
  'ftTries' | 'ftGreat' | 'ftGreatBp' | 'ftSure' | 'ftSureSuccess',
  number
>;
/** 새 방식 시도가 없으면 빈 값이라 응답이 새 방식 이전과 같다. */
function focusTallyOf(rows: readonly FocusTallyRow[]): { focus?: FocusTally } {
  const sum = (k: keyof FocusTallyRow) => rows.reduce((n, r) => n + r[k], 0);
  const tries = sum('ftTries');
  if (!tries) return {};
  return {
    focus: {
      tries,
      great: sum('ftGreat'),
      greatExpectedBp: sum('ftGreatBp'),
      sure: sum('ftSure'),
      sureSuccess: sum('ftSureSuccess'),
    },
  };
}

export async function loadEnhanceStats(
  db: D1Database,
  now: number,
  window = ENHANCE_STATS_WINDOW,
  min = ENHANCE_STATS_MIN,
): Promise<EnhanceStatsResponse> {
  const { results } = await db
    .prepare(
      `SELECT rate_bp AS rateBp, COUNT(*) AS attempts, SUM(success) AS success, MIN(created_at) AS since,
              ${FOCUS_TALLY}
       FROM card_enhance_log
       WHERE rowid > (SELECT COALESCE(MAX(rowid), 0) FROM card_enhance_log) - ?1
       GROUP BY rate_bp ORDER BY rate_bp DESC`,
    )
    .bind(window)
    .all<{ rateBp: number; attempts: number; success: number; since: string } & FocusTallyRow>();
  return {
    generatedAt: new Date(now).toISOString(),
    attempts: results.reduce((n, r) => n + r.attempts, 0),
    since: results.reduce<string | null>((a, r) => (a === null || r.since < a ? r.since : a), null),
    rows: results
      .filter((r) => r.attempts >= min)
      .map((r) => ({ rateBp: r.rateBp, attempts: r.attempts, success: r.success })),
    ...focusTallyOf(results),
  };
}

// T-11-938 내 강화 기록. 그 구단주의 시도를 시도 전 단계별로 묶는다. rate_bp는 시도 때 화면에 보여 준 확률(서버가 화면이 보낸 확률과
// 같을 때만 판정한다)이라 합이 곧 표시 확률대로였을 때 기대 성공 수다. card_enhance_log_profile_idx의 profile_id 범위만 읽는다.
export async function loadEnhanceMine(
  db: D1Database,
  profileId: string,
): Promise<EnhanceMineResponse> {
  const { results } = await db
    .prepare(
      `SELECT from_level AS "from", COUNT(*) AS tries, SUM(success) AS success, SUM(rate_bp) AS expectedBp,
              SUM(cost) AS spent, MIN(created_at) AS since,
              ${FOCUS_TALLY}
         FROM card_enhance_log WHERE profile_id = ?1
        GROUP BY from_level ORDER BY from_level`,
    )
    .bind(profileId)
    .all<
      {
        from: number;
        tries: number;
        success: number;
        expectedBp: number;
        spent: number;
        since: string;
      } & FocusTallyRow
    >();
  return {
    tries: results.reduce((n, r) => n + r.tries, 0),
    success: results.reduce((n, r) => n + r.success, 0),
    expectedBp: results.reduce((n, r) => n + r.expectedBp, 0),
    spent: results.reduce((n, r) => n + r.spent, 0),
    since: results.reduce<string | null>((a, r) => (a === null || r.since < a ? r.since : a), null),
    steps: results.map(({ from, tries, success, expectedBp }) => ({
      from,
      tries,
      success,
      expectedBp,
    })),
    ...focusTallyOf(results),
  };
}

export function registerCardEnhanceRoutes(app: Hono<AppEnv>): void {
  app.get(EDGE.enhanceStats, async (c) => {
    const data = await edgeCached(c, EDGE.enhanceStats, ENHANCE_STATS_TTL, () =>
      loadEnhanceStats(c.env.DB, Date.now()),
    );
    return ok(c, EnhanceStatsResponseSchema, data, 200, `public, max-age=${ENHANCE_STATS_TTL}`);
  });

  // T-11-938 강화 창의 '내 강화 기록'을 펼칠 때만 부른다. 사람마다 달라 엣지에 담지 않는다.
  app.get('/v1/card-enhance/mine', requireProfile, async (c) => {
    const me = await requireOwner(c);
    return ok(c, EnhanceMineResponseSchema, await loadEnhanceMine(c.env.DB, me.id), 200, NO_STORE);
  });

  // 강화 창을 열 때만 부른다(그 카드 상태 · 잔액 · 운영 수치).
  app.get('/v1/cards/:careerId/enhance', requireProfile, async (c) => {
    const me = await requireOwner(c);
    const db = getDb(c);
    const careerId = parseWithAppError(CareerIdParamSchema, c.req.param('careerId'));
    const now = nowIso();
    const [snap, { rules, focus }] = await Promise.all([
      enhanceSnapshot(db, me.id, careerId),
      enhanceRulesFor(db, me.id, now),
    ]);
    if (!snap.card || snap.card.ownerId !== me.id) throw cardMissing();
    return ok(
      c,
      EnhanceStateResponseSchema,
      {
        rules,
        card: stateOf(snap.card, rules),
        balance: snap.balance,
        ...(focus ? { focus: focusStateOf(snap.card, focus, now) } : {}),
      },
      200,
      NO_STORE,
    );
  });

  app.post('/v1/cards/:careerId/enhance', requireProfile, async (c) => {
    const me = await requireOwner(c);
    const db = getDb(c);
    const careerId = parseWithAppError(CareerIdParamSchema, c.req.param('careerId'));
    const requestKey = requestKeyOf(c);
    const input = readBody(c, EnhanceBodySchema);
    const now = nowIso();
    const [snap, { rules }, done] = await Promise.all([
      enhanceSnapshot(db, me.id, careerId),
      enhanceRulesFor(db, me.id, now),
      enhanceByRequestKey(db, me.id, requestKey),
    ]);
    const card = snap.card;
    if (!card || card.ownerId !== me.id) throw cardMissing();
    // 같은 시도를 다시 보냈다(응답을 받지 못한 재시도) — 이미 끝난 결과를 그대로 돌려준다.
    if (done) {
      if (done.careerId !== careerId) throw stale();
      return ok(
        c,
        EnhanceResponseSchema,
        {
          success: !!done.success,
          from: done.from,
          to: done.to,
          cost: done.cost,
          balance: snap.balance,
          card: stateOf(card, rules),
        },
        200,
        NO_STORE,
      );
    }
    checkEnhanceable(card, rules);
    // T-11-1001 새 방식에서 쌓인 횟수가 있으면 게이지로 옮겨 읽는다(없으면 적힌 게이지 그대로).
    const gauge = gaugeNow(card, rules);
    // T-11-864c 비용은 늘 서버가 센 값(새 구단주 할인 포함)으로 받는다. 할인을 모르는 옛 화면은 정가를 보내므로 정가도 '본 값'으로
    // 인정하되, 실제로는 할인한 값만 뺀다(화면 값을 믿지 않는다).
    const cost = enhanceCost(card.level, rules)!;
    const listCost = enhanceCost(card.level, { costScale: rules.costScale })!;
    // 비용은 구간과 상관없고, 확률만 카드 구간(최고 OVR)의 배율을 받는다.
    const odds = enhanceTierRules(rules, card.tier);
    // T-11-939 게이지가 가득 찬 카드는 확정 성공(100% · 0%). 게이지를 모르는 옛 화면은 표의 확률을 보내므로 그것도 '본 값'으로
    // 인정한다(유저에게 유리한 쪽이라 판정은 늘 서버 값으로 한다).
    const { rateBp, downBp, sure } = enhanceOddsBp(card.level, gauge, odds);
    const seenOdds = (r: number, d: number) =>
      (r === rateBp && d === downBp) ||
      (sure && r === enhanceRateBp(card.level, odds) && d === enhanceDownBp(card.level, odds));
    // 화면이 본 값(단계 · 실패 수 · 게이지 · 비용 · 성공 · 실패 확률)이 지금과 다르면 판정하지 않는다.
    if (
      input.level !== card.level ||
      input.fails !== card.fails ||
      (input.gauge !== undefined && input.gauge !== gauge) ||
      (input.cost !== cost && input.cost !== listCost) ||
      !seenOdds(input.rateBp, input.downBp)
    )
      throw stale();
    // 잔액 행이 없거나 모자라면 batch 전에 막는다(batch도 잔액을 다시 본다).
    if (snap.balance < cost) throw fundsShort();
    // 팀 행은 한 번만 읽어 컵 · 리그 잠금 · OVR 계산에 함께 쓴다.
    const season = teamSeasonAt(now);
    const [team] = season === null ? [] : await myTeamIn(db, me.id, season);
    const lineups = season === null ? null : await lineupsWith(db, careerId, team);
    // T-11-655 추첨 뒤에는 성공했을 때의 컵 명단 OVR이 구간 상한 안이어야 한다(컵 명단 프리셋이 없으면 팀 명단이 컵 명단).
    await checkCupEnhance(db, me.id, careerId, season, now, team, () => {
      if (!lineups || season === null) return null;
      if (lineups.cup ? !lineups.inCup : !lineups.inTeam) return null;
      const after = teamOvrAfter(lineups, me.id, careerId, season, card.level + 1);
      return lineups.cup ? (after.cupOvr ?? null) : after.ovr;
    });

    const r = roll();
    const out = enhanceOutcomeGauge(card.level, card.fails, gauge, r, odds);
    const teamChange =
      lineups && season !== null && out.to !== card.level
        ? teamOvrAfter(lineups, me.id, careerId, season, out.to)
        : undefined;
    let res: Awaited<ReturnType<typeof attemptEnhance>>;
    try {
      res = await attemptEnhance(db, {
        id: newId('enh'),
        profileId: me.id,
        careerId,
        requestKey,
        from: card.level,
        fails: card.fails,
        gauge: card.gauge,
        nextGauge: out.gauge,
        miss: card.miss,
        nextMiss: rules.gauge || out.success ? 0 : card.miss,
        to: out.to,
        nextFails: out.fails,
        success: out.success,
        rateBp,
        downBp,
        roll: r,
        cost,
        now,
        ...(teamChange ? { team: teamChange } : {}),
      });
    } catch (e) {
      // 같은 구단주가 동시에 영입 · 구매를 해 잔액이 모자라게 되면 CHECK 위반으로 batch 전체가 되돌아간다.
      if (isFundsCheck(e)) throw fundsShort();
      throw e;
    }
    if (!res.won) {
      // 같은 키의 요청이 동시에 먼저 끝났으면 그 결과를, 아니면(다른 기기에서 강화 · 판매 등록 · 자금 사용) 다시 확인을 돌려준다.
      const raced = await enhanceByRequestKey(db, me.id, requestKey);
      if (!raced || raced.careerId !== careerId) throw stale();
      const after = await enhanceSnapshot(db, me.id, careerId);
      return ok(
        c,
        EnhanceResponseSchema,
        {
          success: !!raced.success,
          from: raced.from,
          to: raced.to,
          cost: raced.cost,
          balance: after.balance,
          card: after.card ? stateOf(after.card, rules) : stateOf(card, rules),
        },
        200,
        NO_STORE,
      );
    }
    // 팀 OVR이 바뀌었으면 팀 저장과 같은 공개 목록 캐시를 지운다.
    if (teamChange && season !== null) purgeEdge(c, STALE.teamSaved(season));
    const titles = await enhanceTitlesAfter(db, me.id, now);
    return ok(
      c,
      EnhanceResponseSchema,
      {
        success: out.success,
        from: card.level,
        to: out.to,
        cost,
        balance: res.balance,
        card: stateOf(
          { level: out.to, fails: out.fails, tier: card.tier, gauge: out.gauge, miss: 0 },
          rules,
        ),
        ...(out.sure ? { sure: true as const } : {}),
        ...(titles.length ? { titles } : {}),
      },
      200,
      NO_STORE,
    );
  });

  /**
   * T-11-679 자동 강화. 목표 단계 · 쓸 금액 상한(budget) 안에서 서버가 연달아 판정하고 D1 batch 하나로 쓴다(시도마다 요청을
   * 보내지 않아 읽기 · 요청이 시도 수만큼 늘지 않는다). 한 요청은 ENHANCE_AUTO_CHUNK번까지 굴리고 'more'로 멈추면 화면이 남은
   * 예산으로 이어서 보낸다. 판정 · 확인은 강화 한 번과 같고, 컵 구간 상한은 단계마다 잰다.
   */
  app.post('/v1/cards/:careerId/enhance/auto', requireProfile, async (c) => {
    const me = await requireOwner(c);
    const db = getDb(c);
    const careerId = parseWithAppError(CareerIdParamSchema, c.req.param('careerId'));
    const requestKey = requestKeyOf(c, AUTO_REQUEST_KEY);
    const input = readBody(c, EnhanceAutoBodySchema);
    const now = nowIso();
    const [snap, { rules }, done] = await Promise.all([
      enhanceSnapshot(db, me.id, careerId),
      enhanceRulesFor(db, me.id, now),
      enhanceAutoByRequestKey(db, me.id, requestKey),
    ]);
    const card = snap.card;
    if (!card || card.ownerId !== me.id) throw cardMissing();
    /** 끝난 상태에서 왜 멈췄는가(재시도 응답도 같은 식으로 다시 센다). */
    const stopAt = (level: number, spent: number, balance: number, n: number): EnhanceAutoStop => {
      if (level >= input.target) return 'target';
      const next = enhanceCost(level, rules) ?? Infinity;
      if (spent + next > input.budget) return 'budget';
      if (balance < next) return 'funds';
      return n >= ENHANCE_AUTO_CHUNK ? 'more' : 'cup';
    };
    // 같은 요청을 다시 보냈다(응답을 받지 못한 재시도) — 이미 끝난 결과를 그대로 돌려준다.
    if (done.length) {
      if (done.some((d) => d.careerId !== careerId)) throw stale();
      const spent = done.reduce((t, d) => t + d.cost, 0);
      return ok(
        c,
        EnhanceAutoResponseSchema,
        {
          tries: done.map((d) => ({ success: !!d.success, from: d.from, to: d.to, cost: d.cost })),
          spent,
          balance: snap.balance,
          card: stateOf(card, rules),
          stop: stopAt(card.level, spent, snap.balance, done.length),
        },
        200,
        NO_STORE,
      );
    }
    checkEnhanceable(card, rules);
    const startGauge = gaugeNow(card, rules);
    if (
      input.level !== card.level ||
      input.fails !== card.fails ||
      (input.gauge !== undefined && input.gauge !== startGauge)
    )
      throw stale();
    if (input.target <= card.level)
      throw conflictError('target must be above the current level', 'ENHANCE_AUTO_TARGET');
    const firstCost = enhanceCost(card.level, rules)!;
    if (snap.balance < firstCost) throw fundsShort();
    if (input.budget < firstCost)
      throw conflictError('budget is below one attempt', 'ENHANCE_AUTO_BUDGET');
    const season = teamSeasonAt(now);
    const [team] = season === null ? [] : await myTeamIn(db, me.id, season);
    const lineups = season === null ? null : await lineupsWith(db, careerId, team);
    const guard = await cupEnhanceGuard(db, me.id, careerId, season, now, team);
    // 이 단계로 올라가면 컵 명단 OVR이 구간 상한을 넘는가(이번 시즌 컵 명단에 든 카드만 잰다, 단계마다 한 번만 계산).
    const capMemo = new Map<number, boolean>();
    const overCap = (level: number) => {
      if (!guard.capped || !lineups || season === null) return false;
      if (lineups.cup ? !lineups.inCup : !lineups.inTeam) return false;
      if (!capMemo.has(level)) {
        const after = teamOvrAfter(lineups, me.id, careerId, season, level);
        const ovr = lineups.cup ? after.cupOvr : after.ovr;
        capMemo.set(level, ovr !== null && ovr !== undefined && guard.exceeds(ovr));
      }
      return capMemo.get(level)!;
    };
    const odds = enhanceTierRules(rules, card.tier);
    const rows: EnhanceAutoRow[] = [];
    let level = card.level;
    let fails = card.fails;
    let gauge = startGauge;
    const sures: boolean[] = [];
    let spent = 0;
    let stop: EnhanceAutoStop = 'more';
    while (rows.length < ENHANCE_AUTO_CHUNK) {
      const cost = enhanceCost(level, rules);
      if (level >= input.target || cost === null) {
        stop = 'target';
        break;
      }
      if (spent + cost > input.budget) {
        stop = 'budget';
        break;
      }
      if (snap.balance - spent < cost) {
        stop = 'funds';
        break;
      }
      if (overCap(level + 1)) {
        stop = 'cup';
        break;
      }
      const r = roll();
      const shown = enhanceOddsBp(level, gauge, odds);
      const out = enhanceOutcomeGauge(level, fails, gauge, r, odds);
      rows.push({
        from: level,
        to: out.to,
        fails,
        success: out.success,
        rateBp: shown.rateBp,
        downBp: shown.downBp,
        roll: r,
        cost,
      });
      sures.push(out.sure);
      spent += cost;
      level = out.to;
      fails = out.fails;
      gauge = out.gauge;
    }
    if (rows.length === ENHANCE_AUTO_CHUNK)
      stop = stopAt(level, spent, snap.balance - spent, rows.length);
    // 첫 시도부터 컵 상한에 걸리면 강화 한 번과 같은 409로 알린다.
    if (!rows.length) {
      if (stop === 'cup' && lineups && season !== null) {
        const after = teamOvrAfter(lineups, me.id, careerId, season, card.level + 1);
        guard.check((lineups.cup ? after.cupOvr : after.ovr) ?? 0);
      }
      throw stale();
    }
    const teamChange =
      lineups && season !== null && level !== card.level
        ? teamOvrAfter(lineups, me.id, careerId, season, level)
        : undefined;
    let res: Awaited<ReturnType<typeof attemptEnhanceAuto>>;
    try {
      res = await attemptEnhanceAuto(db, {
        ids: rows.map(() => newId('enh')),
        profileId: me.id,
        careerId,
        requestKey,
        rows,
        nextFails: fails,
        gauge: card.gauge,
        nextGauge: gauge,
        miss: card.miss,
        nextMiss: rules.gauge || rows.some((x) => x.success) ? 0 : card.miss,
        now,
        ...(teamChange ? { team: teamChange } : {}),
      });
    } catch (e) {
      if (isFundsCheck(e)) throw fundsShort();
      throw e;
    }
    if (!res.won) {
      // 같은 키의 요청이 동시에 먼저 끝났으면 그 결과를, 아니면(다른 기기에서 강화 · 판매 등록 · 자금 사용) 다시 확인을 돌려준다.
      const raced = await enhanceAutoByRequestKey(db, me.id, requestKey);
      if (!raced.length || raced.some((d) => d.careerId !== careerId)) throw stale();
      const after = await enhanceSnapshot(db, me.id, careerId);
      const s2 = raced.reduce((t, d) => t + d.cost, 0);
      const st = after.card ? stateOf(after.card, rules) : stateOf(card, rules);
      return ok(
        c,
        EnhanceAutoResponseSchema,
        {
          tries: raced.map((d) => ({ success: !!d.success, from: d.from, to: d.to, cost: d.cost })),
          spent: s2,
          balance: after.balance,
          card: st,
          stop: stopAt(st.level, s2, after.balance, raced.length),
        },
        200,
        NO_STORE,
      );
    }
    if (teamChange && season !== null) purgeEdge(c, STALE.teamSaved(season));
    const titles = await enhanceTitlesAfter(db, me.id, now);
    return ok(
      c,
      EnhanceAutoResponseSchema,
      {
        tries: rows.map((r, i) => ({
          success: r.success,
          from: r.from,
          to: r.to,
          cost: r.cost,
          ...(sures[i] ? { sure: true as const } : {}),
        })),
        spent,
        balance: res.balance,
        card: stateOf({ level, fails, tier: card.tier, gauge, miss: 0 }, rules),
        stop,
        ...(titles.length ? { titles } : {}),
      },
      200,
      NO_STORE,
    );
  });
}
