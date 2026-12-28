import { focusOnFrom, activeBalanceQuery } from './balance.js';
import {
  FOCUS_RUN_TTL_MS,
  FOCUS_RULES,
  type FocusCard,
  type FocusCoach,
  type FocusEnd,
  type FocusKind,
  type FocusRunState,
} from '@offside/contracts/focus-training';
import { ENHANCE_MAX } from '@offside/contracts/card-enhance';
import type { Db } from '../client.js';
import type { EnhanceTeamChange } from './cardEnhance.js';

// T-11-1001 집중 훈련(시즌 3 카드 강화의 새 방식). 규칙 · 표는 contracts focus-training.ts, 켜는 키는 밸런스 focusTraining.
// 시도 한 번은 지금 강화(attemptEnhance)와 같이 D1 batch 하나다. 첫 문장의 조건부 INSERT가 "이번 요청이 이겼는가"의 표식이고 나머지는
// 그 행이 있을 때만 쓴다. 단계는 칠 때마다 cards.enhance에 바로 적으므로 24시간 뒤 확정 · 멈추기에 따로 옮길 값이 없다.

/** 진행 중 훈련 한 줄(focus_runs). */
export type FocusRunRow = FocusRunState & {
  runId: string;
  profileId: string;
  coach: FocusCoach;
  over: boolean;
  updatedAt: string;
};

/** 이 시각보다 뒤에 친 훈련만 진행 중이다. */
export const focusLiveAfter = (now: string) =>
  new Date(Date.parse(now) - FOCUS_RUN_TTL_MS).toISOString();
export const focusExpiresAt = (run: Pick<FocusRunRow, 'updatedAt'>) =>
  new Date(Date.parse(run.updatedAt) + FOCUS_RUN_TTL_MS).toISOString();

/** 이 카드에서 이어 칠 수 있는 훈련인가(끝나지 않음 · 지금 주인 · 24시간 안 · 단계가 카드와 같음). liveRunSql과 같은 조건이다. */
export const focusRunLive = (
  run: FocusRunRow | null,
  card: { ownerId: string; level: number },
  now: string,
): run is FocusRunRow =>
  !!run &&
  !run.over &&
  run.profileId === card.ownerId &&
  run.level === card.level &&
  run.updatedAt > focusLiveAfter(now);

/**
 * 진행 중 훈련이 있는 카드인가(SQL). `cards` 행이 보이는 문장에서 쓰고, `?` 하나에 focusGuardAfter 값을 묶는다. focus_runs는 카드
 * PK로 한 줄만 읽는다.
 */
export const liveRunSql = (cards = 'cards') =>
  `EXISTS (SELECT 1 FROM focus_runs f WHERE f.career_id = ${cards}.career_id AND f.over = 0
     AND f.profile_id = ${cards}.owner_id AND f.level = ${cards}.enhance AND f.updated_at > ?)`;
/** liveRunSql에 묶을 시각. 새 방식이 꺼져 있으면 어떤 시각보다 뒤인 값이라 남은 훈련 행이 아무것도 막지 않는다. */
export const focusGuardAfter = (on: boolean, now: string) => (on ? focusLiveAfter(now) : '9');

/**
 * 주인이 바뀌는 카드에서 비울 열(SET 조각). 집중력 · 남은 집중은 늘 비우고, 횟수와 옛 게이지는 새 방식이 켜졌을 때만 비운다(지금
 * 방식에서는 게이지가 카드에 남는다). `?` 하나에 켜졌으면 1, 아니면 0을 묶는다.
 */
export const FOCUS_CLEAR = `ft_focus = 0, ft_zone = 0,
  (ft_miss, enhance_gauge, enhance_fails) = (SELECT iif(o.x, 0, ft_miss), iif(o.x, 0, enhance_gauge), iif(o.x, 0, enhance_fails) FROM (SELECT ? AS x) o)`;

/** 새 방식이 켜져 있는가(활성 밸런스 한 번). */
export async function focusOnOf(db: Db): Promise<boolean> {
  const [row] = await activeBalanceQuery(db);
  return focusOnFrom(row);
}

/** 이 카드들 가운데 진행 중 훈련이 있는가. 새 방식이 켜졌을 때만 부른다. */
export async function anyFocusTraining(db: Db, careerIds: readonly string[], now: string) {
  if (!careerIds.length) return false;
  const row = await db.$client
    .prepare(
      `SELECT 1 AS hit FROM cards
        WHERE career_id IN (SELECT value FROM json_each(?)) AND ${liveRunSql()} LIMIT 1`,
    )
    .bind(JSON.stringify(careerIds), focusLiveAfter(now))
    .first();
  return !!row;
}

/** 같은 멱등 키로 이미 끝난 시도. 지금 방식의 시도면 kind가 null이다. */
export async function focusByRequestKey(db: Db, profileId: string, requestKey: string) {
  return db.$client
    .prepare(
      `SELECT career_id AS careerId, from_level AS "from", to_level AS "to", cost, kind, sure, zone, run_try AS runTry
         FROM card_enhance_log WHERE profile_id = ? AND request_key = ?`,
    )
    .bind(profileId, requestKey)
    .first<{
      careerId: string;
      from: number;
      to: number;
      cost: number;
      kind: FocusKind | null;
      sure: number | null;
      zone: number | null;
      runTry: number | null;
    }>();
}

/** 기록 한 줄로 훈련이 끝난 이유를 다시 센다(focusApply의 end와 같다). */
export const focusEndOf = (kind: FocusKind, to: number, tries: number): FocusEnd | null =>
  kind === 'down'
    ? 'down'
    : to >= ENHANCE_MAX
      ? 'max'
      : tries >= FOCUS_RULES.maxTries
        ? 'tries'
        : null;

/**
 * 집중 훈련 시도 한 번. 카드가 라우트가 본 그대로(단계 · 집중력 · 남은 집중 · 횟수 · 옛 게이지)이고, 내 카드 · 감독 아님 · 기준가 있음 ·
 * 열린 판매 등록 없음 · 같은 멱등 키 없음 · 잔액이 비용 이상이며, 시작이면 진행 중 훈련이 없고 이어 치기면 그 훈련의 그 차례일 때만
 * 기록이 들어간다.
 */
export async function attemptFocus(
  db: Db,
  a: {
    id: string;
    profileId: string;
    careerId: string;
    requestKey: string;
    runId: string;
    coach: FocusCoach;
    /** 시도 전 훈련(시작이면 tries 0). */
    before: FocusRunState;
    after: FocusRunState;
    over: boolean;
    /** DB에 적힌 그대로의 값(게이지를 횟수로 읽기 전). */
    stored: FocusCard & { gauge: number };
    /** 시도 때 화면에 보인 횟수(게이지를 옮긴 값)와 시도 뒤 카드 값. */
    miss: number;
    next: FocusCard;
    kind: FocusKind;
    rateBp: number;
    greatBp: number;
    downBp: number;
    sure: boolean;
    zone: boolean;
    roll: number;
    cost: number;
    now: string;
    team?: EnhanceTeamChange;
  },
): Promise<{ won: boolean; balance: number }> {
  const d1 = db.$client;
  const won = `EXISTS (SELECT 1 FROM card_enhance_log WHERE id = ?)`;
  const first = a.before.tries === 0;
  const live = `f.career_id = ?3 AND f.over = 0 AND f.profile_id = ?2 AND f.level = ?5 AND f.updated_at > ?21`;
  const runOk = first
    ? `NOT EXISTS (SELECT 1 FROM focus_runs f WHERE ${live})`
    : `EXISTS (SELECT 1 FROM focus_runs f WHERE ${live} AND f.run_id = ?14 AND f.tries = ?15 - 1)`;
  const up = a.kind === 'great' || a.kind === 'up';
  const results = await d1.batch([
    d1
      .prepare(
        `INSERT INTO card_enhance_log
           (id, profile_id, career_id, request_key, from_level, to_level, fails, success, rate_bp, down_bp, roll, cost, created_at,
            run_id, run_try, coach, kind, great_bp, sure, zone)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20
         WHERE EXISTS (SELECT 1 FROM cards k
                        WHERE k.career_id = ?3 AND k.owner_id = ?2 AND k.manager = 0 AND k.card_value IS NOT NULL
                          AND k.enhance = ?5 AND k.ft_focus = ?22 AND k.ft_zone = ?23 AND k.ft_miss = ?24 AND k.enhance_gauge = ?25)
           AND ${runOk}
           AND NOT EXISTS (SELECT 1 FROM market_listings WHERE career_id = ?3 AND status = 'open')
           AND NOT EXISTS (SELECT 1 FROM card_enhance_log WHERE profile_id = ?2 AND request_key = ?4)
           AND coalesce((SELECT balance FROM owner_funds WHERE profile_id = ?2), 0) >= ?12`,
      )
      .bind(
        a.id,
        a.profileId,
        a.careerId,
        a.requestKey,
        a.before.level,
        a.after.level,
        a.miss,
        up ? 1 : 0,
        a.rateBp,
        a.downBp,
        a.roll,
        a.cost,
        a.now,
        a.runId,
        a.after.tries,
        a.coach,
        a.kind,
        a.greatBp,
        a.sure ? 1 : 0,
        a.zone ? 1 : 0,
        focusLiveAfter(a.now),
        a.stored.focus,
        a.stored.zone,
        a.stored.miss,
        a.stored.gauge,
      ),
    d1
      .prepare(
        `UPDATE owner_funds SET balance = balance - ?, updated_at = ? WHERE profile_id = ? AND ${won}`,
      )
      .bind(a.cost, a.now, a.profileId, a.id),
    d1
      .prepare(
        `INSERT INTO owner_fund_ledger (profile_id, kind, delta, balance, ref, created_at)
         SELECT ?, 'enhance', -?, (SELECT balance FROM owner_funds WHERE profile_id = ?), ?, ? WHERE ${won}`,
      )
      .bind(a.profileId, a.cost, a.profileId, a.careerId, a.now, a.id),
    // 옛 게이지는 횟수로 옮겨 적었으므로 0으로 비운다(두 번 옮기지 않는다). enhance_fails는 되돌렸을 때 지금 방식이 이어 센다.
    d1
      .prepare(
        `UPDATE cards SET enhance = ?, enhance_fails = ?, enhance_gauge = 0, ft_focus = ?, ft_zone = ?, ft_miss = ?, updated_at = ?
          WHERE career_id = ? AND ${won}`,
      )
      .bind(
        a.after.level,
        a.next.miss,
        a.next.focus,
        a.next.zone,
        a.next.miss,
        a.now,
        a.careerId,
        a.id,
      ),
    first
      ? d1
          .prepare(
            `INSERT INTO focus_runs
               (career_id, run_id, profile_id, coach, start_level, level, stack, tries, over, created_at, updated_at)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10 WHERE EXISTS (SELECT 1 FROM card_enhance_log WHERE id = ?11)
             ON CONFLICT (career_id) DO UPDATE SET run_id = excluded.run_id, profile_id = excluded.profile_id,
               coach = excluded.coach, start_level = excluded.start_level, level = excluded.level, stack = excluded.stack,
               tries = excluded.tries, over = excluded.over, created_at = excluded.created_at, updated_at = excluded.updated_at`,
          )
          .bind(
            a.careerId,
            a.runId,
            a.profileId,
            a.coach,
            a.after.start,
            a.after.level,
            a.after.stack,
            a.after.tries,
            a.over ? 1 : 0,
            a.now,
            a.id,
          )
      : d1
          .prepare(
            `UPDATE focus_runs SET level = ?, stack = ?, tries = ?, over = ?, updated_at = ?
              WHERE career_id = ? AND run_id = ? AND ${won}`,
          )
          .bind(
            a.after.level,
            a.after.stack,
            a.after.tries,
            a.over ? 1 : 0,
            a.now,
            a.careerId,
            a.runId,
            a.id,
          ),
    ...(a.team
      ? [
          d1
            .prepare(
              `UPDATE owner_teams SET ovr = ?, cup_ovr = ?, presets_json = ?
                WHERE id = ? AND slots_json = ? AND presets_json IS ? AND ${won}`,
            )
            .bind(
              a.team.ovr,
              a.team.cupOvr,
              a.team.presetsJson,
              a.team.id,
              a.team.slotsJson,
              a.team.presetsJsonBefore,
              a.id,
            ),
        ]
      : []),
    d1.prepare(`SELECT balance FROM owner_funds WHERE profile_id = ?`).bind(a.profileId),
  ]);
  const row = results.at(-1)!.results[0] as { balance: number } | undefined;
  return { won: results[0]!.meta.changes === 1, balance: row?.balance ?? 0 };
}

/** 멈추기. 닫았으면 true(이미 끝난 훈련 · 다른 훈련이면 아무것도 바꾸지 않는다). */
export async function stopFocusRun(
  db: Db,
  r: { careerId: string; runId: string; profileId: string },
): Promise<boolean> {
  const res = await db.$client
    .prepare(
      `UPDATE focus_runs SET over = 1 WHERE career_id = ? AND run_id = ? AND profile_id = ? AND over = 0`,
    )
    .bind(r.careerId, r.runId, r.profileId)
    .run();
  return res.meta.changes === 1;
}
