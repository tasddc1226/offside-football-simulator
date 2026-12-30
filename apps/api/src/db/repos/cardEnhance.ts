import { resolveBalance } from '@offside/contracts';
import { eq, sql } from 'drizzle-orm';
import {
  enhanceGaugeOf,
  enhanceTierOf,
  rookieEnhanceOf,
  type EnhanceRules,
  type EnhanceTier,
} from '@offside/contracts/card-enhance';
import { focusGaugeFromMiss, focusMissFromGauge } from '@offside/contracts/focus-training';
import type { Db } from '../client.js';
import { ownerTeams } from '../schema.js';
import type { FocusRunRow } from './focusTraining.js';
import { activeBalanceQuery, balanceVersionOf, getActiveBalance } from './balance.js';

// T-11-373 카드 강화(docs/tracking/card-enhance-plan.md). 판정은 서버가 하고, 한 번의 시도는 D1 batch 하나다. 첫 문장의 조건부
// INSERT(카드 단계 · 실패 수가 라우트가 본 그대로이고, 같은 멱등 키가 없고, 잔액이 넉넉할 때만)가
// "이번 요청이 이겼는가"의 표식이고, 자금 · 카드 갱신은 그 행이 있을 때만 한다.

/** 운영 도구 밸런스 설정의 강화 수치(활성 버전, 없으면 기본값). */
export async function enhanceRules(db: Db): Promise<EnhanceRules> {
  const b = resolveBalance((await getActiveBalance(db))?.values);
  const gauge = enhanceGaugeOf(b.enhanceGaugeFrom, b.enhanceGaugeStep, b.enhanceGaugeMax);
  return {
    open: b.enhanceOpen >= 1,
    costScale: b.enhanceCostScale,
    rateScale: b.enhanceRateScale,
    ...(gauge ? { gauge } : {}),
  };
}

/** T-11-1001 새 방식(집중 훈련)이 켜졌을 때의 수치. open은 밸런스 enhanceOpen이다. */
export type FocusMode = {
  open: boolean;
  /** 옛 게이지를 횟수로 옮길 때 쓰는 최대치(밸런스 enhanceGaugeMax). */
  gaugeMax: number;
  rules: Pick<EnhanceRules, 'costScale' | 'rookie'>;
};

/**
 * T-11-864c 그 구단주의 강화 수치. 첫 팀(owner_teams 가장 이른 created_at, (구단주, 시즌) 유니크 인덱스로 찾는다)을 만든 뒤
 * rookieEnhanceDays일 안이면 새 구단주 할인(rookie)을 넣는다. 비용은 늘 이 값으로 서버가 센다(화면이 보낸 값을 믿지 않는다).
 * T-11-1001 새 방식이 켜졌으면 focus가 있고, 지금 방식은 쉬는 중(open false)으로 돌려준다(옛 주소가 판정하지 않는다).
 */
export async function enhanceRulesFor(
  db: Db,
  profileId: string,
  now: string,
): Promise<{ rules: EnhanceRules; focus: FocusMode | null }> {
  const [bal, first] = await db.batch([
    activeBalanceQuery(db),
    db
      .select({ at: sql<string | null>`min(${ownerTeams.createdAt})` })
      .from(ownerTeams)
      .where(eq(ownerTeams.profileId, profileId)),
  ]);
  const b = resolveBalance(bal[0] && balanceVersionOf(bal[0]).values);
  const rookie = rookieEnhanceOf(first[0]?.at, b.rookieEnhanceDays, b.rookieEnhanceScale, now);
  // T-11-939 강화 게이지(Step · Max가 0이면 없음 — 그러면 판정 · 응답이 게이지 이전과 같다).
  const gauge = enhanceGaugeOf(b.enhanceGaugeFrom, b.enhanceGaugeStep, b.enhanceGaugeMax);
  const open = b.enhanceOpen >= 1;
  const focusOn = b.focusTraining >= 1;
  const costs = { costScale: b.enhanceCostScale, ...(rookie ? { rookie } : {}) };
  return {
    rules: {
      open: open && !focusOn,
      ...costs,
      rateScale: b.enhanceRateScale,
      ...(gauge ? { gauge } : {}),
    },
    focus: focusOn ? { open, gaugeMax: b.enhanceGaugeMax, rules: costs } : null,
  };
}

export type EnhanceCardRow = {
  ownerId: string;
  manager: boolean;
  cardValue: number | null;
  level: number;
  fails: number;
  /** T-11-939 강화 게이지(꺼져 있으면 쌓이지 않아 그대로다). */
  gauge: number;
  tier: EnhanceTier;
  listed: boolean;
  /** T-11-1001 집중 훈련: 집중력 · 남은 집중 · 연속으로 못 오른 횟수와 그 카드의 마지막 훈련. */
  focus: number;
  zone: number;
  miss: number;
  run: FocusRunRow | null;
};

/**
 * T-11-1001 게이지와 횟수를 서로 옮겨 읽는다. DB에는 칠 때만 옮긴 값을 쓰고 원래 쪽을 0으로 비우므로(attemptFocus · attemptEnhance)
 * 여러 번 읽어도 두 번 옮겨지지 않는다. 가득 찬 쪽은 어느 방향으로도 확정 성공이 남는다.
 */
export const missNow = (c: Pick<EnhanceCardRow, 'level' | 'gauge' | 'miss'>, gaugeMax: number) =>
  Math.max(c.miss, focusMissFromGauge(c.level, c.gauge, gaugeMax));
export const gaugeNow = (
  c: Pick<EnhanceCardRow, 'level' | 'gauge' | 'miss'>,
  rules: Pick<EnhanceRules, 'gauge'>,
) =>
  rules.gauge && c.miss > 0
    ? Math.max(c.gauge, focusGaugeFromMiss(c.level, c.miss, rules.gauge.max))
    : c.gauge;

/** 카드 하나의 강화 상태와 구단 자금 잔액(한 번에). 카드가 없으면 card = null. */
export async function enhanceSnapshot(db: Db, profileId: string, careerId: string) {
  const row = await db.$client
    .prepare(
      `SELECT (SELECT balance FROM owner_funds WHERE profile_id = ?1) AS balance,
              k.owner_id AS ownerId, k.manager AS manager, k.card_value AS cardValue,
              k.enhance AS level, k.enhance_fails AS fails, k.enhance_gauge AS gauge, k.peak AS peak,
              EXISTS (SELECT 1 FROM market_listings WHERE career_id = ?2 AND status = 'open') AS listed,
              k.ft_focus AS focus, k.ft_zone AS zone, k.ft_miss AS miss,
              f.run_id AS runId, f.profile_id AS runProfile, f.coach, f.start_level AS start, f.level AS runLevel, f.stack,
              f.tries, f.over, f.updated_at AS runAt
         FROM (SELECT 1) LEFT JOIN cards k ON k.career_id = ?2 LEFT JOIN focus_runs f ON f.career_id = ?2`,
    )
    .bind(profileId, careerId)
    .first<{
      balance: number | null;
      ownerId: string | null;
      manager: number | null;
      cardValue: number | null;
      level: number | null;
      fails: number | null;
      gauge: number | null;
      peak: number | null;
      listed: number;
      focus: number | null;
      zone: number | null;
      miss: number | null;
      runId: string | null;
      runProfile: string;
      coach: FocusRunRow['coach'];
      start: number;
      runLevel: number;
      stack: number;
      tries: number;
      over: number;
      runAt: string;
    }>();
  const card: EnhanceCardRow | null =
    row && row.ownerId !== null && row.level !== null
      ? {
          ownerId: row.ownerId,
          manager: !!row.manager,
          cardValue: row.cardValue,
          level: row.level,
          fails: row.fails ?? 0,
          gauge: row.gauge ?? 0,
          tier: enhanceTierOf(row.peak),
          listed: !!row.listed,
          focus: row.focus ?? 0,
          zone: row.zone ?? 0,
          miss: row.miss ?? 0,
          run: row.runId
            ? {
                runId: row.runId,
                profileId: row.runProfile,
                coach: row.coach,
                start: row.start,
                level: row.runLevel,
                stack: row.stack,
                tries: row.tries,
                over: !!row.over,
                updatedAt: row.runAt,
              }
            : null,
        }
      : null;
  return { balance: row?.balance ?? 0, card };
}

/** 같은 멱등 키로 이미 끝난 시도(재시도 응답을 그대로 돌려준다). */
export async function enhanceByRequestKey(db: Db, profileId: string, requestKey: string) {
  return db.$client
    .prepare(
      `SELECT career_id AS careerId, from_level AS "from", to_level AS "to", fails, success, cost
         FROM card_enhance_log WHERE profile_id = ? AND request_key = ?`,
    )
    .bind(profileId, requestKey)
    .first<{
      careerId: string;
      from: number;
      to: number;
      fails: number;
      success: number;
      cost: number;
    }>();
}

/** 강화로 바뀌는 팀 OVR · 컵 명단 OVR. 그 사이 편성을 저장했으면(저장이 OVR을 다시 잰다) 건드리지 않는다. */
export type EnhanceTeamChange = {
  id: string;
  slotsJson: string;
  presetsJsonBefore: string | null;
  ovr: number;
  cupOvr: number | null;
  presetsJson: string | null;
};

/**
 * 강화 한 번. 1) 카드가 라우트가 본 단계 · 실패 수 그대로(내 카드 · 감독 아님 · 기준가 있음 · 열린 등록 없음)이고, 같은 멱등 키가 없고, 잔액이 비용 이상일 때만 기록을 넣고 2) 그 행이 있으면 자금을 빼고 3) 카드
 * 단계 · 실패 수를 바꾼다. won = 1이 들어갔는가.
 */
export async function attemptEnhance(
  db: Db,
  a: {
    id: string;
    profileId: string;
    careerId: string;
    requestKey: string;
    from: number;
    fails: number;
    /** T-11-939 라우트가 본 게이지와 시도 뒤 게이지(꺼져 있으면 둘 다 지금 값). */
    gauge: number;
    nextGauge: number;
    /** T-11-1001 DB에 적힌 집중 훈련 횟수와 시도 뒤 값(게이지로 옮겼으면 0). 새 방식을 켠 적이 없으면 둘 다 0. */
    miss: number;
    nextMiss: number;
    to: number;
    nextFails: number;
    success: boolean;
    rateBp: number;
    downBp: number;
    roll: number;
    cost: number;
    now: string;
    team?: EnhanceTeamChange;
  },
): Promise<{ won: boolean; balance: number }> {
  const d1 = db.$client;
  const won = `EXISTS (SELECT 1 FROM card_enhance_log WHERE id = ?)`;
  const results = await d1.batch([
    d1
      .prepare(
        `INSERT INTO card_enhance_log
           (id, profile_id, career_id, request_key, from_level, to_level, fails, success, rate_bp, down_bp, roll, cost, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13
         WHERE EXISTS (SELECT 1 FROM cards k
                        WHERE k.career_id = ?3 AND k.owner_id = ?2 AND k.manager = 0 AND k.card_value IS NOT NULL
                          AND k.enhance = ?5 AND k.enhance_fails = ?7 AND k.enhance_gauge = ?14 AND k.ft_miss = ?15)
           AND NOT EXISTS (SELECT 1 FROM market_listings WHERE career_id = ?3 AND status = 'open')
           AND NOT EXISTS (SELECT 1 FROM card_enhance_log WHERE profile_id = ?2 AND request_key = ?4)
           AND coalesce((SELECT balance FROM owner_funds WHERE profile_id = ?2), 0) >= ?12`,
      )
      .bind(
        a.id,
        a.profileId,
        a.careerId,
        a.requestKey,
        a.from,
        a.to,
        a.fails,
        a.success ? 1 : 0,
        a.rateBp,
        a.downBp,
        a.roll,
        a.cost,
        a.now,
        a.gauge,
        a.miss,
      ),
    d1
      .prepare(
        `UPDATE owner_funds SET balance = balance - ?, updated_at = ? WHERE profile_id = ? AND ${won}`,
      )
      .bind(a.cost, a.now, a.profileId, a.id),
    // T-11-660 자금 거래 기록(같은 조건, 차감 직후 잔액).
    d1
      .prepare(
        `INSERT INTO owner_fund_ledger (profile_id, kind, delta, balance, ref, created_at)
         SELECT ?, 'enhance', -?, (SELECT balance FROM owner_funds WHERE profile_id = ?), ?, ? WHERE ${won}`,
      )
      .bind(a.profileId, a.cost, a.profileId, a.careerId, a.now, a.id),
    d1
      .prepare(
        `UPDATE cards SET enhance = ?, enhance_fails = ?, enhance_gauge = ?, ft_miss = ?, updated_at = ?
          WHERE career_id = ? AND ${won}`,
      )
      .bind(a.to, a.nextFails, a.nextGauge, a.nextMiss, a.now, a.careerId, a.id),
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

/**
 * 시즌 업적 재료: 구간(시작 이상 · 끝 미만, 끝 없으면 지금까지) 안의 강화 시도. 카드 단계는 내려가도 기록은 남으므로 로그로 센다.
 * card_enhance_log_profile_idx를 탄다.
 */
export async function enhanceActivityIn(
  db: Db,
  profileId: string,
  from: string,
  until: string | null,
  asOf?: string,
) {
  const row = await db.$client
    .prepare(
      `SELECT count(*) AS tries,
              coalesce(sum(success), 0) AS successes,
              coalesce(sum(to_level < from_level), 0) AS downs,
              coalesce(max(CASE WHEN success = 1 THEN to_level ELSE 0 END), 0) AS best
         FROM card_enhance_log
        WHERE profile_id = ?1 AND created_at >= ?2
          AND (?3 IS NULL OR created_at < ?3) AND (?4 IS NULL OR created_at <= ?4)`,
    )
    .bind(profileId, from, until, asOf ?? null)
    .first<{ tries: number; successes: number; downs: number; best: number }>();
  return {
    tries: row?.tries ?? 0,
    successes: row?.successes ?? 0,
    downs: row?.downs ?? 0,
    best: row?.best ?? 0,
  };
}

/** T-11-679 자동 강화 한 요청의 시도 하나(판정이 끝난 값). */
export type EnhanceAutoRow = {
  from: number;
  to: number;
  fails: number;
  success: boolean;
  rateBp: number;
  downBp: number;
  roll: number;
  cost: number;
};

/** 자동 강화 요청의 기록 키: 첫 시도는 멱등 키 그대로, 이어지는 시도는 `키~차례`. */
export const autoRequestKey = (requestKey: string, i: number) =>
  i === 0 ? requestKey : `${requestKey}~${i}`;

/** 같은 멱등 키로 이미 끝난 자동 강화 요청의 시도들(차례대로). 없으면 빈 배열. card_enhance_log_request_unique 범위를 탄다. */
export async function enhanceAutoByRequestKey(db: Db, profileId: string, requestKey: string) {
  const { results } = await db.$client
    .prepare(
      `SELECT career_id AS careerId, from_level AS "from", to_level AS "to", success, cost
         FROM card_enhance_log
        WHERE profile_id = ?1 AND (request_key = ?2 OR (request_key > ?2 || '~' AND request_key < ?2 || '~~'))
        ORDER BY rowid`,
    )
    .bind(profileId, requestKey)
    .all<{ careerId: string; from: number; to: number; success: number; cost: number }>();
  return results;
}

/**
 * T-11-679 자동 강화 한 요청을 D1 batch 하나로. 첫 시도 기록이 attemptEnhance와 같은 조건(카드가 본 단계 · 실패 수 그대로, 같은
 * 키 없음)에 잔액이 이번 요청에서 쓸 합계 이상일 때만 들어가고, 나머지 기록 · 자금 차감 · 원장 한 줄 · 카드 최종 단계 · 팀 OVR은
 * 그 행이 있을 때만 쓴다. 시도마다 기록 한 줄은 그대로 남긴다(확률 공개 · 이상 기록 점검). 원장은 요청마다 한 줄(합계)이다.
 */
export async function attemptEnhanceAuto(
  db: Db,
  a: {
    ids: string[];
    profileId: string;
    careerId: string;
    requestKey: string;
    rows: EnhanceAutoRow[];
    nextFails: number;
    /** T-11-939 라우트가 본 게이지와 마지막 시도 뒤 게이지. */
    gauge: number;
    nextGauge: number;
    /** T-11-1001 DB에 적힌 집중 훈련 횟수와 시도 뒤 값(게이지로 옮겼으면 0). 새 방식을 켠 적이 없으면 둘 다 0. */
    miss: number;
    nextMiss: number;
    now: string;
    team?: EnhanceTeamChange;
  },
): Promise<{ won: boolean; balance: number }> {
  const d1 = db.$client;
  const [first, ...rest] = a.rows;
  if (!first) throw new Error('attemptEnhanceAuto: no rows');
  const spent = a.rows.reduce((s, r) => s + r.cost, 0);
  const last = a.rows.at(-1)!;
  const firstId = a.ids[0]!;
  const won = `EXISTS (SELECT 1 FROM card_enhance_log WHERE id = ?)`;
  const restJson = JSON.stringify(
    rest.map((r, i) => [
      a.ids[i + 1],
      autoRequestKey(a.requestKey, i + 1),
      r.from,
      r.to,
      r.fails,
      r.success ? 1 : 0,
      r.rateBp,
      r.downBp,
      r.roll,
      r.cost,
    ]),
  );
  const results = await d1.batch([
    d1
      .prepare(
        `INSERT INTO card_enhance_log
           (id, profile_id, career_id, request_key, from_level, to_level, fails, success, rate_bp, down_bp, roll, cost, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13
         WHERE EXISTS (SELECT 1 FROM cards k
                        WHERE k.career_id = ?3 AND k.owner_id = ?2 AND k.manager = 0 AND k.card_value IS NOT NULL
                          AND k.enhance = ?5 AND k.enhance_fails = ?7 AND k.enhance_gauge = ?15 AND k.ft_miss = ?16)
           AND NOT EXISTS (SELECT 1 FROM market_listings WHERE career_id = ?3 AND status = 'open')
           AND NOT EXISTS (SELECT 1 FROM card_enhance_log WHERE profile_id = ?2 AND request_key = ?4)
           AND coalesce((SELECT balance FROM owner_funds WHERE profile_id = ?2), 0) >= ?14`,
      )
      .bind(
        firstId,
        a.profileId,
        a.careerId,
        a.requestKey,
        first.from,
        first.to,
        first.fails,
        first.success ? 1 : 0,
        first.rateBp,
        first.downBp,
        first.roll,
        first.cost,
        a.now,
        spent,
        a.gauge,
        a.miss,
      ),
    ...(rest.length
      ? [
          d1
            .prepare(
              `INSERT INTO card_enhance_log
                 (id, profile_id, career_id, request_key, from_level, to_level, fails, success, rate_bp, down_bp, roll, cost, created_at)
               SELECT json_extract(j.value, '$[0]'), ?1, ?2, json_extract(j.value, '$[1]'), json_extract(j.value, '$[2]'),
                      json_extract(j.value, '$[3]'), json_extract(j.value, '$[4]'), json_extract(j.value, '$[5]'),
                      json_extract(j.value, '$[6]'), json_extract(j.value, '$[7]'), json_extract(j.value, '$[8]'),
                      json_extract(j.value, '$[9]'), ?3
                 FROM json_each(?4) j WHERE ${won}`,
            )
            .bind(a.profileId, a.careerId, a.now, restJson, firstId),
        ]
      : []),
    d1
      .prepare(
        `UPDATE owner_funds SET balance = balance - ?, updated_at = ? WHERE profile_id = ? AND ${won}`,
      )
      .bind(spent, a.now, a.profileId, firstId),
    d1
      .prepare(
        `INSERT INTO owner_fund_ledger (profile_id, kind, delta, balance, ref, created_at)
         SELECT ?, 'enhance', -?, (SELECT balance FROM owner_funds WHERE profile_id = ?), ?, ? WHERE ${won}`,
      )
      .bind(a.profileId, spent, a.profileId, a.careerId, a.now, firstId),
    d1
      .prepare(
        `UPDATE cards SET enhance = ?, enhance_fails = ?, enhance_gauge = ?, ft_miss = ?, updated_at = ?
          WHERE career_id = ? AND ${won}`,
      )
      .bind(last.to, a.nextFails, a.nextGauge, a.nextMiss, a.now, a.careerId, firstId),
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
              firstId,
            ),
        ]
      : []),
    d1.prepare(`SELECT balance FROM owner_funds WHERE profile_id = ?`).bind(a.profileId),
  ]);
  const row = results.at(-1)!.results[0] as { balance: number } | undefined;
  return { won: results[0]!.meta.changes === 1, balance: row?.balance ?? 0 };
}
