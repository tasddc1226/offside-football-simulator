import { META_KEY, CURSOR_KEY } from './firstsMutations.js';
export { hideCareerStatements, setMeta } from './firstsMutations.js';
import type { FirstsResponse } from '@offside/contracts';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { blockingReasons, blockingReasonsOf, type SignalTotals } from './automation.js';
import { autoHideCareer } from './automationEnforcement.js';
import { runBatch } from './batch.js';
import { seasonPacksQuery, seasonRowsQuery, withPacked } from './seasonPacks.js';
import {
  appMeta,
  careers,
  careerSeasons,
  firstsRepairs,
  serverFirsts,
  serverRecords,
} from '../schema.js';
import {
  RECORDS,
  evaluateCareer,
  evaluateRecords,
  firstsCatalog,
  type FirstCareer,
} from '../../firsts.js';

// T-10-027 서버 최초 기록 · T-10-056 서버 기록. 시즌·은퇴 업로드 때 그 커리어만 다시 판정해 "더 이른 달성"이면
// 최초 기록 자리를, "더 큰 값"이면 서버 기록 자리를 바꾼다. 처음 배포하거나
// 새 판정 규칙을 도입할 때는 전체 커리어를 다시 훑는다 — 한 요청에 다 읽으면 Workers 무료 플랜 CPU(10ms)를
// 넘으므로 조각으로 나눠 5분 cron이 저장된 위치(app_meta)에서 제한된 수의 조각만 이어서 훑는다.
// 다시 훑기는 더 이른 달성·더 큰 값만 더한다 — 규칙이 늘어날 때는 BACKFILL_VERSION만 올리면 되지만, 규칙을
// 좁히거나 없애면 기존 행이 남으므로 마이그레이션으로 해당 행을 지운 뒤 버전을 올린다.
// T-11-029 기록은 시즌마다 따로 겨룬다 — 커리어는 자기 시즌(service_season, NULL이면 0 = 프리시즌)의 기록만 노린다. 시즌을
// 가르는 마이그레이션(0045)이 기존 행에 시즌을 채웠다 — 개막 전 배포라 시즌 1 선수가 없어 다시 훑지 않는다(버전 그대로).
// T-11-045 은퇴 나이 해금(retirecap)은 시즌 1부터라 개막 전 배포에선 해당 커리어가 없다 — 다시 훑지 않는다(버전 그대로).
export const BACKFILL_VERSION = '2';

/** 한 조각의 판정이 Workers 무료 플랜 CPU 안에 들도록 작게 잡는다(150명이면 판정만 5–16ms였다). */
const RESCAN_CHUNK = 40;
/** 운영 D1에 시즌 조회가 몰리지 않도록 틱별 조각 수도 제한한다. */
const MAX_RESCAN_CHUNKS_PER_TICK = 8;
/** D1 바인딩 변수 한도(100) 아래로 IN 목록을 나눈다. */
const IN_CHUNK = 90;

type Claim = {
  revision: number;
  season: number;
  id: string;
  careerId: string;
  at: string;
  year: number | null;
};
type RecordClaim = Claim & { value: number };

/** 같은 기록은 시각이 더 이른 쪽만 남긴다(동시 업로드·재계산 순서와 상관없이 결과가 같다). */
export function upsertFirst(db: Db, c: Claim) {
  const set = { careerId: c.careerId, achievedAt: c.at, year: c.year };
  const claim = db.insert(serverFirsts)
    .select(sql`SELECT ${c.season}, ${c.id}, id, ${c.at}, ${c.year} FROM careers
      WHERE id = ${c.careerId} AND hidden = 0 AND firsts_revision = ${c.revision}`);
  return claim.onConflictDoUpdate({
    target: [serverFirsts.season, serverFirsts.id],
    set,
    setWhere: sql`excluded.achieved_at < ${serverFirsts.achievedAt}`,
  });
}

/** 서버 기록은 더 큰 값만 자리를 바꾼다(같은 값이면 먼저 세운 쪽이 지킨다). */
export function upsertRecord(db: Db, r: RecordClaim, repair = false) {
  const set = { careerId: r.careerId, value: r.value, achievedAt: r.at, year: r.year };
  const claim = db.insert(serverRecords)
    .select(sql`SELECT ${r.season}, ${r.id}, id, ${r.value}, ${r.at}, ${r.year} FROM careers
      WHERE id = ${r.careerId} AND hidden = 0 AND firsts_revision = ${r.revision}`);
  return claim.onConflictDoUpdate({
    target: [serverRecords.season, serverRecords.id],
    set,
    setWhere: repair
      ? sql`excluded.value > ${serverRecords.value} OR (excluded.value = ${serverRecords.value} AND excluded.achieved_at < ${serverRecords.achievedAt})`
      : sql`excluded.value > ${serverRecords.value}`,
  });
}

const chunks = <T>(xs: T[], n = IN_CHUNK): T[][] =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

const SEASON_FIELDS = [
  'year',
  'age',
  'club',
  'league',
  'apps',
  'goals',
  'assists',
  'cs',
  'caps',
  'rating',
  'ovr',
  'honorsJson',
  'mil',
  'createdAt',
] as const;
type SeasonRow = Pick<
  typeof careerSeasons.$inferSelect,
  'careerId' | (typeof SEASON_FIELDS)[number]
>;

export function honorsOf(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** 판정할 커리어 + 그 커리어가 겨루는 시즌(service_season, NULL이면 0). */
type SeasonCareer = FirstCareer & { season: number; revision: number };

function toCareers(
  cs: {
    id: string;
    legendScore: number | null;
    retiredAt: string | null;
    retireAge: number | null;
    serviceSeason: number | null;
    revision: number;
  }[],
  rows: SeasonRow[],
): SeasonCareer[] {
  const by = new Map<string, SeasonCareer>(
    cs.map(({ serviceSeason, ...c }) => [c.id, { ...c, season: serviceSeason ?? 0, seasons: [] }]),
  );
  for (const r of rows) {
    by.get(r.careerId)?.seasons.push({
      year: r.year,
      age: r.age,
      club: r.club,
      league: r.league,
      apps: r.apps,
      goals: r.goals,
      assists: r.assists,
      cs: r.cs,
      caps: r.caps,
      rating: r.rating,
      ovr: r.ovr,
      honors: honorsOf(r.honorsJson),
      mil: r.mil === 1,
      createdAt: r.createdAt,
    });
  }
  for (const c of by.values()) c.seasons.sort((a, b) => a.year - b.year);
  return [...by.values()];
}

const careerColumns = {
  id: careers.id,
  legendScore: careers.legendScore,
  retiredAt: careers.retiredAt,
  retireAge: careers.retireAge,
  serviceSeason: careers.serviceSeason,
  revision: careers.firstsRevision,
};

/** 여러 커리어를 판정해, 지금 가진 기록보다 나은 것만 쓰는 문장들. */
async function claimStatements(db: Db, list: SeasonCareer[], repair = false) {
  // 기록 자리는 (시즌, 기록 id) — 같은 기록도 시즌마다 따로 겨룬다.
  const key = (season: number, id: string) => `${season}\t${id}`;
  const firsts = new Map<string, Claim>();
  const records = new Map<string, RecordClaim>();
  for (const c of list) {
    for (const g of evaluateCareer(c)) {
      const b = firsts.get(key(c.season, g.id));
      if (!b || g.at < b.at)
        firsts.set(key(c.season, g.id), {
          ...g,
          season: c.season,
          revision: c.revision,
          careerId: c.id,
        });
    }
    for (const r of evaluateRecords(c)) {
      const b = records.get(key(c.season, r.id));
      if (!b || r.value > b.value || (repair && r.value === b.value && r.at < b.at)) {
        records.set(key(c.season, r.id), {
          ...r,
          season: c.season,
          revision: c.revision,
          careerId: c.id,
        });
      }
    }
  }
  if (!firsts.size && !records.size) return [];
  // T-11-268 기본키 (시즌, id)로 찾는다 — id만으로 찾으면 인덱스를 못 타 표 전체(운영 373행)를 매번 훑었다.
  const wanted = new Map<number, string[]>();
  for (const g of firsts.values()) wanted.set(g.season, [...(wanted.get(g.season) ?? []), g.id]);
  const [heldRecords, ...heldFirsts] = await db.batch([
    db
      .select({
        season: serverRecords.season,
        id: serverRecords.id,
        value: serverRecords.value,
        at: serverRecords.achievedAt,
      })
      .from(serverRecords)
      .where(inArray(serverRecords.season, [...new Set(list.map((c) => c.season))])),
    ...[...wanted].flatMap(([season, seasonIds]) =>
      chunks(seasonIds).map((ids) =>
        db
          .select({
            season: serverFirsts.season,
            id: serverFirsts.id,
            careerId: serverFirsts.careerId,
            at: serverFirsts.achievedAt,
          })
          .from(serverFirsts)
          .where(and(eq(serverFirsts.season, season), inArray(serverFirsts.id, ids))),
      ),
    ),
  ]);
  const cur = new Map(heldFirsts.flat().map((h) => [key(h.season, h.id), h]));
  const top = new Map(heldRecords.map((r) => [key(r.season, r.id), r]));
  // 이미 이 커리어가 가졌거나 더 이른 기록이 있으면 쓰지 않는다.
  const wins = [...firsts.values()].filter((g) => {
    const h = cur.get(key(g.season, g.id));
    return !h || (h.careerId !== g.careerId && g.at < h.at);
  });
  const broken = [...records.values()].filter((r) => {
    const h = top.get(key(r.season, r.id));
    return r.value > (h?.value ?? 0) || (repair && h && r.value === h.value && r.at < h.at);
  });
  return [
    ...wins.map((g) => upsertFirst(db, g)),
    ...broken.map((r) => upsertRecord(db, r, repair)),
  ];
}

/** 공개 순위에서 뺀(자동 플레이로 판정된) 커리어는 기록을 쥘 수 없다. */
const shown = (careerId: string) => and(eq(careers.id, careerId), eq(careers.hidden, 0));

// 시즌 저장 배치의 끝에서 읽으면 같은 트랜잭션의 최신 판정 근거를 별도 왕복 없이 얻는다. 시즌 줄만 읽는다: 저장 배치는 묶인
// 선수를 먼저 풀어(T-11-1015) 그 시점에 묶음이 없다. 그 밖에서는 seasonPacksQuery를 함께 보낸다.
export function firstsQueries(db: Db, careerId: string) {
  return [
    db.select(careerColumns).from(careers).where(shown(careerId)),
    db
      .select({
        ...(Object.fromEntries(SEASON_FIELDS.map((f) => [f, careerSeasons[f]])) as {
          [K in (typeof SEASON_FIELDS)[number]]: (typeof careerSeasons)[K];
        }),
        careerId: careerSeasons.careerId,
        signalsJson: careerSeasons.signalsJson,
      })
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, careerId)),
  ] as const;
}
type Queries = ReturnType<typeof firstsQueries>;
export type FirstsSnapshot = [Awaited<Queries[0]>, Awaited<Queries[1]>];

/** 한 커리어를 다시 판정해 더 나은 기록이면 반영한다. 바뀐 게 있으면 true(목록 캐시를 지울지 판단용).
 * legendOnly: 은퇴 때는 새로 가능해지는 기록이 레전드 점수뿐이라 시즌을 읽지 않는다. */
export async function recordCareerFirsts(
  db: Db,
  careerId: string,
  {
    legendOnly = false,
    automaticHiding = true,
    prefetched,
  }: {
    legendOnly?: boolean;
    automaticHiding?: boolean;
    prefetched?: FirstsSnapshot | undefined;
  } = {},
): Promise<boolean> {
  const [cs, rows, packs = []] = legendOnly
    ? [await db.select(careerColumns).from(careers).where(shown(careerId)), []]
    : (prefetched ??
      (await db.batch([...firstsQueries(db, careerId), seasonPacksQuery(db, [careerId])])));
  const [career] = toCareers(cs, withPacked(rows, packs, SEASON_FIELDS));
  if (!career) return false;
  // 방금 올라온 시즌까지 모은 신호가 자동 플레이로 확실하면 기록을 쥐지 못하게 뺀다(모든 시즌 업로드가 여기를 지난다).
  const reasons = packs[0]
    ? packs[0].signals
      ? blockingReasonsOf(JSON.parse(packs[0].signals) as SignalTotals)
      : []
    : blockingReasons(rows.map((r) => r.signalsJson));
  if (
    automaticHiding &&
    reasons.length &&
    (await autoHideCareer(db, careerId, reasons, career.seasons.length, 'upload', Date.now()))
  )
    return true;
  const statements = await claimStatements(db, [career]);
  await runBatch(db, statements);
  return statements.length > 0;
}

// Re-evaluate just the restored/corrected player. Vacating a changed holding queues
// that exact slot via trigger; unchanged holdings keep their original tie priority.
export async function rejudgeCareer(db: Db, id: string, seq: number) {
  const [cs, rows, packs] = await db.batch([
    db.select(careerColumns).from(careers).where(shown(id)),
    seasonRowsQuery(db, [id], SEASON_FIELDS),
    seasonPacksQuery(db, [id]),
  ]);
  const [career] = toCareers(cs, withPacked(rows, packs, SEASON_FIELDS));
  const acknowledge = db.delete(firstsRepairs).where(eq(firstsRepairs.seq, seq));
  if (!career) {
    await acknowledge;
    return;
  }
  const current = sql`EXISTS (SELECT 1 FROM firsts_repairs WHERE seq=${seq})
    AND EXISTS (SELECT 1 FROM careers WHERE id=${id} AND hidden=0 AND firsts_revision=${career.revision})`;
  const firsts = JSON.stringify(evaluateCareer(career));
  const records = JSON.stringify(evaluateRecords(career));
  const claims = await claimStatements(db, [career], true);
  await runBatch(db, [
    db.delete(serverFirsts).where(sql`career_id=${id} AND ${current} AND NOT EXISTS
      (SELECT 1 FROM json_each(${firsts}) j WHERE json_extract(j.value,'$.id')=server_firsts.id
       AND json_extract(j.value,'$.at')=server_firsts.achieved_at AND json_extract(j.value,'$.year') IS server_firsts.year)`),
    db.delete(serverRecords).where(sql`career_id=${id} AND ${current} AND NOT EXISTS
      (SELECT 1 FROM json_each(${records}) j WHERE json_extract(j.value,'$.id')=server_records.id
       AND json_extract(j.value,'$.at')=server_records.achieved_at AND json_extract(j.value,'$.year') IS server_records.year
       AND json_extract(j.value,'$.value')=server_records.value)`),
    ...claims,
    acknowledge,
  ]);
}

// SQLite's secondary index ends in rowid. The exact same predicate selects both halves of a page.
export async function readFirstsPage(db: Db, cursor: number, size: number, season?: number) {
  const where = and(
    sql`rowid > ${cursor} AND hidden = 0`,
    season === undefined ? undefined : sql`coalesce(service_season,0) = ${season}`,
  );
  const ids = db
    .select({ id: careers.id })
    .from(careers)
    .where(where)
    .orderBy(sql`rowid`)
    .limit(size);
  const [cs, rows, packs] = await db.batch([
    db
      .select({ ...careerColumns, rowid: sql<number>`rowid` })
      .from(careers)
      .where(where)
      .orderBy(sql`rowid`)
      .limit(size),
    seasonRowsQuery(db, ids, SEASON_FIELDS),
    seasonPacksQuery(db, ids),
  ]);
  const versions = JSON.stringify(cs.map((c) => [c.id, c.revision]));
  // If the strongest candidate disappeared while we computed the page, retry the page
  // so that its runner-up is not skipped. Each individual claim also checks eligibility.
  const unchanged = sql`NOT EXISTS (SELECT 1 FROM json_each(${versions}) j
    LEFT JOIN careers c ON c.id=json_extract(j.value,'$[0]')
    WHERE c.id IS NULL OR c.hidden<>0 OR c.firsts_revision<>json_extract(j.value,'$[1]'))`;
  return {
    careers: toCareers(cs, withPacked(rows, packs, SEASON_FIELDS)),
    last: cs.at(-1)?.rowid ?? cursor,
    unchanged,
  };
}

/** 다시 훑는 중이면 다음 한 조각(chunk명)을 판정한다. 무언가 했으면 true. */
export async function ensureFirstsBackfilled(db: Db, chunk = RESCAN_CHUNK): Promise<boolean> {
  const meta = await db
    .select({ key: appMeta.key, value: appMeta.value })
    .from(appMeta)
    .where(inArray(appMeta.key, [META_KEY, CURSOR_KEY]));
  const m = new Map(meta.map((r) => [r.key, r.value]));
  if (m.get(META_KEY) === BACKFILL_VERSION) return false;
  const cursor = Number(m.get(CURSOR_KEY) ?? 0);
  const page = await readFirstsPage(db, cursor, chunk);
  const statements = await claimStatements(db, page.careers);
  const current = sql`${page.unchanged} AND NOT EXISTS (SELECT 1 FROM app_meta WHERE key=${META_KEY} AND value=${BACKFILL_VERSION}) AND coalesce((SELECT CAST(value AS INTEGER) FROM app_meta WHERE key=${CURSOR_KEY}),0)=${cursor}`;
  const done = page.careers.length < chunk;
  const key = done ? META_KEY : CURSOR_KEY;
  const value = done ? BACKFILL_VERSION : String(page.last);
  await runBatch(db, [
    ...statements,
    db
      .insert(appMeta)
      .select(sql`SELECT ${key},${value} WHERE ${current}`)
      .onConflictDoUpdate({ target: appMeta.key, set: { value } }),
    ...(done
      ? [
          db.delete(appMeta).where(sql`key=${CURSOR_KEY} AND EXISTS
      (SELECT 1 FROM app_meta WHERE key=${META_KEY} AND value=${BACKFILL_VERSION})`),
        ]
      : []),
  ]);
  return true;
}

/**
 * Full scans for rule changes and targeted repair share the off-peak maintenance budget.
 * Uploads still evaluate their own career while maintenance is paused.
 */
export function firstsRescanBudgetMs(nowMs: number, backupRan: boolean): number {
  if (backupRan) return 0;
  const kstHour = new Date(nowMs + 9 * 3_600_000).getUTCHours();
  return kstHour >= 19 || kstHour < 2 ? 0 : 20_000;
}

/** 전체 재계산을 시간 한도 안에서 이어 간다(5분 cron). 훑은 조각 수를 돌려준다(T-11-156). */
export async function runFirstsRescan(db: Db, budgetMs = 20_000, usedChunks = 0): Promise<number> {
  const until = Date.now() + budgetMs;
  let chunks = 0;
  while (chunks + usedChunks < MAX_RESCAN_CHUNKS_PER_TICK && Date.now() < until) {
    if (!(await ensureFirstsBackfilled(db))) break;
    chunks++;
  }
  return chunks;
}

/** 공개 목록: 규칙 전체(미달성 포함, 끝없는 단계는 다음 목표까지) + 서버 기록. 이름은 유저가 공개를 켠 경우에만(T-10-065부터 진행 중 커리어 포함).
 * T-11-029 한 시즌의 기록만(0 = 프리시즌). */
export async function listFirsts(db: Db, season: number): Promise<FirstsResponse> {
  const holder = { name: careers.publicName, pos: careers.pos, number: careers.shirtNumber };
  const [firstRows, recordRows] = await db.batch([
    db
      .select({
        id: serverFirsts.id,
        careerId: serverFirsts.careerId,
        achievedAt: serverFirsts.achievedAt,
        ...holder,
      })
      .from(serverFirsts)
      .innerJoin(careers, eq(careers.id, serverFirsts.careerId))
      .where(eq(serverFirsts.season, season)),
    db
      .select({
        id: serverRecords.id,
        careerId: serverRecords.careerId,
        achievedAt: serverRecords.achievedAt,
        value: serverRecords.value,
        ...holder,
      })
      .from(serverRecords)
      .innerJoin(careers, eq(careers.id, serverRecords.careerId))
      .where(eq(serverRecords.season, season)),
  ]);
  const holderOf = (r: (typeof firstRows)[number]) => ({
    careerId: r.careerId,
    name: r.name,
    pos: r.pos,
    number: r.number,
  });
  const firsts = new Map(firstRows.map((r) => [r.id, r]));
  const records = new Map(recordRows.map((r) => [r.id, r]));
  return {
    season,
    items: firstsCatalog(firsts.keys(), season).map((d) => {
      const r = firsts.get(d.id);
      return {
        id: d.id,
        cat: d.cat,
        label: d.label,
        achievedAt: r?.achievedAt ?? null,
        holder: r ? holderOf(r) : null,
      };
    }),
    records: RECORDS.map((d) => {
      const r = records.get(d.id);
      return {
        id: d.id,
        label: d.label,
        unit: d.unit,
        value: r?.value ?? null,
        achievedAt: r?.achievedAt ?? null,
        holder: r ? holderOf(r) : null,
      };
    }),
  };
}
