import {
  CareerIdParamSchema,
  FocusStartBodySchema,
  FocusStopBodySchema,
  FocusStopResponseSchema,
  FocusTryBodySchema,
  FocusTryResponseSchema,
  type FocusStartBody,
  type FocusTryBody,
} from '@offside/contracts';
import {
  FOCUS_KINDS,
  focusApply,
  focusFreshRun,
  focusKindOf,
  focusNext,
  focusTopTo,
} from '@offside/contracts/focus-training';
import { teamSeasonAt } from '@offside/contracts/service-seasons';
import type { Context, Hono } from 'hono';
import { cupKo } from '../cupText.js';
import { newId } from '../db/ids.js';
import { enhanceRulesFor, enhanceSnapshot, type FocusMode } from '../db/repos/cardEnhance.js';
import {
  attemptFocus,
  focusByRequestKey,
  focusEndOf,
  focusRunLive,
  stopFocusRun,
} from '../db/repos/focusTraining.js';
import { enhanceTitlesAfter } from '../db/repos/ownerTitles.js';
import { myTeamIn } from '../db/repos/ownerTeams.js';
import { purgeEdge } from '../edgeCache.js';
import { STALE } from '../edgeKeys.js';
import { getDb, type AppEnv } from '../env.js';
import { parseWithAppError } from '../errors.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { requireProfile } from '../middleware/requireProfile.js';
import { checkCupEnhance } from '../team/competitionLineup.js';
import { focusCardOf, focusStateOf } from '../team/focusState.js';
import {
  cardMissing,
  checkEnhanceable,
  lineupsWith,
  requestKeyOf,
  roll,
  teamOvrAfter,
} from './cardEnhance.js';
import {
  conflictError,
  fundsShort,
  isFundsCheck,
  NO_STORE,
  nowIso,
  ok,
  readBody,
} from './shared.js';

// T-11-1001 집중 훈련(시즌 3 카드 강화의 새 방식). 조회 · 이어 하기는 GET /v1/cards/:careerId/enhance(cardEnhance.ts)의 focus다.
// 첫 시도가 곧 훈련 시작이라 돈을 쓰지 않은 빈 훈련이 카드를 묶는 일이 없다. 판정은 여기서만 하고, 화면이 본 단계 · 집중력 · 남은
// 집중 · 횟수 · 차례 · 비용 · 확률 가운데 하나라도 지금과 다르면 판정하지 않는다. 같은 Idempotency-Key는 한 번만 판정한다.

const stale = () => conflictError(cupKo('focusStale'), 'FOCUS_STALE');
const closed = () => conflictError(cupKo('focusClosed'), 'FOCUS_CLOSED');

type Input = { start: FocusStartBody } | { again: FocusTryBody };

async function strike(c: Context<AppEnv>, read: () => Input) {
  const me = await requireOwner(c);
  const db = getDb(c);
  const careerId = parseWithAppError(CareerIdParamSchema, c.req.param('careerId'));
  const requestKey = requestKeyOf(c);
  const input = read();
  const now = nowIso();
  const [snap, { rules, focus: mode }, done] = await Promise.all([
    enhanceSnapshot(db, me.id, careerId),
    enhanceRulesFor(db, me.id, now),
    focusByRequestKey(db, me.id, requestKey),
  ]);
  const card = snap.card;
  if (!card || card.ownerId !== me.id) throw cardMissing();

  /** 이미 끝난 시도의 결과를 지금 상태와 함께 돌려준다(응답을 받지 못한 재시도). */
  const replay = (d: NonNullable<typeof done>, s: typeof snap, m: FocusMode) => {
    if (d.careerId !== careerId || !d.kind || !s.card) throw stale();
    return ok(
      c,
      FocusTryResponseSchema,
      {
        kind: d.kind,
        from: d.from,
        to: d.to,
        sure: !!d.sure,
        zone: !!d.zone,
        cost: d.cost,
        end: focusEndOf(d.kind, d.to, d.runTry ?? 1),
        balance: s.balance,
        focus: focusStateOf(s.card, m, now),
      },
      200,
      NO_STORE,
    );
  };
  // 돈을 낸 시도의 결과는 그사이 새 방식을 껐어도 돌려준다(상태는 닫힌 것으로 보인다).
  if (done && (mode || done.kind))
    return replay(done, snap, mode ?? { open: false, gaugeMax: rules.gauge?.max ?? 0, rules });
  if (!mode) throw closed();
  checkEnhanceable(card, mode);

  const live = focusRunLive(card.run, card, now) ? card.run : null;
  const body = 'start' in input ? input.start : input.again;
  // 시작은 진행 중 훈련이 없을 때만, 이어 치기는 화면이 본 그 훈련의 그 차례일 때만.
  if (
    'start' in input ? live : live?.runId !== input.again.runId || live.tries !== input.again.tries
  )
    throw stale();
  const coach = 'start' in input ? input.start.coach : live!.coach;
  const run = live
    ? { start: live.start, level: live.level, stack: live.stack, tries: live.tries }
    : focusFreshRun(card.level);
  const kept = focusCardOf(card, mode);
  const next = focusNext(coach, card.tier, run, kept, mode.rules);
  if (
    !next ||
    body.level !== card.level ||
    body.focus !== kept.focus ||
    body.zone !== kept.zone ||
    body.miss !== kept.miss ||
    body.cost !== next.cost ||
    FOCUS_KINDS.some((k) => body.odds[k] !== next.odds[k])
  )
    throw stale();
  if (snap.balance < next.cost) throw fundsShort();

  const season = teamSeasonAt(now);
  const [team] = season === null ? [] : await myTeamIn(db, me.id, season);
  const lineups = season === null ? null : await lineupsWith(db, careerId, team);
  // 추첨 뒤 컵 구간 상한은 이번 시도로 닿을 수 있는 가장 높은 단계(대성공이면 +2)로 잰다.
  await checkCupEnhance(db, me.id, careerId, season, now, team, () => {
    if (!lineups || season === null) return null;
    if (lineups.cup ? !lineups.inCup : !lineups.inTeam) return null;
    const after = teamOvrAfter(lineups, me.id, careerId, season, focusTopTo(card.level, next.odds));
    return lineups.cup ? (after.cupOvr ?? null) : after.ovr;
  });

  const r = roll();
  const kind = focusKindOf(next.odds, r);
  const out = focusApply(coach, run, kept, kind);
  const teamChange =
    lineups && season !== null && out.run.level !== card.level
      ? teamOvrAfter(lineups, me.id, careerId, season, out.run.level)
      : undefined;
  const runId = live?.runId ?? newId('frn');
  let res: Awaited<ReturnType<typeof attemptFocus>>;
  try {
    res = await attemptFocus(db, {
      id: newId('enh'),
      profileId: me.id,
      careerId,
      requestKey,
      runId,
      coach,
      before: run,
      after: out.run,
      over: out.end !== null,
      stored: { focus: card.focus, zone: card.zone, miss: card.miss, gauge: card.gauge },
      miss: kept.miss,
      next: out.card,
      kind,
      rateBp: next.odds.great + next.odds.up,
      greatBp: next.odds.great,
      downBp: next.odds.down,
      sure: next.sure,
      zone: next.zone,
      roll: r,
      cost: next.cost,
      now,
      ...(teamChange ? { team: teamChange } : {}),
    });
  } catch (e) {
    if (isFundsCheck(e)) throw fundsShort();
    throw e;
  }
  if (!res.won) {
    // 같은 키가 동시에 먼저 끝났으면 그 결과를, 아니면(다른 기기에서 시도 · 판매 등록 · 자금 사용) 다시 확인을 돌려준다.
    const raced = await focusByRequestKey(db, me.id, requestKey);
    if (!raced) throw stale();
    return replay(raced, await enhanceSnapshot(db, me.id, careerId), mode);
  }
  if (teamChange && season !== null) purgeEdge(c, STALE.teamSaved(season));
  // 칭호는 그 구단주의 강화 기록 전체를 세므로 시도마다가 아니라 훈련이 끝날 때만 본다(멈추면 stop이 본다).
  const titles = out.end ? await enhanceTitlesAfter(db, me.id, now) : [];
  return ok(
    c,
    FocusTryResponseSchema,
    {
      kind,
      from: card.level,
      to: out.run.level,
      sure: next.sure,
      zone: next.zone,
      cost: next.cost,
      end: out.end,
      balance: res.balance,
      focus: focusStateOf(
        {
          ...card,
          level: out.run.level,
          ...out.card,
          gauge: 0,
          run: {
            ...out.run,
            runId,
            profileId: me.id,
            coach,
            over: out.end !== null,
            updatedAt: now,
          },
        },
        mode,
        now,
      ),
      ...(titles.length ? { titles } : {}),
    },
    200,
    NO_STORE,
  );
}

export function registerFocusTrainingRoutes(app: Hono<AppEnv>): void {
  app.post('/v1/cards/:careerId/focus/start', requireProfile, (c) =>
    strike(c, () => ({ start: readBody(c, FocusStartBodySchema) })),
  );
  app.post('/v1/cards/:careerId/focus/try', requireProfile, (c) =>
    strike(c, () => ({ again: readBody(c, FocusTryBodySchema) })),
  );

  // 멈추기. 단계는 이미 카드에 적혀 있어 훈련만 닫는다. 이미 끝난 훈련이면 지금 상태만 돌려준다(자연 멱등). 강화를 쉬는 중에도 된다.
  app.post('/v1/cards/:careerId/focus/stop', requireProfile, async (c) => {
    const me = await requireOwner(c);
    const db = getDb(c);
    const careerId = parseWithAppError(CareerIdParamSchema, c.req.param('careerId'));
    const input = readBody(c, FocusStopBodySchema);
    const now = nowIso();
    const { focus: mode } = await enhanceRulesFor(db, me.id, now);
    if (!mode) throw closed();
    const stopped = await stopFocusRun(db, { careerId, runId: input.runId, profileId: me.id });
    const snap = await enhanceSnapshot(db, me.id, careerId);
    if (!snap.card || snap.card.ownerId !== me.id) throw cardMissing();
    const titles = stopped ? await enhanceTitlesAfter(db, me.id, now) : [];
    return ok(
      c,
      FocusStopResponseSchema,
      {
        balance: snap.balance,
        focus: focusStateOf(snap.card, mode, now),
        ...(titles.length ? { titles } : {}),
      },
      200,
      NO_STORE,
    );
  });
}
