import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { callJson, issueGoogleCookie, putJson, seasonBody, deleteProfile } from '../test/http.js';
import { memberPortraits } from '../db/repos/portraits.js';
import { grantIapPurchase } from '../db/repos/iap.js';
import { createDb } from '../db/client.js';
import { IAP_PRODUCTS, PortraitPage, successEnvelope } from '@offside/contracts';
let ctx: TestD1;
beforeEach(async () => {
  ctx = await createTestD1();
  Object.assign(ctx.env, { PORTRAIT_API_KEY: 'test', PORTRAITS_ENABLED: '1' });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await ctx.dispose();
});
const open = async (cookie: string) =>
  successEnvelope(PortraitPage).parse(
    await (await callJson(ctx.env, 'POST', '/v1/portraits/open', { cookie })).json(),
  ).data;
const image = 'data:image/jpeg;base64,/9j/4AAQ/9k=';
const generate = (cookie: string, body: object, key = crypto.randomUUID()) =>
  callJson(ctx.env, 'POST', '/v1/portraits/generate', {
    cookie,
    headers: { 'Idempotency-Key': key },
    body: { image, consent: true, ...body },
  });
const good = () => new Response(JSON.stringify({ data: [{ b64_json: '/9j/4QAB/9k=' }] }));
it('requires an uploaded season, grants once, restores on failure and never duplicates an accepted request', async () => {
  const { cookie } = await issueGoogleCookie(ctx);
  expect((await open(cookie)).gift).toBe(0);
  expect(
    (
      await putJson(
        ctx,
        cookie,
        '/v1/careers/0c000000-0000-4000-8000-00000000000a/seasons/2026',
        seasonBody(),
      )
    ).status,
  ).toBe(200);
  expect((await open(cookie)).gift).toBe(1);
  expect((await open(cookie)).gift).toBe(1);
  const provider = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockImplementation(good);
  vi.stubGlobal('fetch', provider);
  const input = { kind: 'gift', version: 0 };
  expect((await generate(cookie, input)).status).toBe(409);
  expect((await open(cookie)).gift).toBe(1);
  const key = crypto.randomUUID();
  const pair = await Promise.all([generate(cookie, input, key), generate(cookie, input, key)]);
  expect(pair.map((r) => r.status).sort()).toEqual([204, 409]);
  expect(provider).toHaveBeenCalledTimes(2);
  expect((await open(cookie)).gift).toBe(0);
  expect((await open((await issueGoogleCookie(ctx)).cookie)).entries).toHaveLength(0);
  expect((await generate(cookie, { version: 1, kind: 'retry', retryOf: key })).status).toBe(409);
});
it('uses verified pack quantities and only retries the same paid photo once', async () => {
  const { cookie, profileId } = await issueGoogleCookie(ctx);
  const productId = 'com.offsidelab.app.portrait_3';
  const purchase = {
    profileId,
    store: 'apple' as const,
    productId,
    transactionId: 'portrait-paid',
    ...IAP_PRODUCTS[productId],
    test: true,
    now: new Date().toISOString(),
  };
  await grantIapPurchase(createDb(ctx.env.DB), purchase);
  await grantIapPurchase(createDb(ctx.env.DB), purchase);
  expect((await open(cookie)).paid).toBe(3);
  vi.stubGlobal('fetch', vi.fn(good));
  const key = crypto.randomUUID();
  expect((await generate(cookie, { kind: 'paid', version: 0 }, key)).status).toBe(204);
  expect((await open(cookie)).entries[0]?.canRetry).toBe(true);
  const retry = { kind: 'retry', version: 1, retryOf: key };
  expect(
    (await generate(cookie, { ...retry, image: 'data:image/jpeg;base64,/9j/4QAB/9k=' })).status,
  ).toBe(409);
  expect((await generate(cookie, retry)).status).toBe(204);
  expect((await generate(cookie, { ...retry, version: 2 })).status).toBe(409);
  expect((await open(cookie)).paid).toBe(2);
  expect((await open(cookie)).entries.some((p) => p.canRetry)).toBe(false);
  await deleteProfile(ctx.env, cookie, 'portrait-test');
  expect(await ctx.env.DB.prepare('SELECT count(*) FROM portrait_renders').first('count(*)')).toBe(
    0,
  );
});
it('issues two tickets per active account per Korean calendar month across devices', async () => {
  const { profileId } = await issueGoogleCookie(ctx);
  const db = ctx.env.DB;
  await db
    .prepare(
      "INSERT INTO memberships(store,chain_id,profile_id,until,test,verified_at,created_at) VALUES('apple','sub',?,'2027-01-02T00:00:00.000Z',1,'2026-12-01','2026-12-01')",
    )
    .bind(profileId)
    .run();
  for (const t of [
    '2026-12-31T14:59:59Z',
    '2026-12-31T14:59:59Z',
    '2026-12-31T15:00:00Z',
    '2027-02-01T00:00:00Z',
  ])
    await memberPortraits(db, t).run();
  expect(
    await db
      .prepare('SELECT sum(qty) AS n FROM portrait_grants WHERE profile_id=?')
      .bind(profileId)
      .first('n'),
  ).toBe(4);
});

it('keeps the photo first and the sprite second, restoring credit on rejection or invalid output', async () => {
  const { cookie, profileId } = await issueGoogleCookie(ctx);
  const productId = 'com.offsidelab.app.portrait_1';
  await grantIapPurchase(createDb(ctx.env.DB), {
    profileId,
    store: 'apple',
    productId,
    transactionId: 'portrait-rejected',
    ...IAP_PRODUCTS[productId],
    test: true,
    now: new Date().toISOString(),
  });
  const provider = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ data: [{ b64_json: 'invalid' }] }))
    .mockImplementation(good);
  vi.stubGlobal('fetch', provider);
  const input = { kind: 'paid', version: 0 };
  for (let i = 0; i < 2; i++) {
    expect((await generate(cookie, input)).status).toBe(409);
    expect(await open(cookie)).toMatchObject({ paid: 1, busy: false, entries: [] });
  }
  expect((await generate(cookie, input)).status).toBe(204);
  expect((await open(cookie)).paid).toBe(0);
  expect(provider).toHaveBeenCalledTimes(3);
  for (const [, options] of provider.mock.calls) {
    const form = options.body as FormData;
    const files = form.getAll('image[]') as File[];
    expect(files.map((f) => [f.name, f.type])).toEqual([
      ['portrait.jpg', 'image/jpeg'],
      ['style.png', 'image/png'],
    ]);
    expect(files[1]!.size).toBeGreaterThan(1000);
    expect(form.get('prompt')).toContain('64x64 pixel grid');
    expect(form.get('output_format')).toBe('jpeg');
  }
});
