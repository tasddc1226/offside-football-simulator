import { successEnvelope, TeamSeasonQuerySchema } from '@offside/contracts';
import { openTeamSeasons, teamSeasonAt } from '@offside/contracts/service-seasons';
import type { Context } from 'hono';
import type { AppEnv } from '../env.js';
import type { Db } from '../db/client.js';
import { tryAttempt, type AuthAttemptKind } from '../db/repos/authAttempts.js';
import { AppError, parseWithAppError, type SchemaLike } from '../errors.js';

export const nowIso = () => new Date().toISOString();

/** 속도 제한의 주체 — Cloudflare가 넣는 접속 IP. */
export const clientIp = (c: Context<AppEnv>) => c.req.header('CF-Connecting-IP') ?? 'unknown';

/** 요청이 온 나라(ISO 두 글자, 모르면 null). 요청 객체에 없으면 Cloudflare가 덮어쓰는 CF-IPCountry 헤더를 본다(사용자가 바꿀 수 없다). */
export function requestCountry(c: Context<AppEnv>) {
  const cf = (c.req.raw as { cf?: { country?: unknown } }).cf;
  const country = typeof cf?.country === 'string' ? cf.country : c.req.header('CF-IPCountry');
  return country && /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : null;
}

/** 사람마다 다른 응답(엣지·브라우저 캐시 금지). */
export const NO_STORE = 'private, no-store';

/** 길이가 같을 때 끝까지 비교한다(토큰 추측 방지). */
export function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** 404 — 없는 대상. reason은 클라이언트가 구분할 때 쓰는 코드. */
export const notFoundError = (message: string, reason: string) =>
  new AppError({ code: 'VALIDATION_FAILED', status: 404, message, details: { reason } });

/** 409 — 지금 상태에서는 할 수 없는 요청. reason은 클라이언트가 구분할 때 쓰는 코드. */
export const conflictError = (message: string, reason: string) =>
  new AppError({ code: 'VALIDATION_FAILED', status: 409, message, details: { reason } });

/** 429 — 속도 제한. reason은 클라이언트가 구분할 때 쓰는 코드(있을 때만). */
export const rateLimited = (message: string, reason?: string) =>
  new AppError({ code: 'RATE_LIMITED', message, ...(reason ? { details: { reason } } : {}) });

/** 한도 안이면 시도 1회를 세고 통과, 이미 한도면 세지 않고 429. */
export async function enforceLimit(
  db: Db,
  kind: AuthAttemptKind,
  subject: string,
  max: number,
  now: string,
  message: string,
): Promise<void> {
  if (!(await tryAttempt(db, kind, subject, max, now))) throw rateLimited(message);
}

/** 구단 자금이 모자라다(이적시장 영입 · 리롤권 상점). */
export const fundsShort = () => conflictError('구단 자금이 모자라요.', 'FUNDS_SHORT');
/** 잔액 CHECK(balance >= 0) 위반 — 동시에 다른 출금이 먼저 들어가 batch 전체가 되돌아갔다. */
export const isFundsCheck = (e: unknown) => String(e).includes('CHECK constraint failed');

export const teamNotFound = () => notFoundError('팀을 찾을 수 없어요.', 'TEAM_NOT_FOUND');

/** T-10-092 `?season=` 팀 시즌 — 없으면 지금 시즌(휴식기면 마지막으로 열린 시즌). 열리지 않은 시즌이면 400. */
export function teamSeasonParam(raw: unknown, now: string): number {
  const q = parseWithAppError(TeamSeasonQuerySchema, raw);
  const open = openTeamSeasons(now);
  const season = q ?? teamSeasonAt(now) ?? open.at(-1)!;
  if (!open.includes(season)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: '아직 열리지 않은 시즌이에요.',
      details: { reason: 'SEASON_NOT_OPEN' },
    });
  }
  return season;
}

export const careerOwnerMismatch = () =>
  new AppError({
    code: 'CAREER_OWNER_MISMATCH',
    message: '이 커리어는 다른 계정에 기록돼 있어요.',
  });

// api는 zod에 직접 의존하지 않는다 — data 타입(z.input<S>와 같은 값)은 스키마 타입의 _zod.input에서 읽는다.
type DataSchema = Parameters<typeof successEnvelope>[0];

/** 성공 응답: 봉투에 담아 contracts 스키마로 검사한 뒤 보낸다. Cache-Control은 검사를 통과한 뒤에 붙인다 —
 * 먼저 붙이면 검사 실패(503) 응답에도 공개 캐시 헤더가 따라간다. data는 스키마 입력 타입으로 컴파일 때도 맞춘다. */
export function ok<S extends DataSchema>(
  c: Context<AppEnv>,
  schema: S,
  data: S['_zod']['input'],
  status: 200 | 201 = 200,
  cacheControl?: string,
) {
  const body = successEnvelope(schema).parse({ data, meta: { requestId: c.get('requestId') } });
  if (cacheControl) c.header('Cache-Control', cacheControl);
  return c.json(body, status);
}

/** bodyGuard가 담아 둔 요청 본문을 JSON으로 읽는다(빈 본문은 {}). */
export function readJson(c: Context<AppEnv>): unknown {
  const raw = c.get('rawBody') ?? '';
  try {
    return raw.length > 0 ? JSON.parse(raw) : {};
  } catch {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: '요청 데이터를 읽지 못했어요. 다시 시도해 주세요.',
    });
  }
}

/** 요청 본문을 JSON으로 읽고 스키마로 검사한다. */
export const readBody = <T>(c: Context<AppEnv>, schema: SchemaLike<T>): T =>
  parseWithAppError(schema, readJson(c));
