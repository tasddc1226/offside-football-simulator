import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { authAttempts } from '../db/opsSchema.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { issueCookie, ORIGIN } from '../test/http.js';

const NOW = Date.parse('2026-12-30T03:00:00.000Z');
const LIMIT = 60; // CAREER_ACTIVITY
let ctx: TestD1;
let user: Awaited<ReturnType<typeof issueCookie>>;
let store: Map<string, string>;
let pending: Promise<unknown>[];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  ctx = await createTestD1();
  user = await issueCookie(ctx);
  store = new Map();
  pending = [];
  const cache = {
    match: async (k: string) => (store.has(k) ? new Response(store.get(k)) : undefined),
    put: async (k: string, r: Response) => void store.set(k, await r.text()),
    delete: async (k: string) => store.delete(k),
  };
  (globalThis as { caches?: unknown }).caches = { open: async () => cache };
});
afterEach(async () => {
  delete (globalThis as { caches?: unknown }).caches;
  vi.useRealTimers();
  await ctx.dispose();
});

const settle = async () => {
  while (pending.length) await Promise.all(pending.splice(0));
};
/** OPS_DB를 바꿔 끼워 보낸다. 뒤에서 도는 일은 settle()까지 끝나지 않은 것으로 본다. */
const send = async (OPS_DB = ctx.env.OPS_DB) =>
  (
    await createApp().request(
      '/v1/career-activity',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: user.cookie },
        body: JSON.stringify({ careerId: '7a1c9b1a-6f0f-4a4b-9c3a-1e2f3a4b5c6e', state: 'active' }),
      },
      { ...ctx.env, OPS_DB },
      {
        waitUntil: (p: Promise<unknown>) => void pending.push(p),
        passThroughOnException: () => {},
        props: {},
      } as never,
    )
  ).status;
const mine = eq(authAttempts.kind, 'CAREER_ACTIVITY');
const count = async () =>
  (await ctx.ops.select({ n: authAttempts.count }).from(authAttempts).where(mine))[0]?.n;
const setCount = (n: number) => ctx.ops.update(authAttempts).set({ count: n }).where(mine);
/** 세는 쿼리만 열쇠를 쥘 때까지 멈추거나 실패하는 운영 기록 DB. */
const opsWith = (before: () => Promise<void>) =>
  new Proxy(ctx.env.OPS_DB!, {
    get(target, key) {
      if (key !== 'prepare') {
        const v = Reflect.get(target, key);
        return typeof v === 'function' ? v.bind(target) : v;
      }
      const wrap = (s: D1PreparedStatement): D1PreparedStatement =>
        new Proxy(s, {
          get(st, k) {
            if (k === 'bind') return (...a: unknown[]) => wrap(st.bind(...a));
            const v = Reflect.get(st, k);
            if (typeof v !== 'function') return v;
            if (k === 'raw' || k === 'all' || k === 'run' || k === 'first')
              return async (...a: unknown[]) => (await before(), v.apply(st, a));
            return v.bind(st);
          },
        });
      return (sql: string) =>
        sql.includes('auth_attempts') ? wrap(target.prepare(sql)) : target.prepare(sql);
    },
  });

it('센 값을 모르면 기다려 세고, 한도에 여유가 있으면 응답 뒤에서 센다', async () => {
  expect(await send()).toBe(204);
  expect(await count()).toBe(1);
  await settle();
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  // 세는 쿼리가 끝나지 않아도 응답이 온다.
  expect(await send(opsWith(() => gate))).toBe(204);
  expect(await count()).toBe(1);
  open();
  await settle();
  expect(await count()).toBe(2);
  expect([...store.keys()].join()).not.toContain(user.profileId);
});

it('한도의 절반부터는 세고 나서 통과시키고, 한도를 넘으면 바로 429', async () => {
  await send();
  await settle();
  await setCount(LIMIT - 2);
  expect(await send()).toBe(204); // 캐시는 1회로 알고 뒤에서 센다 → 59회를 알게 된다.
  await settle();
  expect(await send()).toBe(204);
  expect(await count()).toBe(LIMIT);
  await settle();
  expect(await send()).toBe(429);
  expect(await count()).toBe(LIMIT);
});

it('뒤에서 못 셌거나 이미 한도였으면 다음 요청은 기다려 판정한다', async () => {
  await send();
  await settle();
  expect(await send(opsWith(() => Promise.reject(new Error('ops down'))))).toBe(204);
  await settle();
  expect(store.size).toBe(0);
  expect(await send()).toBe(204);
  expect(await count()).toBe(2);
  await settle();
  await setCount(LIMIT);
  expect(await send()).toBe(204);
  await settle();
  expect(await send()).toBe(429);
});

it('한 시간이 지난 값은 믿지 않고 새로 센다', async () => {
  await send();
  await settle();
  await setCount(20);
  vi.setSystemTime(NOW + 60 * 60_000);
  expect(await send()).toBe(204);
  expect(await count()).toBe(1);
});
