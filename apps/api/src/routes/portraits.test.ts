import { readFileSync } from 'node:fs';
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
    await (await callJson(ctx.env, 'POST', '/v1/portraits/open?screen=1', { cookie })).json(),
  ).data;
import jpeg from 'jpeg-js';
import { cleanPhoto, jpeg64 } from '../profile/portraitSafety.js';
const fixture = (width = 512) =>
  'data:image/jpeg;base64,' +
  jpeg64(
    jpeg.encode({
      width,
      height: 512,
      data: new Uint8Array(width * 512 * 4),
      comments: ['untrusted-exif'],
    }).data,
  );
const image = fixture();
const screen = () =>
  Response.json({
    status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text: '{"result":"allow"}' }] }],
  });
function providerMock(fn: (url: string, init?: RequestInit) => unknown) {
  vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
    url.endsWith('/responses') ? screen() : fn(url, init),
  );
}
it('requires a square game JPEG and rebuilds without client metadata', () => {
  expect(() => cleanPhoto(fixture(256))).toThrow();
  expect(() => cleanPhoto(image + 'AAAA')).toThrow();
  expect(() => cleanPhoto('data:image/jpeg;base64,/9j/4AAQ/9k=')).toThrow();
  const clean = cleanPhoto(image);
  expect(atob(clean.slice(23))).not.toContain('untrusted-exif');
});
// T-11-994 안드로이드 15에서 HDR 사진을 앱과 같은 순서(자르기 → 512 줄이기 → JPEG)로 저장한 파일. 뒤에 게인맵 JPEG가 붙는다.
const ultraHdr = readFileSync(new URL('../test/fixtures/ultra-hdr-512.jpg', import.meta.url));
const uri = (b: Buffer) => 'data:image/jpeg;base64,' + jpeg64(b);
it('reads only the photo from an Android Ultra HDR JPEG and rejects other trailing data', () => {
  const cut = ultraHdr.indexOf(Buffer.from([0xff, 0xd9, 0xff, 0xd8])) + 2;
  expect(cut).toBeGreaterThan(2);
  const photo = ultraHdr.subarray(0, cut);
  const clean = cleanPhoto(uri(ultraHdr));
  expect(clean).toBe(cleanPhoto(uri(photo)));
  const out = Buffer.from(clean.slice(23), 'base64');
  expect(out.indexOf(Buffer.from([0xff, 0xd9]))).toBe(out.length - 2);
  const tail = Buffer.concat([photo, Buffer.from('private'), Buffer.from([0xff, 0xd9])]);
  expect(() => cleanPhoto(uri(tail))).toThrow();
  expect(() => cleanPhoto(uri(photo.subarray(0, cut - 2)))).toThrow();
});
it('accepts a grayscale photo', () => {
  // jpeg-js는 컬러만 쓰므로 휘도 스캔 하나짜리 최소 512×512 흑백 JPEG를 직접 만든다(모든 블록이 DC 0 · EOB).
  const seg = (marker: number, data: number[]) => [
    0xff,
    marker,
    (data.length + 2) >> 8,
    (data.length + 2) & 255,
    ...data,
  ];
  const oneCode = (id: number) => [id, 1, ...Array<number>(15).fill(0), 0];
  const gray = Buffer.from([
    ...[0xff, 0xd8],
    ...seg(0xdb, [0, ...Array<number>(64).fill(1)]),
    ...seg(0xc0, [8, 2, 0, 2, 0, 1, 1, 0x11, 0]),
    ...seg(0xc4, oneCode(0x00)),
    ...seg(0xc4, oneCode(0x10)),
    ...seg(0xda, [1, 1, 0, 0, 63, 0]),
    ...Array<number>((64 * 64 * 2) / 8).fill(0),
    ...[0xff, 0xd9],
  ]);
  expect(cleanPhoto(uri(gray))).toMatch(/^data:image\/jpeg;base64,/);
});
const generate = (
  cookie: string,
  body: object,
  key = crypto.randomUUID(),
  headers: Record<string, string> = {},
) =>
  callJson(ctx.env, 'POST', '/v1/portraits/generate', {
    cookie,
    headers: { 'Idempotency-Key': key, ...headers },
    body: { image, consent: 'screen-and-generate', ...body },
  });
const good = () => new Response(JSON.stringify({ data: [{ b64_json: '/9j/4QAB/9k=' }] }));
it('requires an uploaded season, grants once, restores on failure and never duplicates an accepted request', async () => {
  const { cookie } = await issueGoogleCookie(ctx);
  const intro = async () =>
    (
      (await (await callJson(ctx.env, 'GET', '/v1/portraits/intro', { cookie })).json()) as {
        data: boolean;
      }
    ).data;
  expect(await intro()).toBe(false);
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
  expect(await intro()).toBe(true);
  expect((await open(cookie)).gift).toBe(1);
  expect((await open(cookie)).gift).toBe(1);
  const provider = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockImplementation(good);
  providerMock(provider);
  const input = { kind: 'gift', version: 0 };
  expect((await generate(cookie, input)).status).toBe(409);
  expect((await open(cookie)).gift).toBe(1);
  const key = crypto.randomUUID();
  const pair = await Promise.all([generate(cookie, input, key), generate(cookie, input, key)]);
  expect(pair.map((r) => r.status).sort()).toEqual([204, 409]);
  expect(await intro()).toBe(false);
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
  providerMock(vi.fn(good));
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
  expect(
    (await callJson(ctx.env, 'POST', '/v1/portraits/erase', { cookie, body: { id: key } })).status,
  ).toBe(204);
  const page = await open(cookie);
  expect(page.entries).toHaveLength(1);
  expect(page.paid).toBe(2);
  expect(page.busy).toBe(false);
  expect((await generate(cookie, { ...retry, version: 2 })).status).toBe(409);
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
  providerMock(provider);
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

import { issueAdminCookie, ADMIN_EMAIL } from '../test/http.js';
import { GALLERY_FROM } from './adminPortraits.js';
it('blocks sensitive inputs, enforces pauses, restricts review to reports and preserves charges', async () => {
  Object.assign(ctx.env, { ADMIN_EMAILS: ADMIN_EMAIL, PORTRAIT_SALES: '1' });
  const { cookie, profileId } = await issueGoogleCookie(ctx);
  const admin = await issueAdminCookie(ctx);
  const path = '/v1/admin/portraits';
  const send = (body: object, who = admin.cookie) =>
    callJson(ctx.env, 'POST', path, { cookie: who, body });
  const pause = (scope: string, paused: boolean) => send({ action: 'stop', scope, paused });
  expect((await callJson(ctx.env, 'GET', path, { cookie })).status).toBe(403);
  await ctx.env.DB.prepare("INSERT INTO portrait_grants(profile_id,period,qty) VALUES (?,'test',1)")
    .bind(profileId)
    .run();
  for (const scope of ['sales', 'generation', profileId]) {
    expect((await pause(scope, true)).status).toBe(200);
    expect(await open(cookie)).toMatchObject({ enabled: scope === 'sales', sales: false });
    expect((await pause(scope, false)).status).toBe(200);
  }
  const input = { kind: 'gift', version: 0 };
  const inventory = async () =>
    (await callJson(ctx.env, 'GET', '/v1/items?physique=1&portraitCount=1', { cookie })).json();
  expect(await inventory()).toMatchObject({ data: { portrait: 1 } });
  const legacy = await callJson(ctx.env, 'POST', '/v1/portraits/open', { cookie });
  expect(await legacy.json()).toMatchObject({ data: { enabled: false, sales: false } });
  expect((await generate(cookie, { ...input, consent: true })).ok).toBe(false);
  const fetcher = vi.fn(() =>
    Response.json({
      status: 'completed',
      output: [
        { type: 'message', content: [{ type: 'output_text', text: '{"result":"private"}' }] },
      ],
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  expect((await generate(cookie, input)).status).toBe(409);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(await open(cookie)).toMatchObject({ gift: 1, busy: false });
  providerMock(good);
  const id = crypto.randomUUID();
  expect((await generate(cookie, input, id)).status).toBe(204);
  expect(await inventory()).toMatchObject({ data: { portrait: 0 } });
  const review = { action: 'review', profile: profileId, id, decision: 'view' };
  expect((await send(review)).status).toBe(404);
  const report = await callJson(ctx.env, 'POST', '/v1/voices', {
    cookie,
    body: { screen: 'portrait', kind: 'other', body: 'Inappropriate AI portrait / ' + id },
  });
  expect(report.ok).toBe(true);
  expect((await send(review, cookie)).status).toBe(403);
  const stats = await callJson(ctx.env, 'GET', path, { cookie: admin.cookie });
  expect(await stats.json()).toMatchObject({
    data: { spent: 58, reports: [{ id }], daily: [{ sensitive: 1, generated: 1 }] },
  });
  // 생성 결과 열람: 운영자만, 처리방침 시행 시각부터 만든 결과만, 지운 결과는 빠진다.
  const results = (who = admin.cookie, q = '') =>
    callJson(ctx.env, 'GET', path + '/results' + q, { cookie: who });
  expect((await results(cookie)).status).toBe(403);
  expect((await results(admin.cookie, '?before=x')).status).toBe(404);
  const listed = async () =>
    ((await (await results()).json()) as { data: { entries: { id: string }[]; more: boolean } })
      .data;
  const made = new Date().toISOString() >= GALLERY_FROM;
  expect((await listed()).entries.map((e) => e.id)).toEqual(made ? [id] : []);
  await ctx.env.DB.prepare('UPDATE portrait_renders SET created=?').bind(GALLERY_FROM).run();
  expect(await listed()).toMatchObject({ entries: [{ id, kind: 'gift' }], more: false });
  await ctx.env.DB.prepare("UPDATE portrait_renders SET created='2026-12-21T14:59:59.999Z'").run();
  expect((await listed()).entries).toEqual([]);
  expect((await send(review)).status).toBe(200);
  expect((await send({ ...review, decision: 'delete' })).status).toBe(200);
  expect((await send(review)).status).toBe(404);
  expect(await open(cookie)).toMatchObject({ gift: 0, entries: [] });
  await ctx.env.DB.prepare('UPDATE portrait_events SET mills=25000').run();
  expect(await open(cookie)).toMatchObject({ enabled: false, sales: false });
});

it('closes generation and sales where the provider is not offered, before using a ticket or sending the photo', async () => {
  ctx.env.PORTRAIT_SALES = '1';
  const { cookie, profileId } = await issueGoogleCookie(ctx);
  await ctx.env.DB.prepare("INSERT INTO portrait_grants(profile_id,period,qty) VALUES (?,'test',1)")
    .bind(profileId)
    .run();
  const from = async (country: string) => {
    const headers = { 'CF-IPCountry': country };
    const page = await callJson(ctx.env, 'GET', '/v1/portraits?screen=1', { cookie, headers });
    const items = await callJson(ctx.env, 'GET', '/v1/items?portrait=1', { cookie, headers });
    const { enabled, sales, gift } = successEnvelope(PortraitPage).parse(await page.json()).data;
    const shop = ((await items.json()) as { data: { portraitSales?: boolean } }).data;
    return { enabled, sales, gift, shop: !!shop.portraitSales };
  };
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  for (const country of ['HK', 'MO', 'CN']) {
    expect(await from(country)).toEqual({ enabled: false, sales: false, gift: 1, shop: false });
    const r = await generate(cookie, { kind: 'gift', version: 0 }, undefined, {
      'CF-IPCountry': country,
    });
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({
      error: { details: { reason: 'PORTRAIT_LIMITED' } },
    });
  }
  expect(fetcher).not.toHaveBeenCalled();
  expect(await ctx.env.DB.prepare('SELECT count(*) FROM portrait_events').first('count(*)')).toBe(
    0,
  );
  for (const country of ['KR', 'TW', 'JP', 'XX'])
    expect(await from(country)).toEqual({ enabled: true, sales: true, gift: 1, shop: true });
});

it('deduplicates milestones by account and rejects arbitrary photo metadata', async () => {
  const { cookie } = await issueGoogleCookie(ctx);
  const send = (body: object) =>
    callJson(ctx.env, 'POST', '/v1/feature-milestones', { cookie, body });
  for (let i = 0; i < 2; i++)
    expect((await send({ steps: ['portrait_view', 'portrait_open'] })).status).toBe(204);
  expect((await send({ steps: ['portrait_view'], image: 'private' })).status).toBe(400);
  expect((await send({ steps: ['not-a-stage'] })).status).toBe(400);
  expect(
    await ctx.env.DB.prepare('SELECT count(*) FROM feature_milestones').first('count(*)'),
  ).toBe(2);
  ctx.env.ADMIN_EMAILS = ADMIN_EMAIL;
  const admin = await issueAdminCookie(ctx);
  const res = await callJson(ctx.env, 'GET', '/v1/admin/portraits', { cookie: admin.cookie });
  expect(await res.json()).toMatchObject({
    data: { steps: { portrait_view: 1, portrait_open: 1 }, purchases: 0 },
  });
  const guildPath = '/v1/admin/guild-practice';
  expect((await callJson(ctx.env, 'GET', guildPath, { cookie })).status).toBe(403);
  const stats = await callJson(ctx.env, 'GET', guildPath, { cookie: admin.cookie });
  expect(await stats.json()).toMatchObject({ data: { games: 0, eligible: 0 } });
});

it('isolates seven-day trash and restores exact paid renders without changing debits', async () => {
  const { cookie, profileId } = await issueGoogleCookie(ctx);
  const other = (await issueGoogleCookie(ctx)).cookie;
  const id = crypto.randomUUID(),
    db = ctx.env.DB;
  await db
    .prepare(
      "INSERT INTO portrait_renders(profile_id,id,created,kind,source,image) VALUES(?,?,?,'paid','digest',?)",
    )
    .bind(profileId, id, new Date().toISOString(), image)
    .run();
  const act = (action: string, body: object, who = cookie) =>
    callJson(ctx.env, 'POST', '/v1/portraits/' + action, { cookie: who, body });
  const list = async (who = cookie) => {
    const r = await callJson(ctx.env, 'GET', '/v1/portraits/trash', { cookie: who });
    expect(r.headers.get('Cache-Control')).toContain('no-store');
    return (
      (await r.json()) as { data: { entries: { id: string; expires: string; image: string }[] } }
    ).data.entries;
  };
  const before = await open(cookie);
  const start = Date.now();
  expect((await act('trash', { id }, other)).status).toBe(404);
  expect((await act('trash', { id })).status).toBe(204);
  expect((await act('trash', { id })).status).toBe(404);
  expect(await open(cookie)).toMatchObject({
    entries: [],
    paid: before.paid,
    version: before.version,
  });
  const [entry] = await list();
  expect(entry!.image === image).toBe(true);
  const expires = entry!.expires;
  expect(Date.parse(expires) - start).toBeGreaterThanOrEqual(7 * 86400000);
  expect(Date.parse(expires) - Date.now()).toBeLessThanOrEqual(7 * 86400000);
  expect(await list(other)).toEqual([]);
  for (const action of ['restore', 'purge'])
    expect((await act(action, { id, expires }, other)).status).toBe(404);
  expect((await act('restore', { id, expires })).status).toBe(204);
  expect(await list()).toEqual([]);
  expect(await open(cookie)).toEqual(before);
  expect(
    await db
      .prepare('SELECT source FROM portrait_renders WHERE profile_id=? AND id=?')
      .bind(profileId, id)
      .first('source'),
  ).toBe('digest');
  await act('trash', { id });
  expect((await act('purge', { id, expires })).status).toBe(404);
  const second = (await list())[0]!;
  expect((await act('purge', { id, expires: second.expires })).status).toBe(204);
  expect(await list()).toEqual([]);
  expect((await act('restore', { id, expires: second.expires })).status).toBe(404);
});
it('expires at the boundary before the physical purge', async () => {
  const { cookie, profileId } = await issueGoogleCookie(ctx);
  const db = ctx.env.DB,
    id = crypto.randomUUID(),
    expires = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO portrait_renders(profile_id,id,created,kind,source,image) VALUES(?,?,?,'gift','','')",
    )
    .bind(profileId, id, expires)
    .run();
  await db
    .prepare(
      "INSERT INTO portrait_trash(profile_id,id,expires,source,image) VALUES(?,?,?,'digest',?)",
    )
    .bind(profileId, id, expires, image)
    .run();
  const { purgeTrash, restoreTrash } = await import('../db/repos/portraits.js');
  expect(await restoreTrash(db, profileId, id, expires, expires)).toBe(false);
  const r = await callJson(ctx.env, 'GET', '/v1/portraits/trash', { cookie });
  expect(await r.json()).toMatchObject({ data: { entries: [] } });
  expect((await purgeTrash(db, expires)).meta.changes).toBe(1);
});

it('backs off after two screening failures without spending tickets, then accepts a fresh check', async () => {
  const { cookie, profileId } = await issueGoogleCookie(ctx);
  await ctx.env.DB.prepare("INSERT INTO portrait_grants(profile_id,period,qty) VALUES(?,'first',1)")
    .bind(profileId)
    .run();
  const failed = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', failed);
  const input = { kind: 'gift', version: 0 };
  for (let i = 0; i < 2; i++) {
    const res = await generate(cookie, input);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      error: { details: { reason: 'PORTRAIT_SCREEN_ERROR' } },
    });
  }
  expect((await generate(cookie, input)).status).toBe(409);
  expect(failed).toHaveBeenCalledTimes(2);
  expect(await open(cookie)).toMatchObject({ gift: 1, busy: false, version: 0 });
  await ctx.env.DB.prepare('UPDATE portrait_events SET created=? WHERE profile_id=?')
    .bind(new Date(Date.now() - 65000).toISOString(), profileId)
    .run();
  providerMock(good);
  expect((await generate(cookie, input)).status).toBe(204);
});
it('keeps refusals blocked without calling image generation', async () => {
  const { cookie, profileId } = await issueGoogleCookie(ctx);
  await ctx.env.DB.prepare("INSERT INTO portrait_grants(profile_id,period,qty) VALUES(?,'first',1)")
    .bind(profileId)
    .run();
  const refusal = vi.fn(async () =>
    Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'refusal' }] }],
    }),
  );
  vi.stubGlobal('fetch', refusal);
  const res = await generate(cookie, { kind: 'gift', version: 0 });
  expect(await res.json()).toMatchObject({ error: { details: { reason: 'PORTRAIT_UNSAFE' } } });
  expect(refusal).toHaveBeenCalledTimes(1);
  expect((await open(cookie)).gift).toBe(1);
});
