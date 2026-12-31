import { afterEach, expect, it, vi } from 'vitest';
import { createDb } from '../client.js';
import { createTestD1, spyDb } from '../../test/d1.js';
import { seasonCareersOf } from './ownerTeams.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('bounds cold reads and reuses only unchanged retired seasons across consecutive matches', async () => {
  const ctx = await createTestD1();
  try {
    const db = ctx.env.DB;
    await db
      .prepare(
        "INSERT INTO profiles(id,google_sub,settings_json,created_at,last_seen_at) VALUES ('owner','google','{}','2026-11-01','2026-11-01')",
      )
      .run();
    await db
      .prepare(
        `WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<1148)
 INSERT INTO careers (id,profile_id,pos,dpos,foot,type,trait,start_year,status,app_version,created_at,updated_at,retired_at,peak,service_season,hidden)
 SELECT 'pid-'||x,'owner','FW','ST','right','poacher','late',2026,'retired','1','2026-11-01','2026-11-02','2026-11-02',80,2,0 FROM n`,
      )
      .run();
    await db
      .prepare(
        `WITH RECURSIVE y(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM y WHERE i<11)
 INSERT INTO career_seasons(career_id,year,age,club,club_id,league,apps,goals,assists,rating,rank,ovr,honors_json,mil,events_json,created_at)
 SELECT id,2025+i,18+i,'club','pl-1','pl',10,i,1,6,'-',70,'["cup"]',0,'[]','2026-11-02'
 FROM careers CROSS JOIN y WHERE i<=10 OR cast(substr(id,5) as integer)<=772`,
      )
      .run();
    const cache = new Map<string, string>();
    const put = vi.fn(async (key: string, res: Response) => {
      cache.set(key, await res.text());
    });
    const match = vi.fn(async (key: string) =>
      cache.has(key) ? new Response(cache.get(key)) : undefined,
    );
    vi.stubGlobal('caches', { open: async () => ({ put, match }) });
    const traced = spyDb(db);
    const client = createDb(traced.DB);
    const load = () => seasonCareersOf(client, 'owner', 2);
    const reads = () => traced.seen.filter((q) => q.includes('from "career_seasons"')).length;
    const first = await load();
    expect(first).toHaveLength(1148);
    expect(first.reduce((n, c) => n + c.seasons.length, 0)).toBe(12252);
    expect(put).toHaveBeenCalledTimes(15);
    // T-11-1007 키가 내용으로 정해져 오래 둬도 낡지 않는다. 캐시는 묶음마다 한 번만 묻는다.
    expect(put.mock.calls[0]![1].headers.get('Cache-Control')).toBe('max-age=21600');
    expect(match).toHaveBeenCalledTimes(15);
    expect([...cache.keys()].join('')).not.toContain('pid-');
    expect([...cache.values()].join('')).not.toContain('pid-');
    expect(reads()).toBe(15);
    expect(await load()).toEqual(first);
    expect(reads()).toBe(15);
    expect(put).toHaveBeenCalledTimes(15);
    await db.batch([
      db.prepare("UPDATE careers SET updated_at='2026-11-03' WHERE id='pid-1'"),
      db.prepare(`INSERT INTO career_seasons(career_id,year,age,club,club_id,league,apps,goals,assists,rating,rank,ovr,honors_json,mil,events_json,created_at)
 VALUES('pid-1',2037,30,'club','pl-1','pl',10,99,0,6,'-',70,'[]',0,'[]','2026-11-03')`),
    ]);
    const updated = await load();
    expect(updated.find((c) => c.id === 'pid-1')?.seasons.some((s) => s.goals === 99)).toBe(true);
    expect(put).toHaveBeenCalledTimes(16);
    expect(reads()).toBe(16);
    await db.prepare("UPDATE careers SET hidden=1 WHERE id='pid-999'").run();
    const visible = await load();
    expect(visible).toHaveLength(1147);
    expect(visible.some((c) => c.id === 'pid-999')).toBe(false);
    vi.stubGlobal('caches', {
      open: async () => {
        throw new Error('unavailable');
      },
    });
    expect(await load()).toEqual(visible);
  } finally {
    await ctx.dispose();
  }
}, 60000);
