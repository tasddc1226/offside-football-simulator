import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { stampGroup } from '../../packages/contracts/src/completion-stamp.ts';
import { days, report, SQL } from './completion-stamp-report.mjs';

const NOW = Date.parse('2027-02-02T00:00:00+09:00');

/** 실제 마이그레이션으로 만든 빈 DB. 열 이름 · 인덱스 이름이 바뀌면 여기서 걸린다. */
function database() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = OFF');
  const dir = new URL('../../apps/api/migrations/', import.meta.url);
  for (const f of readdirSync(dir)
    .filter((x) => x.endsWith('.sql'))
    .sort())
    db.exec(readFileSync(new URL(f, dir), 'utf8'));
  return db;
}
/** 모르는 NOT NULL 열은 빈 값으로 채워 넣는다. */
const insert = (db, table, row) => {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  const full = { ...row };
  for (const c of cols)
    if (c.notnull && c.dflt_value === null && !(c.name in full) && !(c.pk && c.type === 'INTEGER'))
      full[c.name] = c.type === 'INTEGER' || c.type === 'REAL' ? 0 : '';
  const keys = Object.keys(full);
  db.prepare(
    `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
  ).run(...Object.values(full));
};
const pick = (group) => {
  for (let i = 0; ; i++) if (stampGroup(`prf_${group}_${i}`) === group) return `prf_${group}_${i}`;
};

test('날짜는 KST 하루씩이고, 끝나지 않은 기간은 거절한다', () => {
  assert.deepEqual(days('2027-01-18', '2027-01-20', NOW), [
    ['2027-01-17T15:00:00.000Z', '2027-01-18T15:00:00.000Z'],
    ['2027-01-18T15:00:00.000Z', '2027-01-19T15:00:00.000Z'],
  ]);
  assert.throws(() => days('2027-01-18', '2027-02-10', NOW));
  assert.throws(() => days('2027-01-20', '2027-01-18', NOW));
  assert.throws(() => days("2027-01-18'", '2027-01-20', NOW));
});

test('두 쪽으로 나눈 지표 · 기록 · 판매를 계산하고, 문장마다 정한 인덱스를 쓴다', () => {
  const db = database();
  const [on, off] = [pick('treatment'), pick('control')];
  const at = (d, h = 3) => `2027-01-${d}T${String(h).padStart(2, '0')}:00:00.000Z`;
  for (const [id, google_sub] of [
    [on, 'g1'],
    [off, 'g2'],
    ['prf_guest', null],
  ])
    insert(db, 'profiles', { id, google_sub });
  let n = 0;
  const career = (
    profile_id,
    created_at,
    seasons,
    retired_at,
    retire_age,
    peak = 80,
    season = 3,
  ) => {
    const id = `c${n++}`;
    const status = retired_at ? 'retired' : 'active';
    const service_season = season;
    insert(db, 'careers', {
      id,
      profile_id,
      created_at,
      status,
      retired_at,
      retire_age,
      peak,
      service_season,
    });
    for (let y = 0; y < seasons; y++)
      insert(db, 'career_seasons', { career_id: id, year: 2026 + y });
  };
  for (let h = 0; h < 5; h++) career(on, at(18, h), 17, at(19, h), 35, h ? 80 : 99);
  career(on, at(26), 17, at(27), 36);
  // 비교 쪽: 두 번 버리고(하나는 이미 지워짐) 한 명만 34세에 은퇴, 둘째 주에는 오지 않음.
  career(off, at(18, 1), 2, null, null);
  career(off, at(18, 2), 17, at(19), 34);
  insert(db, 'pruned_careers', {
    career_id: 'gone',
    profile_id: off,
    service_season: 3,
    pruned_at: at(20),
  });
  // 세지 않는 것: 시즌 2 커리어, 로그인 전.
  career(on, at(18, 6), 17, at(19), 40, 99, 2);
  career('prf_guest', at(18), 17, at(19), 40, 99);
  insert(db, 'completion_stamp_log', {
    profile_id: on,
    kind: 'grant',
    ref: 'c4',
    grp: 'treatment',
    qty: 1,
    created_at: at(19),
  });
  insert(db, 'iap_purchases', {
    profile_id: on,
    product_id: 'scout_10',
    item: 'scout',
    qty: 10,
    created_at: at(20),
  });

  const out = report((sql) => db.prepare(sql).all(), '2027-01-18', '2027-02-01', NOW);
  assert.deepEqual(out.groups.treatment, {
    owners: 1,
    five_completions: 1,
    completion_share: 1,
    next_week_return: 1,
    rerolls_per_light_reroller: null,
    ovr99_per_owner: 1,
  });
  assert.deepEqual(out.groups.control, {
    owners: 1,
    five_completions: 0,
    completion_share: 0,
    next_week_return: 0,
    rerolls_per_light_reroller: 2,
    ovr99_per_owner: 0,
  });
  assert.deepEqual(out.log, { 'treatment grant': { rows: 1, tickets: 1 } });
  assert.deepEqual(out.sales, {
    scout_10: { purchases: 1, tickets: 10, tickets_without_top10: 0 },
  });

  const slice = days('2027-01-18', '2027-01-19', NOW)[0];
  const plan = (sql) =>
    db
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all()
      .map((r) => r.detail)
      .join(' | ');
  for (const sql of [
    SQL.created(slice),
    SQL.retired(slice),
    SQL.log(slice),
    SQL.pruned([on], ...slice),
    SQL.sales(...slice),
  ])
    assert.doesNotMatch(
      plan(sql),
      /SCAN (c|careers|pruned_careers|completion_stamp_log|iap_purchases|p|s)\b(?! USING)/,
    );
});
