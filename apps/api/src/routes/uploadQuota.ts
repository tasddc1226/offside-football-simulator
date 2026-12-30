import type { Context } from 'hono';
import {
  countAttempt,
  RATE_LIMIT_WINDOW_MS,
  type AuthAttemptKind,
} from '../db/repos/authAttempts.js';
import { sha256Hex } from '../db/hash.js';
import { waitUntil } from '../edgeCache.js';
import { getDb, type AppEnv } from '../env.js';
import { rateLimited } from './shared.js';

/** 센 횟수를 캐시에 두는 시간(초). 지나면 다음 요청이 한 번 기다려 다시 센다. */
const KNOWN_TTL_SEC = 600;

type Known = { count: number; windowStart: string };

/** 자주 부르는 기록 저장만 쓴다. 로그인 · 복구 코드처럼 한도가 보안인 곳은 늘 세고 나서 통과시키는 enforceLimit을 쓴다. */
type UploadKind = Extract<AuthAttemptKind, 'CAREER_SEASON' | 'CAREER_RETIRE' | 'CAREER_ACTIVITY'>;

async function openCache(): Promise<Cache | undefined> {
  try {
    return await (globalThis as { caches?: CacheStorage }).caches?.open('offside-upload-quota-v1');
  } catch {
    return undefined;
  }
}

async function readKnown(cache: Cache, url: string): Promise<Known | undefined> {
  try {
    const known = await (await cache.match(url))?.json<Known>();
    return known && Number.isFinite(known.count) && Number.isFinite(Date.parse(known.windowStart))
      ? known
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * T-11-1006 시간당 업로드 한도. 횟수를 적는 운영 기록 DB가 API · 게임 DB(싱가포르)와 다른 지역(홍콩)에 있어, 세는 데만 약 80ms가
 * 걸린다(쿼리는 1ms 아래). 그래서 마지막으로 센 횟수를 데이터센터 캐시에 두고, 그 값이 한도의 절반보다 작으면 기다리지 않고
 * 응답 뒤에서 센다. 절반부터는 전처럼 세고 나서 통과시키므로 한도 근처의 판정은 달라지지 않는다.
 *
 * 한꺼번에 보낸 요청은 센 값이 캐시에 닿기 전에 지나갈 수 있다. 시즌 업로드는 분당 한도(SEASON_UPLOAD_LIMITER)가 먼저 막는다.
 * 캐시가 없거나 값을 모르면, 또는 뒤에서 세다 실패했으면(값을 지운다) 다음 요청이 기다린다.
 */
export async function enforceUploadLimit(
  c: Context<AppEnv>,
  kind: UploadKind,
  profileId: string,
  max: number,
  now: string,
  message: string,
): Promise<void> {
  const db = getDb(c);
  const cache = await openCache();
  // 프로필 ID를 캐시 주소에 남기지 않는다.
  const url = cache
    ? `https://api.offside-lab.com/_internal/upload-quota/${await sha256Hex(`${kind}|${profileId}`)}`
    : '';
  const count = () => countAttempt(db, kind, profileId, max, now);
  const remember = (known: Known) =>
    cache?.put(
      url,
      Response.json(known, { headers: { 'Cache-Control': `max-age=${KNOWN_TTL_SEC}` } }),
    );
  const known = cache && (await readKnown(cache, url));
  if (
    known &&
    known.count < max / 2 &&
    Date.parse(now) - Date.parse(known.windowStart) < RATE_LIMIT_WINDOW_MS
  ) {
    waitUntil(
      c,
      (async () => {
        const counted = await count().catch(() => null);
        // 못 셌거나 이미 한도면 값을 지워, 다음 요청이 기다려 확인하게 한다.
        await (counted ? remember(counted) : cache.delete(url));
      })(),
    );
    return;
  }
  const counted = await count();
  if (!counted) throw rateLimited(message);
  waitUntil(c, Promise.resolve(remember(counted)));
}
