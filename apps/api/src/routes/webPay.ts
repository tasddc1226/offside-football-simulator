import { switches } from '../db/repos/portraitOps.js';
import { PHYSIQUE_SKU } from '@offside/contracts/cup';
import { physiqueOpen } from '../db/repos/cardPhysique.js';
import {
  CreatorAttributionBodySchema,
  IAP_PRODUCTS,
  WEB_PAY_MEMBERSHIP,
  WEB_PAY_ORDER_ID,
  WEB_PAY_PASS,
  WEB_PAY_PRODUCT_IDS,
  WEB_PAY_PRODUCTS,
  WEB_PAY_STORE,
  WebPayConfigResponseSchema,
  WebPayOrderBodySchema,
  WebPayOrderResponseSchema,
  WebPayOrderStatusResponseSchema,
  type IapProductId,
} from '@offside/contracts';
import { MEMBERSHIP_PRODUCT_ID } from '@offside/contracts/membership';
import { passSaleOpen, SEASON_PASS_PRODUCT_ID } from '@offside/contracts/season-pass';
import type { Context, Hono } from 'hono';
import { cupKo } from '../cupText.js';
import { attributeCreator, creatorTrackingOf } from '../db/repos/creatorAttribution.js';
import { grantIapPurchase, revokeIapPurchase } from '../db/repos/iap.js';
import { grantWebMembership, revokeWebMembership } from '../db/repos/memberships.js';
import { openSeasonPass, revokeSeasonPass } from '../db/repos/seasonPass.js';
import {
  createWebPayOrder,
  markWebPayCanceled,
  markWebPayPaid,
  webPayOrderByXsollaId,
  webPayOrderOf,
} from '../db/repos/webPay.js';
import { waitUntil } from '../edgeCache.js';
import { getDb, type AppEnv, type Bindings } from '../env.js';
import { AppError } from '../errors.js';
import { billingAlertId, recordBillingAlert } from '../iap/alerts.js';
import {
  createXsollaToken,
  webPayEnabled,
  XSOLLA_METHODS,
  xsollaPayUrl,
  xsollaSandbox,
  xsollaSignatureOk,
} from '../iap/xsolla.js';
import { reqLang } from '../lang.js';
import { WEB_PAY_WEBHOOK_PATH } from '../middleware/originGuard.js';
import { getSessionOrThrow, requireProfile } from '../middleware/requireProfile.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { enforceLimit, NO_STORE, notFoundError, nowIso, ok, readBody } from './shared.js';

// T-11-454 웹 결제(엑솔라 Pay Station). 웹이 주문을 부탁하면 서버가 엑솔라 결제 토큰을 만들어 결제창 주소를 돌려준다. 나라별
// 가격 · 통화 · 세금 · 결제 수단(해외 카드 · PayPal 등)은 엑솔라가 정한다. 결제가 끝나면 엑솔라 웹훅(order_paid)으로 인앱 구매와
// 같은 원장(iap_purchases, store 'xsolla')에 아이템을 주고, 환불 · 차지백(order_canceled)이면 회수한다.
// 문서: docs/operations/web-pay.md.

/** T-11-591 지금 웹에서 새로 파는 시즌 패스 · 멤버십(앱과 같은 판매 스위치, 패스는 시즌 2가 열린 뒤부터). */
const passOnSale = (env: Bindings, now: string) =>
  env.SEASON_PASS_ENABLED === '1' && passSaleOpen(now);
const memberOnSale = (env: Bindings) => env.MEMBERSHIP_ENABLED === '1';
/** 엑솔라 카탈로그 등록 · 가격 확인 뒤에만 여는 상품(스위치 이름). 그 밖의 상품은 웹 결제가 켜지면 바로 판다. */
const WEB_GATED: Readonly<Record<string, keyof Bindings>> = {
  'com.offsidelab.app.boost_100': 'WEB_PAY_BOOST_100_ENABLED',
  // T-11-809 스카우트권 20장은 앱 스토어 상품 먼저. 엑솔라 SKU를 등록한 뒤 켠다.
  'com.offsidelab.app.scout_20': 'WEB_PAY_SCOUT_20_ENABLED',
};
const itemOnSale = (env: Bindings, productId: string) => {
  if (productId.startsWith('com.offsidelab.app.portrait_'))
    return (
      env.WEB_PAY_PORTRAIT_ENABLED === '1' &&
      env.PORTRAIT_SALES === '1' &&
      env.PORTRAITS_ENABLED === '1' &&
      !!env.PORTRAIT_API_KEY
    );
  const gate = WEB_GATED[productId];
  return !gate || env[gate] === '1';
};
const WEB_SKUS: ReadonlySet<string> = new Set(WEB_PAY_PRODUCT_IDS);

const unavailable = () =>
  new AppError({ code: 'SERVICE_UNAVAILABLE', message: cupKo('webPayUnavailable') });

type XsollaHook = {
  notification_type?: unknown;
  user?: { id?: unknown; external_id?: unknown };
  order?: { id?: unknown; mode?: unknown };
  items?: { sku?: unknown; quantity?: unknown }[];
  billing?: {
    purchase?: { total?: { currency?: unknown; amount?: unknown } };
    transaction?: { payment_date?: unknown; dry_run?: unknown };
  };
};

/** 엑솔라가 알아듣는 오류 응답(400이면 다시 보내지 않는다). */
const hookError = (
  c: Context<AppEnv>,
  code: 'INVALID_SIGNATURE' | 'INVALID_USER' | 'INVALID_PARAMETER',
) => c.json({ error: { code, message: code } }, 400);

const profileExists = async (c: Context<AppEnv>, id: string) =>
  (await c.env.DB.prepare('SELECT 1 AS x FROM profiles WHERE id = ?').bind(id).first()) !== null;

/** 결제 웹훅의 금액(엑솔라 billing.purchase.total, 사용자가 낸 통화). */
function paidMetadata(hook: XsollaHook, now: string) {
  const total = hook.billing?.purchase?.total;
  const amount = Number(total?.amount);
  const currency = typeof total?.currency === 'string' ? total.currency : '';
  const money = Number.isFinite(amount) && amount >= 0 && /^[A-Z]{3}$/.test(currency);
  const date = hook.billing?.transaction?.payment_date;
  const ms = typeof date === 'string' ? Date.parse(date) : Number.NaN;
  return {
    purchasedAt: Number.isNaN(ms) ? now : new Date(ms).toISOString(),
    priceMilliunits: money ? Math.round(amount * 1000) : null,
    currency: money ? currency : null,
    storefront: null,
  };
}

export function registerWebPayRoutes(app: Hono<AppEnv>) {
  app.get('/v1/web-pay/config', requireProfile, async (c) => {
    const me = await requireOwner(c);
    const enabled = webPayEnabled(c.env, me.id);
    const portraits =
      enabled &&
      c.req.query('portrait') === '1' &&
      c.env.WEB_PAY_PORTRAIT_ENABLED === '1' &&
      (await switches(c.env, me.id, nowIso())).sales;
    const physique = enabled && c.req.query('physique') === '1' && (await physiqueOpen(getDb(c)));
    const now = nowIso();
    return ok(
      c,
      WebPayConfigResponseSchema,
      enabled
        ? {
            enabled,
            products: WEB_PAY_PRODUCTS.filter(
              (p) =>
                (p.item !== 'portrait' || portraits) &&
                itemOnSale(c.env, p.productId) &&
                (p.productId !== PHYSIQUE_SKU || physique),
            ),
            ...(passOnSale(c.env, now) ? { pass: WEB_PAY_PASS } : {}),
            ...(memberOnSale(c.env) ? { membership: WEB_PAY_MEMBERSHIP } : {}),
          }
        : { enabled },
      200,
      NO_STORE,
    );
  });

  app.post('/v1/web-pay/orders', requireProfile, async (c) => {
    const me = await requireOwner(c);
    if (!webPayEnabled(c.env, me.id)) throw unavailable();
    const { productId, trackingId: linkTracking, method } = readBody(c, WebPayOrderBodySchema);
    const db = getDb(c);
    const now = nowIso();
    if (
      !itemOnSale(c.env, productId) ||
      (productId.startsWith('com.offsidelab.app.portrait_') &&
        !(await switches(c.env, me.id, now)).sales) ||
      (productId === PHYSIQUE_SKU && !(await physiqueOpen(db))) ||
      (productId === SEASON_PASS_PRODUCT_ID && !passOnSale(c.env, now)) ||
      (productId === MEMBERSHIP_PRODUCT_ID && !memberOnSale(c.env))
    )
      throw unavailable();
    await enforceLimit(db, 'WEB_PAY', me.id, 30, now, 'RATE_LIMITED');
    // T-11-704 이 브라우저에 링크 값이 있으면 그것(가장 최근 링크)을 쓰고 프로필에도 묶는다. 없으면 프로필에 묶인 값을 쓴다.
    if (linkTracking) await attributeCreator(db, me.id, linkTracking, now);
    const trackingId = linkTracking ?? (await creatorTrackingOf(db, me.id, now));
    const orderId = `wp_${crypto.randomUUID().replaceAll('-', '')}`;
    // Origin은 originGuard가 허용한 웹 주소다. 결제창이 끝나면 이 주소의 `/?webpay=<주문>`으로 돌아온다.
    const origin = c.req.header('Origin') ?? new URL(c.req.url).origin;
    const cf = (c.req.raw as { cf?: { country?: unknown } }).cf;
    // 요청 객체의 나라가 없으면 Cloudflare가 덮어쓰는 CF-IPCountry 헤더를 본다(사용자가 바꿀 수 없다).
    const cfCountry = typeof cf?.country === 'string' ? cf.country : c.req.header('CF-IPCountry');
    const country =
      cfCountry && /^[A-Z]{2}$/.test(cfCountry) && cfCountry !== 'XX' ? cfCountry : null;
    const picked = method ? XSOLLA_METHODS[method] : null;
    const tokenInput = {
      profileId: me.id,
      sku: productId,
      country,
      ip: c.req.header('CF-Connecting-IP') ?? null,
      language: reqLang(c),
      returnUrl: `${origin}/?webpay=${orderId}`,
    };
    // T-11-700 추적값 · T-11-736 결제 수단 때문에 토큰이 거절되면 둘 다 빼고 한 번 더 만든다. 크리에이터 실적이나 수단 바로
    // 열기는 빠져도 결제는 막지 않는다.
    const extras = {
      ...(trackingId ? { trackingId } : {}),
      ...(picked && picked.country === country ? { paymentMethod: picked.id } : {}),
    };
    const token = await (
      Object.keys(extras).length
        ? createXsollaToken(c.env, { ...tokenInput, ...extras }).catch((e: unknown) => {
            console.error(
              JSON.stringify({
                job: 'web-pay-token-extras',
                extras: Object.keys(extras),
                error: String(e).slice(0, 200),
              }),
            );
            return createXsollaToken(c.env, tokenInput);
          })
        : createXsollaToken(c.env, tokenInput)
    ).catch((e: unknown) => {
      console.error(JSON.stringify({ job: 'web-pay-token', error: String(e).slice(0, 200) }));
      throw unavailable();
    });
    await createWebPayOrder(db, {
      orderId,
      profileId: me.id,
      productId,
      xsollaOrderId: token.xsollaOrderId,
      test: xsollaSandbox(c.env),
      now,
    });
    return ok(
      c,
      WebPayOrderResponseSchema,
      { orderId, payUrl: xsollaPayUrl(c.env, token.token) },
      201,
      NO_STORE,
    );
  });

  // T-11-704 크리에이터 링크로 들어온 웹이 프로필을 받은 뒤 한 번 부른다(링크로 들어온 방문만 — 평소에는 부르지 않는다).
  // 무료 게임이라 엑솔라는 "가입이 어느 크리에이터 링크로 왔는지"를 추적하길 요구한다. 웹 결제가 꺼져 있어도, 로그인 전
  // 익명 프로필이어도 기록한다(로그인하면 웹이 로그인한 프로필로 한 번 더 보낸다).
  app.post('/v1/creator-attribution', requireProfile, async (c) => {
    const me = { id: getSessionOrThrow(c).profileId };
    const { trackingId } = readBody(c, CreatorAttributionBodySchema);
    const db = getDb(c);
    const now = nowIso();
    await enforceLimit(db, 'CREATOR_ATTRIBUTION', me.id, 10, now, 'RATE_LIMITED');
    await attributeCreator(db, me.id, trackingId, now);
    return c.body(null, 204);
  });

  app.get('/v1/web-pay/orders/:orderId', requireProfile, async (c) => {
    const me = await requireOwner(c);
    const orderId = c.req.param('orderId');
    const order = WEB_PAY_ORDER_ID.test(orderId) ? await webPayOrderOf(getDb(c), orderId) : null;
    if (order?.profileId !== me.id)
      throw notFoundError(cupKo('iapInvalid'), 'WEB_PAY_ORDER_NOT_FOUND');
    return ok(c, WebPayOrderStatusResponseSchema, { status: order.status }, 200, NO_STORE);
  });

  // 엑솔라 웹훅. 서명이 맞는 것만 읽는다. 처리했거나 다룰 일이 없으면 204, 우리 쪽 일시 오류는 5xx(엑솔라가 12시간 안에
  // 다시 보낸다), 받을 수 없는 요청(서명 · 사용자 · 상품)은 400.
  app.post(WEB_PAY_WEBHOOK_PATH, async (c) => {
    const raw = c.get('rawBody') ?? '';
    if (!(await xsollaSignatureOk(c.env, raw, c.req.header('Authorization'))))
      return hookError(c, 'INVALID_SIGNATURE');
    let hook: XsollaHook;
    try {
      hook = JSON.parse(raw) as XsollaHook;
    } catch {
      return hookError(c, 'INVALID_PARAMETER');
    }
    const type = hook.notification_type;
    if (type === 'user_validation') {
      const id = hook.user?.id;
      return typeof id === 'string' && (await profileExists(c, id))
        ? c.body(null, 204)
        : hookError(c, 'INVALID_USER');
    }
    if (type !== 'order_paid' && type !== 'order_canceled') return c.body(null, 204);
    const xsollaOrderId =
      typeof hook.order?.id === 'number' || typeof hook.order?.id === 'string'
        ? String(hook.order.id)
        : '';
    if (!xsollaOrderId) return hookError(c, 'INVALID_PARAMETER');
    const db = getDb(c);
    const now = nowIso();

    if (type === 'order_canceled') {
      await markWebPayCanceled(db, WEB_PAY_STORE, xsollaOrderId, now);
      const row = await webPayOrderByXsollaId(db, xsollaOrderId);
      // 시즌 패스는 받은 단계 보상까지, 멤버십은 남은 기간을 바로 끝낸다. 아이템 묶음은 남은 장수 안에서 회수한다.
      let found: boolean;
      let fresh: boolean;
      if (row?.productId === SEASON_PASS_PRODUCT_ID) {
        const r = await revokeSeasonPass(db, WEB_PAY_STORE, xsollaOrderId, now);
        found = !!r;
        fresh = !!r?.fresh;
      } else if (row?.productId === MEMBERSHIP_PRODUCT_ID) {
        const r = await revokeWebMembership(db, xsollaOrderId, now);
        found = r.found;
        fresh = r.found && !r.already;
      } else {
        const r = await revokeIapPurchase(db, WEB_PAY_STORE, xsollaOrderId, now);
        found = r.found;
        fresh = r.found && !r.already;
      }
      console.log(
        JSON.stringify({
          job: 'iap-refund',
          store: WEB_PAY_STORE,
          product: row?.productId.split('.').pop() ?? null,
          found,
        }),
      );
      if (fresh && row)
        await recordBillingAlert(
          c.env,
          {
            store: WEB_PAY_STORE,
            transactionId: xsollaOrderId,
            kind: 'refund',
            productId: row.productId,
            test: hook.order?.mode === 'sandbox',
          },
          now,
        );
      return c.body(null, 204);
    }

    // order_paid: 우리 상품 하나(수량 1 이상)만 판다. 주문을 만든 구단주에게 준다.
    const profileId = hook.user?.external_id;
    const lines = (hook.items ?? []).filter(
      (i) => typeof i.sku === 'string' && WEB_SKUS.has(i.sku),
    );
    const sku = lines[0]?.sku as (typeof WEB_PAY_PRODUCT_IDS)[number] | undefined;
    const quantity = lines.reduce(
      (n, i) => n + (Number.isInteger(i.quantity) ? Number(i.quantity) : 0),
      0,
    );
    if (!sku || lines.some((i) => i.sku !== sku) || quantity < 1)
      return hookError(c, 'INVALID_PARAMETER');
    if (typeof profileId !== 'string' || !(await profileExists(c, profileId)))
      return hookError(c, 'INVALID_USER');
    const order = await webPayOrderByXsollaId(db, xsollaOrderId);
    // This product is authorized by a gated checkout. A webhook can race its order insert.
    if ((sku === PHYSIQUE_SKU || sku.startsWith('com.offsidelab.app.portrait_')) && !order)
      return c.body(null, 503);
    if (order && (order.profileId !== profileId || order.productId !== sku))
      return hookError(c, 'INVALID_PARAMETER');
    const test = hook.order?.mode === 'sandbox' || Number(hook.billing?.transaction?.dry_run) === 1;
    if (sku === SEASON_PASS_PRODUCT_ID || sku === MEMBERSHIP_PRODUCT_ID) {
      // T-11-591 패스 · 멤버십은 한 주문에 하나다. 판매를 닫은 뒤 온 결제도 받는다(이미 돈을 냈다).
      if (quantity !== 1) return hookError(c, 'INVALID_PARAMETER');
      // 환불 웹훅이 결제보다 먼저 왔으면 열지 않는다.
      if (order?.status === 'CANCELED') return c.body(null, 204);
      const opened =
        sku === SEASON_PASS_PRODUCT_ID
          ? await openSeasonPass(db, {
              profileId,
              store: WEB_PAY_STORE,
              transactionId: xsollaOrderId,
              test,
              purchasedAt: paidMetadata(hook, now).purchasedAt,
              now,
            })
          : await grantWebMembership(db, { profileId, xsollaOrderId, test, now });
      if (!opened) {
        console.error(JSON.stringify({ job: 'web-pay-paid', conflict: xsollaOrderId.slice(-6) }));
        return c.body(null, 204);
      }
      await markWebPayPaid(db, xsollaOrderId, now);
      await recordBillingAlert(
        c.env,
        {
          store: WEB_PAY_STORE,
          transactionId: xsollaOrderId,
          kind: 'purchase',
          productId: sku,
          test,
        },
        now,
      );
      return c.body(null, 204);
    }
    const product = IAP_PRODUCTS[sku as IapProductId];
    const alert = {
      store: WEB_PAY_STORE,
      transactionId: xsollaOrderId,
      kind: 'purchase',
      productId: sku,
      test,
    } as const;
    const alertId = c.env.BILLING_ALERTS_ENABLED === '1' ? await billingAlertId(alert) : undefined;
    const items = await grantIapPurchase(db, {
      store: WEB_PAY_STORE,
      transactionId: xsollaOrderId,
      profileId,
      productId: sku,
      item: product.item,
      qty: product.qty * quantity,
      test,
      now,
      metadata: paidMetadata(hook, now),
      acquisitionEnabled: c.env.ACQUISITION_ENABLED === '1',
      ...(alertId ? { alertId } : {}),
    });
    if (!items) {
      // 같은 엑솔라 주문을 다른 구단주가 이미 받았다(있을 수 없는 일). 다시 보내도 같으니 받았다고 답한다.
      console.error(JSON.stringify({ job: 'web-pay-paid', conflict: xsollaOrderId.slice(-6) }));
      return c.body(null, 204);
    }
    await markWebPayPaid(db, xsollaOrderId, now);
    if (alertId && c.env.BILLING_QUEUE)
      waitUntil(
        c,
        c.env.BILLING_QUEUE.send({ version: 1, id: alertId }).catch(() => {
          console.error(JSON.stringify({ job: 'billing-enqueue', id: alertId }));
        }),
      );
    return c.body(null, 204);
  });
}
