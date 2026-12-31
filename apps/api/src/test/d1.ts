import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy, unstable_splitSqlQuery as splitSqlQuery } from 'wrangler';
import { eq } from 'drizzle-orm';
import { createDb, linkOps, type Db } from '../db/client.js';
import { profiles } from '../db/schema.js';
import type { Bindings } from '../env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');
/** T-11-662 운영 기록 DB(OPS_DB) 마이그레이션. */
const OPS_MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations-ops');
const WRANGLER_CONFIG_PATH = path.resolve(__dirname, '../../wrangler.jsonc');

/** `D1Database.exec()`는 한 줄에 한 문장만 받는다. `splitSqlQuery`로 나눈 각 문장의 내부 개행을 지우고 줄로 잇는다.
 * T-11-176 한 번의 exec로 보낸다(문장마다 exec하면 workerd 왕복이 300번 넘어 D1 하나에 1초, 한 번이면 50ms). 파일마다 한 번만 읽는다. */
const sqlCache = new Map<string, string>();
function readMigrationSql(dir = MIGRATIONS_DIR): string {
  let sql = sqlCache.get(dir);
  if (sql === undefined) {
    sql = readdirSync(dir)
      .filter((name) => name.endsWith('.sql'))
      .sort()
      .flatMap((name) => splitSqlQuery(readFileSync(path.join(dir, name), 'utf8')))
      .map((statement) => statement.replace(/\s+/g, ' ').trim())
      .filter((statement) => statement.length > 0)
      .join('\n');
    sqlCache.set(dir, sql);
  }
  return sql;
}

export type TestD1 = {
  db: Db;
  /** T-11-662 운영 기록 DB(요청 횟수 제한 · 서버 상태 · 클라이언트 오류 · 운영 지표). */
  ops: Db;
  /** `wrangler.jsonc`의 바인딩·vars 그대로. HTTP 계층 테스트가 `app.request(path, init, env)`에 넘긴다. */
  env: Bindings;
  dispose: () => Promise<void>;
};

/**
 * 같은 SQL의 준비된 문장을 다시 쓴다. getPlatformProxy의 D1은 prepare 호출 · bind 속성 확인 · bind 호출이 저마다 workerd를
 * 기다리는 동기 왕복(약 2.5ms)이라, 문장이 수천 개인 테스트(일일 지표 90일 채우기)는 SQL이 아니라 이 왕복에 시간을 거의 다
 * 쓴다. bind는 새 문장을 돌려주고 원래 문장은 바꾸지 않아 나눠 써도 된다. 다시 쓰면
 * batch로 보내는 문장은 왕복이 3번에서 1번으로 준다(바로 실행하면 run · all 같은 속성 확인이 한 번 더 있어 4번에서 2번).
 */
function reusePrepared(db: D1Database): D1Database {
  const cache = new Map<string, D1PreparedStatement>();
  const prepare = (query: string) => {
    let stmt = cache.get(query);
    if (!stmt) cache.set(query, (stmt = db.prepare(query)));
    return stmt;
  };
  // 대상은 새 객체다. db(이것도 프록시)를 대상으로 두면 속성을 읽을 때마다 JS 엔진의 속성 검사가 또 왕복한다.
  // 테스트가 덮어쓴 속성(vi.spyOn · 대입)은 대상에 쌓이므로 대상을 먼저 본다.
  return new Proxy({ prepare } as D1Database, {
    get: (own, key) => Reflect.get(Object.hasOwn(own, key) ? own : db, key) as unknown,
  });
}

/** 빈 D1(Miniflare)에 migration을 적용하고 격리된 `Db`를 돌려준다. 테스트 파일마다 새로 만든다.
 * migrate: false면 표 없는 빈 D1(백업 복구 테스트). */
export async function createTestD1({ migrate = true } = {}): Promise<TestD1> {
  const proxy = await getPlatformProxy<Bindings>({
    configPath: WRANGLER_CONFIG_PATH,
    persist: false,
  });

  if (migrate) await proxy.env.DB.exec(readMigrationSql());
  // T-11-662 운영 기록 DB는 늘 마이그레이션한다(게임 DB와 따로).
  if (proxy.env.OPS_DB) await proxy.env.OPS_DB.exec(readMigrationSql(OPS_MIGRATIONS_DIR));

  // T-10-072 홈 라이브 허브(Durable Object)는 빼 둔다 — 업로드가 뒤에서 허브를 부르지 않게. 허브를 보는 테스트는
  // 가짜를 넣는다(routes/liveSocket.test.ts).
  const env: Bindings = { ...proxy.env, DB: reusePrepared(proxy.env.DB) };
  if (proxy.env.OPS_DB) env.OPS_DB = reusePrepared(proxy.env.OPS_DB);
  const ops = createDb(env.OPS_DB ?? env.DB);
  delete env.LIVE;
  // 분당 시즌 업로드 한도는 빼 둔다 — 픽스처가 한 프로필로 한 분에 60건 넘게 올린다. 한도를 보는 테스트는 가짜를 넣는다
  // (routes/careers.test.ts).
  delete env.SEASON_UPLOAD_LIMITER;
  return {
    // T-11-662 운영처럼 게임 DB에 운영 기록 DB를 짝지어 둔다(요청 횟수 제한 저장소가 opsOf로 찾는다).
    db: linkOps(createDb(env.DB), ops),
    ops,
    env,
    dispose: () => proxy.dispose(),
  };
}

/** T-10-028 프로필을 구글 로그인한 상태로 만든다(댓글 자격). email이 ADMIN_EMAILS에 있으면 관리자다. */
export async function linkGoogle(
  ctx: TestD1,
  profileId: string,
  opts: { email?: string | null; nickname?: string | null } = {},
): Promise<void> {
  await ctx.db
    .update(profiles)
    .set({
      googleSub: `sub-${profileId}`,
      email: opts.email ?? null,
      nickname: opts.nickname ?? null,
      linkedAt: '2026-09-25T00:00:00.000Z',
    })
    .where(eq(profiles.id, profileId));
}

/** 지나간 SQL을 `seen`에 모으는 D1 — 어떤 표를 읽는지 확인하는 테스트용. */
/** D1 왕복(한 번의 HTTP 요청)으로 세는 호출: 문장 하나를 바로 실행하거나, 여러 문장을 batch로 보내는 것. */
const TRIP_METHODS = new Set(['run', 'all', 'first', 'raw']);

/**
 * seen: prepare된 SQL(문장 수). trips: D1 왕복 수(T-11-276) — 문장 실행(run/all/first/raw) 1회 또는 batch 1회.
 * batch 안의 문장은 자기 run을 부르지 않으므로 왕복 하나로만 센다. 운영에서 응답 시간은 쿼리 비용이 아니라 이 왕복 수다.
 */
export function spyDb(db: D1Database): {
  DB: D1Database;
  seen: string[];
  trips: { n: number; log: string[] };
} {
  const seen: string[] = [];
  /** log: 왕복마다 첫 문장의 앞부분(batch는 문장 수를 붙인다) — 어느 왕복이 남았는지 볼 때. */
  const trips = { n: 0, log: [] as string[] };
  const head = (q: string) => q.replace(/\s+/g, ' ').slice(0, 90);
  const trip = (label: string) => (trips.n++, trips.log.push(label));
  const statement = (stmt: D1PreparedStatement, query: string): D1PreparedStatement =>
    new Proxy(stmt, {
      get(target, key) {
        const value = Reflect.get(target, key) as unknown;
        if (typeof value !== 'function') return value;
        const fn = value as (...a: unknown[]) => unknown;
        if (key === 'bind')
          return (...a: unknown[]) => statement(fn.apply(target, a) as D1PreparedStatement, query);
        if (TRIP_METHODS.has(String(key)))
          return (...a: unknown[]) => (trip(head(query)), fn.apply(target, a));
        return fn.bind(target);
      },
    });
  const queryOf = new WeakMap<D1PreparedStatement, string>();
  const get = (target: D1Database | D1DatabaseSession, key: string | symbol) => {
    if (key === 'prepare')
      return (query: string) => {
        seen.push(query);
        const raw = target.prepare(query);
        queryOf.set(raw, query);
        return statement(raw, query);
      };
    if (key === 'batch')
      return (stmts: D1PreparedStatement[]) => (
        trip(`batch[${stmts.length}] ${head(queryOf.get(stmts[0]!) ?? '?')}`),
        target.batch(stmts)
      );
    const value = Reflect.get(target, key) as unknown;
    return typeof value === 'function'
      ? (value as (...a: unknown[]) => unknown).bind(target)
      : value;
  };
  const observe = (session: D1DatabaseSession): D1DatabaseSession =>
    new Proxy(session, { get: (target, key) => get(target, key) });
  const DB = new Proxy(db, {
    get(target, key) {
      if (key === 'withSession')
        return (...args: Parameters<D1Database['withSession']>) =>
          observe(target.withSession(...args));
      return get(target, key);
    },
  });
  return { DB, seen, trips };
}

/** T-11-080 테스트가 careers에 바로 넣은 은퇴 선수의 카드를 만든다(마이그레이션 0056·은퇴 업로드와 같은 복사). */
export async function syncCards(ctx: TestD1, cardValue: number | null = null): Promise<void> {
  await ctx.env.DB.prepare(
    `INSERT OR IGNORE INTO cards (career_id, owner_id, service_season, pos, dpos, nation, number, peak, legend_score, peak_profile, card_value, retire_value, created_at, updated_at)
     SELECT id, profile_id, coalesce(service_season, 0), pos, dpos, nation, shirt_number, peak, coalesce(legend_score, 0), peak_profile, ?, coalesce(value, 0), coalesce(retired_at, updated_at), coalesce(retired_at, updated_at)
     FROM careers WHERE status = 'retired' AND peak IS NOT NULL`,
  )
    .bind(cardValue)
    .run();
}

/**
 * T-11-660 자금 거래 기록이 잔액과 맞지 않는 구단주(sum(delta) ≠ balance). 잔액을 바꾸는 모든 batch가 기록을 남기면 빈 배열이다.
 * 테스트가 자금을 직접 넣을 때는 `seedFunds`로 opening 기록도 함께 넣는다.
 */
export async function fundLedgerMismatches(ctx: TestD1) {
  return (
    await ctx.env.DB.prepare(
      `SELECT f.profile_id AS profileId, f.balance,
              coalesce((SELECT sum(delta) FROM owner_fund_ledger l WHERE l.profile_id = f.profile_id), 0) AS total
         FROM owner_funds f WHERE f.balance <> total`,
    ).all<{ profileId: string; balance: number; total: number }>()
  ).results;
}

/** 테스트용 자금 넣기(잔액 + opening 기록). */
export async function seedFunds(
  ctx: TestD1,
  profileId: string,
  balance: number,
  at = '2026-09-30T00:00:00.000Z',
) {
  await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      `INSERT INTO owner_funds (profile_id, balance, updated_at) VALUES (?, ?, ?)`,
    ).bind(profileId, balance, at),
    ctx.env.DB.prepare(
      `INSERT INTO owner_fund_ledger (profile_id, kind, delta, balance, created_at) VALUES (?, 'opening', ?, ?, ?)`,
    ).bind(profileId, balance, balance, at),
  ]);
}
