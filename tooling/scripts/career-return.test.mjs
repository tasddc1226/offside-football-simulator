import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { returnQuery } from './career-return.mjs';
test('requires mature cohorts and valid dates', () => {
  assert.throws(() => returnQuery('2026-02-30'));
  assert.throws(() => returnQuery('2026-11-01', Date.parse('2026-11-28T14:59Z')));
});
test('KST calendar D7, strict 24 hours, repeat retirements and prior teams', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE profiles(id,created_at,deleted_at);
 CREATE TABLE careers(id,profile_id,created_at,retired_at);
 CREATE INDEX careers_owner_title_updated_idx ON careers(profile_id);
 CREATE TABLE owner_teams(profile_id,created_at);
 INSERT INTO profiles VALUES (1,'2026-10-31T15:00:00.000Z',null),(2,'2026-11-01T00:00:00.000Z',null);
 INSERT INTO careers VALUES
 (1,1,'2026-11-01T01:00Z','2026-11-01T02:00Z'),
 (2,1,'2026-11-01T03:00Z','2026-11-01T04:00Z'),
 (3,1,'2026-11-07T15:00Z',null),
 (4,2,'2026-11-01T01:00Z','2026-11-01T02:00Z'),
 (5,2,'2026-11-02T02:00Z',null);
 INSERT INTO owner_teams VALUES(1,'2026-11-01T03:00Z'),(2,'2026-11-01T01:00Z');`);
  const sql = returnQuery('2026-11-01', Date.parse('2026-11-29'));
  assert.deepEqual(
    { ...db.prepare(sql).get() },
    {
      retirement: 1,
      profiles: 2,
      restart_24h: 1,
      next_retirement_7d: 1,
      active_d7: 1,
      no_team: 1,
      team_24h: 1,
    },
  );
  for (let i = 0; i < 8; i++)
    db.prepare("INSERT INTO careers VALUES(?,1,'2026-11-01T05:00Z','2026-11-01T06:00Z')").run(
      i + 10,
    );
  assert.equal(db.prepare(sql).all()[1].retirement, 10);
  db.close();
});
