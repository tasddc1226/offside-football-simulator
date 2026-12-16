import {
  ErrorEnvelopeSchema,
  ManagerCareerResponseSchema,
  ManagerPreviewResponseSchema,
  ManagersResponseSchema,
  OwnerTeamResponseSchema,
  successEnvelope,
  type ManagerResult,
} from '@offside/contracts';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { balanceVersions, cards, careerSeasons, careers, marketListings } from '../db/schema.js';
import {
  createTestD1,
  fundLedgerMismatches,
  seedFunds,
  syncCards,
  type TestD1,
} from '../test/d1.js';
import { callJson, issueGoogleCookie, issueCookie } from '../test/http.js';
import { createDb } from '../db/client.js';
import { managerOriginOf, startManagerCareer } from '../db/repos/managers.js';

const ListRes = successEnvelope(ManagersResponseSchema);
const CareerRes = successEnvelope(ManagerCareerResponseSchema);
const TeamRes = successEnvelope(OwnerTeamResponseSchema);
const PreviewRes = successEnvelope(ManagerPreviewResponseSchema);

const RESULT: ManagerResult = {
  mastery: { '4-3-3': 'S', '4-4-2': 'B', '3-5-2': 'C' },
  style: 'attack',
  specials: ['wing'],
  grade: 'A',
  ending: 'promoter',
  seasons: 9,
  titles: 1,
  cups: 0,
  promotions: 2,
  sacked: 0,
  clubs: 2,
  topLeague: 'k1',
  wins: 150,
  draws: 80,
  losses: 90,
};

let seq = 0;

describe('감독 커리어 (T-11-310)', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-30T00:00:00.000Z'));
  });
  afterEach(async () => {
    // T-11-660 감독 카드 방출 지급은 거래 기록과 함께 남는다.
    expect(await fundLedgerMismatches(ctx)).toEqual([]);
    vi.useRealTimers();
    await ctx.dispose();
  });

  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(ctx.env, method, path, opts);
  const idem = () => ({ 'Idempotency-Key': `manager-${++seq}-key` });
  const reason = async (res: Response) =>
    (ErrorEnvelopeSchema.parse(await res.json()).error.details as { reason?: string } | undefined)
      ?.reason;

  async function addCard(profileId: string, seasons = 3) {
    const id = crypto.randomUUID();
    const now = '2026-09-28T00:00:00.000Z';
    await ctx.db.insert(careers).values({
      id,
      profileId,
      pos: 'MF',
      dpos: 'CM',
      foot: '오른발',
      type: 'maker',
      trait: 'late',
      startYear: 2026,
      status: 'retired',
      appVersion: '1.0.0',
      createdAt: now,
      updatedAt: now,
      retiredAt: now,
      retireAge: 35,
      peak: 86,
      legendScore: 600,
      apps: 400,
      trophies: 5,
      caps: 40,
      shirtNumber: 8,
      serviceSeason: 0,
      value: 3_000_000,
    });
    for (let i = 0; i < seasons; i++)
      await ctx.db.insert(careerSeasons).values({
        careerId: id,
        year: 2030 + i,
        age: 25 + i,
        club: i === 0 ? '울산' : '전북',
        clubId: i === 0 ? 'k1-0' : 'k1-1',
        league: 'K리그1',
        apps: 30,
        goals: 3,
        assists: 5,
        rating: 7,
        rank: '1',
        ovr: 80,
        honorsJson: '[]',
        mil: 0,
        eventsJson: '[]',
        createdAt: now,
      });
    await syncCards(ctx, 1_000_000);
    return id;
  }
  const managers = async (cookie: string) =>
    ListRes.parse(await (await call('GET', '/v1/managers', { cookie })).json()).data;
  const start = (cookie: string, careerId: string) =>
    call('POST', '/v1/managers', { cookie, headers: idem(), body: { careerId } });
  const putTeam = (cookie: string, slots: (string | null)[], coach?: string | null) =>
    call('PUT', '/v1/owner-team', {
      cookie,
      body: {
        name: '우리 FC',
        manager: '김감독',
        formation: '4-3-3',
        slots,
        ...(coach !== undefined ? { coach } : {}),
      },
    });
  const team = async (cookie: string) =>
    TeamRes.parse(await (await call('GET', '/v1/owner-team', { cookie })).json()).data;

  it('구글 로그인한 구단주만 쓴다', async () => {
    expect((await call('GET', '/v1/managers')).status).toBe(401);
    const anon = await issueCookie(ctx);
    expect((await call('GET', '/v1/managers', { cookie: anon.cookie })).status).toBe(403);
  });

  it('recovers a lost connection before or after commit without duplicating a manager or leaving its listing open', async () => {
    for (const loseAfterCommit of [false, true]) {
      const owner = await issueGoogleCookie(ctx);
      const careerId = await addCard(owner.profileId);
      expect(
        (
          await call('POST', '/v1/market/listings', {
            cookie: owner.cookie,
            headers: idem(),
            body: { careerId, price: 1_000_000 },
          })
        ).status,
      ).toBe(201);
      const origin = (await managerOriginOf(ctx.db, careerId))!;
      let calls = 0;
      const DB = new Proxy(ctx.env.DB, {
        get(target, key) {
          if (key === 'batch')
            return async (...args: Parameters<D1Database['batch']>) => {
              calls++;
              if (calls === 1 && !loseAfterCommit)
                throw new Error('D1_ERROR: Network connection lost.');
              const result = await target.batch(...args);
              if (calls === 1) throw new Error('D1_ERROR: Network connection lost.');
              return result;
            };
          const v = Reflect.get(target, key);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
      const id = await startManagerCareer(createDb(DB), {
        profileId: owner.profileId,
        careerId,
        seed: 123,
        origin,
        now: new Date().toISOString(),
      });
      expect(id).toEqual(expect.any(String));
      expect(calls).toBe(2);
      expect(
        await ctx.env.DB.prepare('SELECT count(*) n FROM manager_careers WHERE profile_id=?')
          .bind(owner.profileId)
          .first(),
      ).toEqual({ n: 1 });
      expect(
        await ctx.env.DB.prepare('SELECT id FROM manager_careers WHERE profile_id=?')
          .bind(owner.profileId)
          .first(),
      ).toEqual({ id });
      expect(
        await ctx.env.DB.prepare('SELECT manager FROM cards WHERE career_id=?')
          .bind(careerId)
          .first(),
      ).toEqual({ manager: 1 });
      expect(
        await ctx.env.DB.prepare('SELECT status FROM market_listings WHERE career_id=?')
          .bind(careerId)
          .first(),
      ).toEqual({ status: 'cancelled' });
    }
  });

  it('시작하면 카드가 감독으로 분류돼 선발 · 판매 · 잠금에서 빠지고, 진행 중 커리어는 하나뿐이다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId);
    const b = await addCard(owner.profileId);
    // 선발은 내놓을 수 없어(T-11-474) 벤치에서 내놓은 뒤 선발에 넣는다.
    const listed = await call('POST', '/v1/market/listings', {
      cookie: owner.cookie,
      headers: idem(),
      body: { careerId: a, price: 1_000_000 },
    });
    expect(listed.status).toBe(201);
    expect((await putTeam(owner.cookie, [...Array(9).fill(null), a, b])).status).toBe(200);

    const before = await managers(owner.cookie);
    expect(before.active).toBeNull();
    expect(before.candidates.find((x) => x.careerId === a)).toMatchObject({
      inLineup: true,
      listed: true,
      cardValue: 1_000_000,
    });

    const res = await start(owner.cookie, a);
    expect(res.status).toBe(201);
    const { career } = CareerRes.parse(await res.json()).data;
    expect(career).toMatchObject({ careerId: a, status: 'active', result: null });
    // 선수 시절 기록이 시작값 재료가 된다(시즌 3 · 구단 2).
    expect(career.origin).toMatchObject({ pos: 'MF', seasons: 3, clubs: 2, trophies: 5, caps: 40 });

    const t = await team(owner.cookie);
    expect(t.team!.slots[9]!.careerId).toBeNull();
    expect(t.team!.slots[10]!.careerId).toBe(b);
    expect(t.players.map((p) => p.careerId)).toEqual([b]);
    const [card] = await ctx.db.select().from(cards).where(eq(cards.careerId, a));
    expect(card!.manager).toBe(true);
    const [l] = await ctx.db.select().from(marketListings).where(eq(marketListings.careerId, a));
    expect(l!.status).toBe('cancelled');

    const relist = await call('POST', '/v1/market/listings', {
      cookie: owner.cookie,
      headers: idem(),
      body: { careerId: a, price: 1_000_000 },
    });
    expect(await reason(relist)).toBe('CARD_MANAGER');
    const lock = await call('POST', '/v1/cards/lock', {
      cookie: owner.cookie,
      body: { careerId: a, locked: true },
    });
    expect(await reason(lock)).toBe('CARD_MANAGER');
    expect(await reason(await putTeam(owner.cookie, [...Array(10).fill(null), a]))).toBe(
      'PLAYER_NOT_ELIGIBLE',
    );

    const second = await start(owner.cookie, b);
    expect(second.status).toBe(409);
    expect(await reason(second)).toBe('MANAGER_ACTIVE');
    expect(await reason(await start(owner.cookie, a))).toBe('CARD_MANAGER');
    expect((await managers(owner.cookie)).active?.careerId).toBe(a);
  });

  it('남의 카드는 감독으로 만들 수 없다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const other = await issueGoogleCookie(ctx);
    const a = await addCard(other.profileId);
    expect(await reason(await start(owner.cookie, a))).toBe('CARD_NOT_FOUND');
  });

  it('포기하면 원래 선수로 돌아오고 선발에는 다시 넣지 않는다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId);
    await putTeam(owner.cookie, [...Array(10).fill(null), a]);
    const { career } = CareerRes.parse(await (await start(owner.cookie, a)).json()).data;
    const res = await call('POST', `/v1/managers/${career.id}/abandon`, { cookie: owner.cookie });
    expect(res.status).toBe(204);
    const t = await team(owner.cookie);
    expect(t.players.map((p) => p.careerId)).toEqual([a]);
    expect(t.team!.slots[10]!.careerId).toBeNull();
    expect((await managers(owner.cookie)).active).toBeNull();
    expect(
      (await call('POST', `/v1/managers/${career.id}/abandon`, { cookie: owner.cookie })).status,
    ).toBe(404);
  });

  it('끝내면 감독 카드가 되고, 감독 칸에 넣을 수 있으며, 다른 선수로 새 커리어를 시작한다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId);
    const b = await addCard(owner.profileId);
    const { career } = CareerRes.parse(await (await start(owner.cookie, a)).json()).data;
    // 끝내기 전에는 감독 칸에 넣을 수 없다.
    expect(await reason(await putTeam(owner.cookie, Array(11).fill(null), a))).toBe(
      'COACH_NOT_ELIGIBLE',
    );
    const finish = () =>
      call('POST', `/v1/managers/${career.id}/finish`, {
        cookie: owner.cookie,
        headers: idem(),
        body: { result: RESULT },
      });
    const done = await finish();
    expect(done.status).toBe(200);
    expect(CareerRes.parse(await done.json()).data.career).toMatchObject({
      status: 'done',
      result: RESULT,
    });
    // 재시도는 그대로 돌려준다.
    expect((await finish()).status).toBe(200);

    const list = await managers(owner.cookie);
    expect(list.active).toBeNull();
    expect(list.managers.map((m) => m.careerId)).toEqual([a]);
    expect(list.candidates.map((c) => c.careerId)).toEqual([b]);

    expect((await putTeam(owner.cookie, [...Array(10).fill(null), b], a)).status).toBe(200);
    expect((await team(owner.cookie)).team!.coach).toMatchObject({
      careerId: a,
      style: 'attack',
      grade: 'A',
    });
    // coach를 보내지 않는 옛 클라이언트 저장은 감독 칸을 그대로 둔다.
    await putTeam(owner.cookie, [...Array(10).fill(null), b]);
    expect((await team(owner.cookie)).team!.coach?.careerId).toBe(a);
    await putTeam(owner.cookie, [...Array(10).fill(null), b], null);
    expect((await team(owner.cookie)).team!.coach).toBeNull();

    expect((await start(owner.cookie, b)).status).toBe(201);
  });

  it('T-11-961 시즌 기록을 보낸 결과는 목록에 그대로 남고, 기록 없는 옛 결과도 받는다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId);
    const b = await addCard(owner.profileId);
    const row = {
      n: 1,
      club: '테스트 FC', // i18n-ignore 저장값(구단 이름)
      league: 'ENG2',
      rank: 3,
      teams: 24,
      w: 20,
      d: 10,
      l: 16,
      title: false,
      cup: false,
      promoted: true,
      relegated: false,
      sacked: false,
    };
    const history = [
      row,
      {
        ...row,
        n: 2,
        club: null,
        league: null,
        rank: 0,
        teams: 0,
        w: 0,
        d: 0,
        l: 0,
        promoted: false,
      },
    ];
    const finishWith = async (careerId: string, result: ManagerResult) => {
      const { career } = CareerRes.parse(await (await start(owner.cookie, careerId)).json()).data;
      return call('POST', `/v1/managers/${career.id}/finish`, {
        cookie: owner.cookie,
        headers: idem(),
        body: { result },
      });
    };
    expect((await finishWith(a, { ...RESULT, history })).status).toBe(200);
    expect((await finishWith(b, RESULT)).status).toBe(200);
    const list = await managers(owner.cookie);
    const byCard = new Map(list.managers.map((m) => [m.careerId, m.result]));
    expect(byCard.get(a)?.history).toEqual(history);
    expect(byCard.get(b)?.history).toBeUndefined();
    // 계약 밖 시즌 기록(필드가 더 있음)은 받지 않는다.
    const c = await addCard(owner.profileId);
    const bad = { ...RESULT, history: [{ ...row, extra: 1 }] } as unknown as ManagerResult;
    expect((await finishWith(c, bad)).status).toBe(400);
  });

  it('감독 칸만 바꾸는 요청은 팀이 있어야 하고, 끝낸 내 감독만 받는다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const other = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId);
    const theirs = await addCard(other.profileId);
    const { career } = CareerRes.parse(await (await start(owner.cookie, a)).json()).data;
    await call('POST', `/v1/managers/${career.id}/finish`, {
      cookie: owner.cookie,
      headers: idem(),
      body: { result: RESULT },
    });
    const setCoach = (cookie: string, coach: string | null) =>
      call('PUT', '/v1/owner-team/coach', { cookie, body: { coach } });
    expect(await reason(await setCoach(owner.cookie, a))).toBe('TEAM_REQUIRED');
    await putTeam(owner.cookie, Array(11).fill(null));
    expect(await reason(await setCoach(owner.cookie, theirs))).toBe('COACH_NOT_ELIGIBLE');
    const set = await setCoach(owner.cookie, a);
    expect(set.status).toBe(200);
    const mine = (await team(owner.cookie)).team!;
    expect(mine.coach?.careerId).toBe(a);
    // T-11-335 다른 구단주가 내 팀 프로필을 열면 앉힌 감독이 보인다.
    const profile = async (cookie?: string) =>
      (
        (await (await call('GET', `/v1/teams/${mine.id}`, cookie ? { cookie } : {})).json()) as {
          data: { team: { coach: { careerId: string; style: string } | null } };
        }
      ).data.team.coach;
    expect(await profile(other.cookie)).toMatchObject({ careerId: a, style: 'attack' });
    expect(await profile()).toMatchObject({ careerId: a });
    // 다른 구단주는 내 감독을 앉힐 수 없다.
    await putTeam(other.cookie, Array(11).fill(null));
    expect(await reason(await setCoach(other.cookie, a))).toBe('COACH_NOT_ELIGIBLE');
    expect((await setCoach(owner.cookie, null)).status).toBe(200);
    expect((await team(owner.cookie)).team!.coach).toBeNull();
    expect(await profile(other.cookie)).toBeNull();
  });

  it('T-11-345 끝낸 감독을 경질하면 목록에서 빠지고, 직접 키운 선수만 방출처럼 자금을 받는다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const other = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId);
    const bought = await addCard(other.profileId);
    // 영입한 카드: 주인만 나로 바꾼다(키운 사람은 그대로).
    await ctx.db.update(cards).set({ ownerId: owner.profileId }).where(eq(cards.careerId, bought));
    const finishOf = async (careerId: string) => {
      const { career } = CareerRes.parse(await (await start(owner.cookie, careerId)).json()).data;
      return career.id;
    };
    const release = (id: string, cookie = owner.cookie) =>
      call('POST', `/v1/managers/${id}/release`, { cookie, headers: idem() });

    const ida = await finishOf(a);
    // 진행 중인 커리어는 경질하지 않는다(포기를 쓴다).
    expect(await reason(await release(ida))).toBe('MANAGER_NOT_FOUND');
    const finish = (id: string) =>
      call('POST', `/v1/managers/${id}/finish`, {
        cookie: owner.cookie,
        headers: idem(),
        body: { result: RESULT },
      });
    await finish(ida);
    const idb = await finishOf(bought);
    await finish(idb);

    const list = await managers(owner.cookie);
    const value = list.managers.find((m) => m.careerId === a)!.releaseValue!;
    expect(value).toBeGreaterThan(0);
    expect(list.managers.find((m) => m.careerId === bought)!.releaseValue).toBe(0);

    // 감독 칸에 앉아 있으면 먼저 내려야 한다.
    await putTeam(owner.cookie, Array(11).fill(null), a);
    expect(await reason(await release(ida))).toBe('MANAGER_SEATED');
    await putTeam(owner.cookie, Array(11).fill(null), null);
    // 남의 감독은 경질할 수 없다.
    expect(await reason(await release(ida, other.cookie))).toBe('MANAGER_NOT_FOUND');

    const res = await release(ida);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { amount: number; balance: number } };
    expect(body.data.amount).toBe(value);
    expect(body.data.balance).toBeGreaterThanOrEqual(value);
    const [card] = await ctx.db.select().from(cards).where(eq(cards.careerId, a));
    expect(card).toMatchObject({ ownerId: null, releasedValue: value });
    // 다시 경질하거나 감독 칸에 앉힐 수 없다.
    expect(await reason(await release(ida))).toBe('MANAGER_NOT_FOUND');
    expect(await reason(await putTeam(owner.cookie, Array(11).fill(null), a))).toBe(
      'COACH_NOT_ELIGIBLE',
    );

    const rb = await release(idb);
    expect(((await rb.json()) as { data: { amount: number } }).data.amount).toBe(0);
    const [b] = await ctx.db.select().from(cards).where(eq(cards.careerId, bought));
    expect(b).toMatchObject({ ownerId: null, releasedAt: null, releasedValue: null });
    expect((await managers(owner.cookie)).managers).toEqual([]);
  });

  it('T-11-886 끝낸 감독 카드의 성향을 구단 자금으로 바꾼다(열었을 때만, 감독 칸에서 내린 뒤)', async () => {
    const owner = await issueGoogleCookie(ctx);
    const other = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId);
    const { career } = CareerRes.parse(await (await start(owner.cookie, a)).json()).data;
    await call('POST', `/v1/managers/${career.id}/finish`, {
      cookie: owner.cookie,
      headers: idem(),
      body: { result: RESULT },
    });
    const change = (body: Record<string, unknown>, cookie = owner.cookie, key = idem()) =>
      call('POST', `/v1/managers/${career.id}/style`, { cookie, headers: key, body });
    const listWith = async (cookie = owner.cookie) =>
      ListRes.parse(await (await call('GET', '/v1/managers?style=1', { cookie })).json()).data;
    const PRICE = 3_000_000;

    // 닫혀 있으면 가게도 없고 바꿀 수도 없다.
    expect((await listWith()).styleShop).toBeUndefined();
    expect(await reason(await change({ from: 'attack', to: 'balance', price: PRICE }))).toBe(
      'MANAGER_STYLE_CLOSED',
    );
    const now = '2026-09-30T00:00:00.000Z';
    await ctx.db.insert(balanceVersions).values({
      version: 1,
      status: 'active',
      note: '',
      valuesJson: JSON.stringify({ managerStyleOpen: 1 }),
      createdBy: 'test',
      createdAt: now,
      updatedAt: now,
      activatedAt: now,
    });
    // 옛 클라이언트(쿼리 없음)에는 붙이지 않는다.
    expect((await managers(owner.cookie)).styleShop).toBeUndefined();
    expect((await listWith()).styleShop).toEqual({ price: PRICE, balance: 0 });

    expect(await reason(await change({ from: 'attack', to: 'balance', price: PRICE }))).toBe(
      'FUNDS_SHORT',
    );
    await seedFunds(ctx, owner.profileId, PRICE + 500);
    expect(await reason(await change({ from: 'attack', to: 'attack', price: PRICE }))).toBe(
      'MANAGER_STYLE_SAME',
    );
    expect(await reason(await change({ from: 'attack', to: 'balance', price: PRICE - 1 }))).toBe(
      'PRICE_CHANGED',
    );
    expect(await reason(await change({ from: 'defense', to: 'balance', price: PRICE }))).toBe(
      'MANAGER_CHANGED',
    );
    expect(
      await reason(await change({ from: 'attack', to: 'balance', price: PRICE }, other.cookie)),
    ).toBe('MANAGER_NOT_FOUND');
    // 감독 칸에 앉아 있으면 먼저 내려야 한다.
    await putTeam(owner.cookie, Array(11).fill(null), a);
    expect(await reason(await change({ from: 'attack', to: 'balance', price: PRICE }))).toBe(
      'MANAGER_SEATED',
    );
    await putTeam(owner.cookie, Array(11).fill(null), null);

    const key = idem();
    const res = await change({ from: 'attack', to: 'balance', price: PRICE }, owner.cookie, key);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { career: { result: ManagerResult }; balance: number };
    };
    expect(body.data.balance).toBe(500);
    expect(body.data.career.result).toEqual({ ...RESULT, style: 'balance' });
    // 같은 키로 다시 보내도 한 번만 낸다.
    expect(
      (await change({ from: 'attack', to: 'balance', price: PRICE }, owner.cookie, key)).status,
    ).toBe(200);
    expect((await listWith()).styleShop).toEqual({ price: PRICE, balance: 500 });
    // 원래 결과 기록은 그대로, 감독 카드 · 감독 칸은 바꾼 성향을 쓴다.
    const row = await ctx.env.DB.prepare(
      `SELECT json_extract(result_json, '$.style') AS orig, style_edit AS edit FROM manager_careers WHERE id = ?`,
    )
      .bind(career.id)
      .first<{ orig: string; edit: string }>();
    expect(row).toEqual({ orig: 'attack', edit: 'balance' });
    expect((await managers(owner.cookie)).managers[0]!.result!.style).toBe('balance');
    await putTeam(owner.cookie, Array(11).fill(null), a);
    expect((await team(owner.cookie)).team!.coach).toMatchObject({ careerId: a, style: 'balance' });
    await putTeam(owner.cookie, Array(11).fill(null), null);
    // 자금이 모자라면 다시 바꾸지 못한다.
    expect(await reason(await change({ from: 'balance', to: 'counter', price: PRICE }))).toBe(
      'FUNDS_SHORT',
    );
  });

  it('끝낸 결과는 범위를 검사한다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId);
    const { career } = CareerRes.parse(await (await start(owner.cookie, a)).json()).data;
    const res = await call('POST', `/v1/managers/${career.id}/finish`, {
      cookie: owner.cookie,
      headers: idem(),
      body: { result: { ...RESULT, seasons: 30 } },
    });
    expect(res.status).toBe(400);
  });

  it('T-11-648 엔진 3으로 시작하면 3 결과(20시즌 · 능력치)를 받고, 2 커리어는 3 결과를 받지 않는다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId);
    const b = await addCard(owner.profileId);
    const V3 = {
      ...RESULT,
      seasons: 18,
      clubs: 5,
      v3: {
        attrs: {
          atk: 70,
          def: 60,
          tac: 80,
          mgmt: 55,
          motiv: 66,
          youth: 40,
          eye: 50,
          disc: 61,
          adapt: 58,
        },
        license: 'P' as const,
        rep: 77,
        awards: 3,
        youthStars: 2,
      },
    };
    const finish = (id: string, result: ManagerResult) =>
      call('POST', `/v1/managers/${id}/finish`, {
        cookie: owner.cookie,
        headers: idem(),
        body: { result },
      });

    // 엔진을 보내지 않는 옛 클라이언트는 2.
    const v2 = CareerRes.parse(await (await start(owner.cookie, a)).json()).data.career;
    expect(v2.engine).toBe(2);
    expect(await reason(await finish(v2.id, V3))).toBe('MANAGER_ENGINE');
    expect(await reason(await finish(v2.id, { ...RESULT, seasons: 12 }))).toBe('MANAGER_ENGINE');
    expect((await finish(v2.id, RESULT)).status).toBe(200);

    const res = await call('POST', '/v1/managers', {
      cookie: owner.cookie,
      headers: idem(),
      body: { careerId: b, engine: 3 },
    });
    expect(res.status).toBe(201);
    const v3 = CareerRes.parse(await res.json()).data.career;
    expect(v3.engine).toBe(3);
    const done = await finish(v3.id, V3);
    expect(done.status).toBe(200);
    expect(CareerRes.parse(await done.json()).data.career.result).toEqual(V3);
    const list = await managers(owner.cookie);
    expect(list.managers.find((m) => m.careerId === b)).toMatchObject({ engine: 3, result: V3 });
  });

  it('T-11-648 후보 이력서는 내 카드의 시작값 재료만 보여 준다', async () => {
    const owner = await issueGoogleCookie(ctx);
    const other = await issueGoogleCookie(ctx);
    const a = await addCard(owner.profileId, 4);
    const b = await addCard(other.profileId);
    const res = await call('GET', `/v1/managers/preview/${a}`, { cookie: owner.cookie });
    expect(res.status).toBe(200);
    const { origin } = PreviewRes.parse(await res.json()).data;
    expect(origin).toEqual(await managerOriginOf(createDb(ctx.env.DB), a));
    expect(origin.seasons).toBe(4);
    expect(
      await reason(await call('GET', `/v1/managers/preview/${b}`, { cookie: owner.cookie })),
    ).toBe('CARD_NOT_FOUND');
    expect((await call('GET', `/v1/managers/preview/${a}`)).status).toBe(401);
  });
});
