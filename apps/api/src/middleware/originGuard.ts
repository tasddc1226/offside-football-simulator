import { AUTHORIZATION_HEADER, BACKUP_CONTROL_PATH } from '@offside/contracts';
import { createMiddleware } from 'hono/factory';
import { AppError } from '../errors.js';
import { parseAllowedOrigins, type AppEnv, type Bindings } from '../env.js';
import { resolveRequestHostPair } from '../production-hosts.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** 이 요청이 받아들이는 웹 Origin. 운영은 들어온 호스트와 짝인 웹 하나뿐이다(production-hosts.ts). */
export function allowedOriginsFor(requestUrl: string, env: Bindings): string[] {
  if (env.ENVIRONMENT !== 'production') return parseAllowedOrigins(env);
  const pair = resolveRequestHostPair(requestUrl, env);
  return pair === null ? [] : [pair.webOrigin];
}

/** T-11-003 앱이 첫 실행에 익명 세션을 받는 경로 — 아직 Bearer가 없다. */
const APP_SESSION_PATH = '/v1/app/session';
/** T-11-204 Apple이 결과를 form_post로 보내는 콜백 — 받기만 하고 같은 주소의 GET으로 넘긴다(상태를 바꾸지 않는다). */
export const APPLE_WEB_CALLBACK_PATH = '/v1/auth/apple/callback';
/** T-11-215 App Store 서버 알림 — Apple 서버가 보낸다(쿠키·세션 없음). 본문의 Apple 서명으로 확인한다. */
export const APPLE_IAP_NOTIFY_PATH = '/v1/iap/apple/notifications';
/** T-11-454 엑솔라 웹훅 — 엑솔라 서버가 보낸다(쿠키 · 세션 없음). 본문 서명(Authorization: Signature)으로 확인한다. */
export const WEB_PAY_WEBHOOK_PATH = '/v1/web-pay/webhook';

/**
 * 결정 4: 상태 변경 요청은 허용된 Origin이어야 한다. GET·HEAD·OPTIONS는 대상이 아니다.
 * Bearer 요청은 제외한다 — 브라우저가 다른 사이트에서 Authorization 헤더를 몰래 실어 보낼 수 없어 CSRF가 없고,
 * 네이티브 앱(T-11-003)은 Origin을 보내지 않는다.
 */
export const originGuard = createMiddleware<AppEnv>(async (c, next) => {
  if (
    STATE_CHANGING_METHODS.has(c.req.method) &&
    !c.req.header(AUTHORIZATION_HEADER) &&
    c.req.path !== APP_SESSION_PATH &&
    c.req.path !== APPLE_WEB_CALLBACK_PATH &&
    c.req.path !== APPLE_IAP_NOTIFY_PATH &&
    c.req.path !== WEB_PAY_WEBHOOK_PATH
  ) {
    const origin = c.req.header('Origin');
    const dashboardControl =
      c.req.method === 'POST' &&
      (c.req.path === BACKUP_CONTROL_PATH || c.req.path === '/v1/admin/portraits') &&
      c.env.ENVIRONMENT === 'production' &&
      origin &&
      resolveRequestHostPair(c.req.url, c.env)?.adminOrigin === origin;
    if (!dashboardControl && (!origin || !allowedOriginsFor(c.req.url, c.env).includes(origin))) {
      throw new AppError({
        code: 'ORIGIN_NOT_ALLOWED',
        message: '이 접속 경로에서는 요청할 수 없어요.',
      });
    }
  }
  await next();
});
