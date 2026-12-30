import { inArray } from 'drizzle-orm';
import type { AchievementSeason } from '../../team/achievements.js';
import type { Db } from '../client.js';
import { sha256Hex } from '../hash.js';
import { careerSeasons } from '../schema.js';
import { honorsOf } from './firsts.js';

type Header = { id: string; updatedAt: string; retiredAt: string | null };
type Histories = AchievementSeason[][];
// 1,148 retired players produced 12,252 season rows on every post-match refresh.
// Keep cold reads sequential and below D1's 100-bind ceiling. Only cache large squads.
const BLOCK = 80;
const MIN_PLAYERS = 40;
/**
 * T-11-1007 캐시에 두는 시간(초). 키가 선수 묶음의 id · 은퇴 · 수정 시각이라 내용이 바뀌면 키도 바뀐다. 10분일 때는 경기 사이가
 * 조금만 벌어져도 큰 구단의 묶음을 처음부터 다시 읽었다(12-30 묶음의 42%, 한 묶음 평균 120ms).
 */
const HISTORY_TTL_SEC = 6 * 60 * 60;

async function readBlock(db: Db, ids: string[]): Promise<Histories> {
  const rows = await db
    .select({
      careerId: careerSeasons.careerId,
      league: careerSeasons.league,
      honorsJson: careerSeasons.honorsJson,
      club: careerSeasons.club,
      clubId: careerSeasons.clubId,
      goals: careerSeasons.goals,
      cs: careerSeasons.cs,
      mil: careerSeasons.mil,
      age: careerSeasons.age,
      assists: careerSeasons.assists,
    })
    .from(careerSeasons)
    .where(inArray(careerSeasons.careerId, ids));
  const map = new Map(ids.map((id) => [id, [] as AchievementSeason[]]));
  for (const { careerId, honorsJson, mil, ...rest } of rows)
    map.get(careerId)!.push({ ...rest, honors: honorsOf(honorsJson), mil: mil === 1 });
  return ids.map((id) => map.get(id)!);
}

async function historyCache() {
  try {
    return await (globalThis as { caches?: CacheStorage }).caches?.open(
      'offside-private-achievements-v1',
    );
  } catch {
    return undefined;
  }
}

async function cached(cache: Cache, url: string, size: number) {
  try {
    const hit = await cache.match(url);
    if (hit) {
      const data = await hit.json<Histories>();
      if (Array.isArray(data) && data.length === size && data.every(Array.isArray)) return data;
    }
  } catch {
    // Cache errors must never look like a player with no seasons.
  }
  return undefined;
}

export async function achievementHistories(
  db: Db,
  owner: string,
  season: number,
  headers: Header[],
) {
  const result = new Map<string, AchievementSeason[]>();
  if (!headers.length) return result;
  const start = Date.now();
  const cache = headers.length >= MIN_PLAYERS ? await historyCache() : undefined;
  // Preserve the caller's player order. New retirements normally change only the last block.
  const sorted = cache
    ? [...headers].sort(
        (a, b) => (a.retiredAt ?? '').localeCompare(b.retiredAt ?? '') || a.id.localeCompare(b.id),
      )
    : headers;
  let hits = 0,
    loaded = 0;
  const blocks: { ids: string[]; url: string; data?: Histories | undefined }[] = [];
  for (let i = 0; i < sorted.length; i += BLOCK) {
    const block = sorted.slice(i, i + BLOCK);
    // Retired seasons cannot be edited. Late season uploads update careers.updated_at
    // in the same transaction. Hidden/deleted careers disappear from the fresh header query.
    // Hash the exact ordered membership. No profile IDs or career IDs in cache URLs or bodies.
    blocks.push({
      ids: block.map((h) => h.id),
      url: cache
        ? 'https://api.offside-lab.com/_internal/achievement-history/' +
          (await sha256Hex(
            JSON.stringify([owner, season, block.map((h) => [h.id, h.retiredAt, h.updatedAt])]),
          ))
        : '',
    });
  }
  // 캐시는 한꺼번에 묻고, 없는 묶음만 아래에서 차례로 읽는다(D1에 큰 조회를 몰지 않는다).
  if (cache)
    await Promise.all(
      blocks.map(async (b) => {
        b.data = await cached(cache, b.url, b.ids.length);
      }),
    );
  for (const { ids, url, data: hit } of blocks) {
    let data = hit;
    if (data) hits++;
    else {
      data = await readBlock(db, ids);
      loaded += data.reduce((n, v) => n + v.length, 0);
      if (cache)
        await cache
          .put(
            url,
            new Response(JSON.stringify(data), {
              headers: {
                'Cache-Control': `max-age=${HISTORY_TTL_SEC}`,
                'Content-Type': 'application/json',
              },
            }),
          )
          .catch(() => {});
    }
    for (const [j, id] of ids.entries()) result.set(id, data[j]!);
  }
  if (headers.length >= 200 || Date.now() - start >= 500)
    console.info(
      JSON.stringify({
        job: 'achievement-history',
        players: headers.length,
        blocks: Math.ceil(headers.length / BLOCK),
        hits,
        loaded,
        ms: Date.now() - start,
      }),
    );
  return result;
}
