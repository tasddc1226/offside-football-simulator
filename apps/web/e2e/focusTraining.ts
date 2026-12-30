import {
  FOCUS_COACHES,
  focusApply,
  focusFreshRun,
  focusNext,
  focusSure,
  focusSureLeft,
  type FocusCard,
  type FocusCoach,
  type FocusKind,
  type FocusRunState,
} from '@offside/contracts/focus-training';
import {
  EnhanceStateResponseSchema,
  FocusStartBodySchema,
  FocusStopResponseSchema,
  FocusTryBodySchema,
  FocusTryResponseSchema,
} from '@offside/contracts';
import { ENHANCE_MAX } from '@offside/contracts/card-enhance';
import { expect, type Locator, type Page, type Route } from '@playwright/test';
import { API, ok } from './helpers.js';

// T-11-1001 집중 훈련 e2e가 함께 쓰는 서버 모형. 실제 규칙 함수(focusNext · focusApply)로 상태를 이어 가는 작은 모형을 두고,
// 나올 결과만 테스트가 정한다. 화면은 응답만 그려야 하므로 확률 · 비용은 모두 응답 값과 대조한다.
const CAREER = '00000000-0000-4000-8000-000000000011';
const PLAYER = {
  careerId: CAREER,
  pos: 'FW',
  dpos: 'ST',
  peak: 85,
  roles: { GK: 25, CB: 50, FB: 62, DM: 60, CM: 70, AM: 82, W: 84, ST: 85 },
  attrs: { pac: 88, sho: 91, pas: 70, dri: 84, def: 35, phy: 78 },
  number: 9,
  publicName: '강화 선수',
  legendScore: 500,
  cardValue: 1_000_000,
};
const RULES = { costScale: 1 };

export type Opt = {
  level?: number;
  card?: Partial<FocusCard>;
  run?: { coach: FocusCoach } & FocusRunState;
  balance?: number;
  kinds?: FocusKind[];
  /** 옛 방식으로 시작한다(자정에 열린 창). go()로 새 방식이 된다. */
  legacy?: boolean;
  rookie?: { until: string; scale: number };
  /** 훈련이 끝난 시도 · 멈추기 응답에 싣는 새 칭호. */
  titles?: string[];
  /** 카드 셰이더까지 그린다. 기본은 WebGL 없이 정지 그림으로 돌려 소프트웨어 렌더링을 기다리지 않는다. */
  gl?: boolean;
  /** 카드 이름(캡처용). */
  name?: string;
};
const err = (reason: string, status = 409) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify({ error: { code: 'CONFLICT', message: reason, details: { reason } } }),
});

/** 집중 훈련 서버 모형. */
export async function serve(page: Page, opt: Opt = {}) {
  if (!opt.gl)
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
      (HTMLCanvasElement.prototype as { getContext: unknown }).getContext = function (
        this: HTMLCanvasElement,
        type: string,
        ...rest: unknown[]
      ) {
        return type === 'webgl2' ? null : real.call(this, type, ...rest);
      };
    });
  let level = opt.run?.level ?? opt.level ?? 0;
  let card: FocusCard = { focus: 0, zone: 0, miss: 0, ...opt.card };
  let run: ({ id: string; coach: FocusCoach } & FocusRunState) | null = opt.run
    ? { id: 'run-0', ...opt.run }
    : null;
  let balance = opt.balance ?? 100_000_000;
  const rules = { ...RULES, ...(opt.rookie ? { rookie: opt.rookie } : {}) };
  const kinds = [...(opt.kinds ?? [])];
  const seen = new Map<string, object>();
  const s = {
    focusOn: !opt.legacy,
    state: 0,
    tries: 0,
    stops: 0,
    stats: 0,
    mine: 0,
    keys: [] as string[],
    bodies: [] as Record<string, unknown>[],
    /** 다음 시도 응답을 늦추거나 버린다. */
    delay: 0,
    drop: 0,
    stale: false,
    /** 상태 조회를 끊는다. */
    stateDown: false,
    get level() {
      return level;
    },
    get balance() {
      return balance;
    },
  };
  const next = (coach: FocusCoach, r: FocusRunState) => focusNext(coach, 'normal', r, card, rules)!;
  const focus = () => ({
    open: true,
    card: {
      level,
      tier: 'normal',
      ...card,
      sureLeft: level < ENHANCE_MAX ? focusSureLeft(level, card.miss) : null,
    },
    run: run && {
      ...run,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      next: next(run.coach, run),
    },
    coaches:
      level < ENHANCE_MAX
        ? FOCUS_COACHES.map((coach) => ({ coach, next: next(coach, focusFreshRun(level)) }))
        : [],
  });
  async function attempt(r: Route, start: boolean) {
    s.tries++;
    const key = r.request().headers()['idempotency-key'] ?? '';
    const body = r.request().postDataJSON() as Record<string, unknown>;
    s.keys.push(key);
    s.bodies.push(body);
    (start ? FocusStartBodySchema : FocusTryBodySchema).parse(body);
    if (s.stale) {
      s.stale = false;
      return r.fulfill(err('FOCUS_STALE'));
    }
    if (!seen.has(key)) {
      if (start)
        run = { id: `run-${s.tries}`, coach: body.coach as FocusCoach, ...focusFreshRun(level) };
      const now = run!;
      const n = next(now.coach, now);
      const sure = focusSure(level, card.miss);
      const kind = sure ? 'up' : (kinds.shift() ?? 'keep');
      const from = level;
      const out = focusApply(now.coach, now, card, kind);
      card = out.card;
      level = out.run.level;
      run = out.end ? null : { ...now, ...out.run };
      balance -= n.cost;
      seen.set(key, {
        kind,
        from,
        to: level,
        sure,
        zone: n.zone,
        cost: n.cost,
        end: out.end,
        balance,
        focus: focus(),
        ...(out.end && opt.titles ? { titles: opt.titles } : {}),
      });
    }
    if (s.delay) await new Promise((done) => setTimeout(done, s.delay));
    if (s.drop > 0) {
      s.drop--;
      return r.abort('connectionreset');
    }
    return r.fulfill(ok(FocusTryResponseSchema.parse(seen.get(key))));
  }
  await page.route(`${API}/**`, async (r) => {
    const path = new URL(r.request().url()).pathname;
    const base = `/v1/cards/${CAREER}`;
    if (path === '/v1/profile')
      return r.fulfill(
        ok({
          id: 'u1',
          linked: { google: true, toss: false },
          googleEmailMasked: 'te***@gmail.com',
          recoveryCodeIssuedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          nickname: '구단주',
        }),
      );
    if (path === '/v1/boards/viewer')
      return r.fulfill(ok({ admin: false, google: true, nickname: '구단주' }));
    if (path === '/v1/owner-team')
      return r.fulfill(
        ok({
          season: 1,
          current: 1,
          seasons: [{ id: 1, name: '시즌 1' }],
          team: null,
          players: [
            {
              ...PLAYER,
              ...(opt.name ? { publicName: opt.name } : {}),
              ...(level ? { enhance: level } : {}),
            },
          ],
          lastManager: null,
          matchesLeft: 10,
          matchesPerDay: 10,
          enhanceOpen: true,
        }),
      );
    if (path === '/v1/card-enhance/stats') s.stats++;
    if (path === '/v1/card-enhance/mine') {
      s.mine++;
      return r.fulfill(
        ok({
          tries: 42,
          success: 20,
          expectedBp: 205_000,
          spent: 1_250_000,
          since: '2027-01-01T00:00:00.000Z',
          steps: [{ from: 0, tries: 42, success: 20, expectedBp: 205_000 }],
          focus: { great: 3, greatExpectedBp: 28_000, sure: 2, sureSuccess: 2 },
        }),
      );
    }
    if (path === `${base}/enhance` && r.request().method() === 'GET') {
      s.state++;
      if (s.stateDown) return r.abort('connectionreset');
      return r.fulfill(
        ok(
          EnhanceStateResponseSchema.parse({
            rules: {
              open: !s.focusOn,
              costScale: 1,
              rateScale: 1,
              ...(opt.rookie ? { rookie: opt.rookie } : {}),
            },
            card: { level, fails: 0, tier: 'normal' },
            balance,
            ...(s.focusOn ? { focus: focus() } : {}),
          }),
        ),
      );
    }
    if (path === `${base}/enhance`) return r.fulfill(err('ENHANCE_CLOSED'));
    if (path === `${base}/focus/start`) return attempt(r, true);
    if (path === `${base}/focus/try`) return attempt(r, false);
    if (path === `${base}/focus/stop`) {
      s.stops++;
      run = null;
      return r.fulfill(
        ok(
          FocusStopResponseSchema.parse({
            balance,
            focus: focus(),
            ...(opt.titles ? { titles: opt.titles } : {}),
          }),
        ),
      );
    }
    return r.fulfill({ status: 503, body: '' });
  });
  return s;
}

/** 강화 창을 연다. 첫 코치 고르기는 coach가 있으면 그 코치로 정하고 지나간다. */
export async function open(page: Page, coach: FocusCoach | null = 'steady'): Promise<Locator> {
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const t = page.locator('[data-training]');
  await expect(t).toBeVisible();
  if (coach) {
    await t.locator(`[data-training-coach="${coach}"]`).check();
    await t.locator('[data-act="training-coach-ok"]').click();
  }
  // 소프트웨어 WebGL은 카드 그림을 굽는 데 오래 걸린다.
  await expect(t).toHaveAttribute('data-scene', /gl|still/, { timeout: 20_000 });
  return t;
}
export const go = (t: Locator) => t.locator('[data-act="training-go"]');
export const result = (t: Locator, kind: FocusKind) =>
  expect(t.locator('[data-training-result]')).toHaveAttribute('data-training-result', kind);
export const idle = (t: Locator) => expect(t).not.toHaveAttribute('data-busy', '');
