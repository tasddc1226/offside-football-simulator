import { DETAIL_GROUP } from '@offside/contracts/positions';
import {
  AchRankResponseSchema,
  FriendRemoveResponseSchema,
  FriendRequestResponseSchema,
  FriendsResponseSchema,
  PlayFriendlyResponseSchema,
  ClubAchievementsResponseSchema,
  ClubAchievementNotificationsSchema,
  ErrorEnvelopeSchema,
  OwnerTeamResponseSchema,
  PlayTeamMatchResponseSchema,
  TeamMomentResponseSchema,
  type PlayTeamMatchResponse,
  type FundsHistoryResponse,
  fundsMatchCount,
  PutOwnerTeamResponseSchema,
  TeamMatchesResponseSchema,
  TeamOpponentsResponseSchema,
  TeamProfileResponseSchema,
  TeamRankResponseSchema,
  TeamStatsResponseSchema,
  TeamDivisionsResponseSchema,
  successEnvelope,
} from '@offside/contracts';
import {
  FRIENDLY_MATCHES_PER_DAY,
  TEAM_MATCH_RECHARGE_MIN,
  TEAM_MATCHES_PER_DAY,
  YOUTH_OVR,
  matchScore,
  rankPoints,
  ratingChange,
  presetLayout,
  positionedLayout,
  FORMATIONS,
  LEGACY_NO_SALARY_BUDGET,
  rankMatchIncome,
} from '@offside/contracts/owner-team';
import { eq } from 'drizzle-orm';
import * as ids from '../db/ids.js';
import { BALANCE_SPEC, resolveBalance } from '@offside/contracts/balance';
import { divisionRules, nextDivision } from '@offside/contracts/team-division';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  balanceVersions,
  boardBlocks,
  cards,
  careerSeasons,
  careers,
  cupMatches,
  friendMatches,
  notifications,
  pushDeliveries,
  friends,
  ownerFundLedger,
  ownerFunds,
  ownerItems,
  ownerTeams,
  cupEntries,
  teamLiveMatches,
  teamMatches,
} from '../db/schema.js';
import { rebuildStaleAchievements } from '../team/ownerAchievements.js';
import { createTestD1, spyDb, type TestD1 } from '../test/d1.js';
import { callJson, deleteProfile, issueCookie, issueGoogleCookie } from '../test/http.js';
import { addAppPushDevice } from '../test/push.js';
import { runPersonalPush } from '../push/personal.js';
import { finishStaleLive } from '../team/liveMatch.js';
import { applySeasonSchedule, closeSeasonSchedule } from '@offside/contracts/service-seasons';
import { forgetSeasonSchedule, saveSeasonSchedule } from '../seasonSchedule.js';

const GetRes = successEnvelope(OwnerTeamResponseSchema);
const PutRes = successEnvelope(PutOwnerTeamResponseSchema);
const OppRes = successEnvelope(TeamOpponentsResponseSchema);
const PlayRes = successEnvelope(PlayTeamMatchResponseSchema);
const MatchesRes = successEnvelope(TeamMatchesResponseSchema);
const AchRes = successEnvelope(ClubAchievementsResponseSchema);
const AchRankRes = successEnvelope(AchRankResponseSchema);
const FriendsRes = successEnvelope(FriendsResponseSchema);
const FriendReqRes = successEnvelope(FriendRequestResponseSchema);
const FriendDelRes = successEnvelope(FriendRemoveResponseSchema);
const FriendlyRes = successEnvelope(PlayFriendlyResponseSchema);
const TeamProfileRes = successEnvelope(TeamProfileResponseSchema);
const StatsRes = successEnvelope(TeamStatsResponseSchema);
const RankRes = successEnvelope(TeamRankResponseSchema);
const DivRes = successEnvelope(TeamDivisionsResponseSchema);

type Pos = 'FW' | 'MF' | 'DF' | 'GK';
let seq = 0;

describe('/v1/owner-team (T-10-092 구단주 팀)', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
    // 기본은 프리시즌(팀 시즌 0) — 시즌 1 개막 뒤에도 테스트가 같은 시즌을 보게 시각을 고정한다.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-30T00:00:00.000Z'));
  });
  afterEach(async () => {
    vi.useRealTimers();
    applySeasonSchedule([]);
    forgetSeasonSchedule();
    await ctx.dispose();
  });

  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(ctx.env, method, path, opts);
  const idem = () => ({ 'Idempotency-Key': `team-match-${++seq}-key` });
  /** T-11-510 시즌 1을 10-31 00:00(KST)에 마감하고 시즌 2 첫날로 옮긴다. */
  async function toSeason2() {
    await saveSeasonSchedule(ctx.env.DB, closeSeasonSchedule(1, '2026-10-30T15:00:00.000Z', false));
    vi.setSystemTime(new Date('2026-11-01T03:00:00.000Z'));
  }

  /** 이 프로필의 커리어를 바로 넣는다(은퇴 업로드 검증은 careers.test가 본다). */
  async function addCareer(
    profileId: string,
    over: {
      pos?: Pos;
      dpos?: string | null;
      peak?: number;
      status?: 'active' | 'retired';
      publicName?: string | null;
      nation?: string | null;
      roles?: Record<string, number>;
      serviceSeason?: number | null;
    } = {},
  ) {
    const id = crypto.randomUUID();
    const now = '2026-09-28T00:00:00.000Z';
    const retired = (over.status ?? 'retired') === 'retired';
    await ctx.db.insert(careers).values({
      id,
      profileId,
      pos: over.pos ?? 'FW',
      nation: over.nation ?? null,
      dpos: over.dpos ?? null,
      foot: '오른발',
      type: 'poacher',
      trait: 'late',
      startYear: 2026,
      status: over.status ?? 'retired',
      appVersion: '1.0.0',
      createdAt: now,
      updatedAt: now,
      retiredAt: retired ? now : null,
      retireAge: retired ? 34 : null,
      peak: retired ? (over.peak ?? 80) : null,
      legendScore: retired ? 300 : null,
      shirtNumber: 9,
      publicName: over.publicName ?? null,
      serviceSeason: over.serviceSeason === undefined ? 0 : over.serviceSeason,
      peakProfile: over.roles
        ? JSON.stringify({
            attrs: { pac: 80, sho: 70, pas: 70, dri: 75, def: 60, phy: 70 },
            roles: over.roles,
          })
        : null,
    });
    // T-11-080 팀에 넣을 수 있는 건 카드다(은퇴 업로드가 만든다).
    if (retired)
      await ctx.db.insert(cards).values({
        careerId: id,
        ownerId: profileId,
        serviceSeason: over.serviceSeason ?? 0,
        pos: over.pos ?? 'FW',
        dpos: over.dpos ?? null,
        nation: over.nation ?? null,
        number: 9,
        peak: over.peak ?? 80,
        legendScore: 300,
        peakProfile: over.roles
          ? JSON.stringify({
              attrs: { pac: 80, sho: 70, pas: 70, dri: 75, def: 60, phy: 70 },
              roles: over.roles,
            })
          : null,
        retireValue: 0,
        createdAt: now,
        updatedAt: now,
      });
    return id;
  }

  const slots = (...ids: (string | null)[]) => [...ids, ...Array(11 - ids.length).fill(null)];
  const putTeam = (cookie: string, body: Record<string, unknown>) =>
    call('PUT', '/v1/owner-team', {
      cookie,
      body: { name: '우리 FC', manager: '김감독', formation: '4-3-3', ...body },
    });

  /** 구단주 한 명과 선수 n명(공격수)으로 만든 팀. */
  async function ownerWithTeam(
    n: number,
    peak = 80,
    publicName: string | null = null,
    serviceSeason = 0,
  ) {
    const who = await issueGoogleCookie(ctx, { nickname: `구단주${++seq}` });
    const ids: string[] = [];
    for (let i = 0; i < n; i++)
      ids.push(await addCareer(who.profileId, { peak, publicName, serviceSeason }));
    // 공격 세 자리(9·10·8번 칸)부터 채운다.
    const order = [9, 8, 10, 7, 6, 5, 1, 2, 3, 4, 0];
    const s: (string | null)[] = Array(11).fill(null);
    ids.forEach((id, i) => (s[order[i]!] = id));
    const res = await putTeam(who.cookie, { slots: s, name: `팀${seq}` });
    expect(res.status).toBe(200);
    return { ...who, ids, team: PutRes.parse(await res.json()).data.team };
  }

  it('achievement notifications keep scores/groups without counting global ranks', async () => {
    const me = await issueGoogleCookie(ctx);
    const full = AchRes.parse(
      await (
        await callJson(ctx.env, 'GET', '/v1/owner-team/achievements', { cookie: me.cookie })
      ).json(),
    ).data;
    const spy = spyDb(ctx.env.DB);
    const res = await callJson(
      { ...ctx.env, DB: spy.DB },
      'GET',
      '/v1/owner-team/achievement-notifications',
      { cookie: me.cookie },
    );
    expect(res.status).toBe(200);
    const brief = successEnvelope(ClubAchievementNotificationsSchema).parse(await res.json()).data;
    expect(brief).toEqual({ season: full.season, groups: full.groups, score: full.score });
    expect(spy.seen.filter((q) => /count\(\*\).*owner_achievements/i.test(q))).toHaveLength(0);
    const anon = await issueCookie(ctx);
    expect(
      (
        await callJson(ctx.env, 'GET', '/v1/owner-team/achievement-notifications', {
          cookie: anon.cookie,
        })
      ).status,
    ).toBe(403);
  });

  it('세션이 없으면 401, 익명 프로필은 403 GOOGLE_LOGIN_REQUIRED', async () => {
    expect((await call('GET', '/v1/owner-team')).status).toBe(401);
    const anon = await issueCookie(ctx);
    for (const [method, path] of [
      ['GET', '/v1/owner-team'],
      ['PUT', '/v1/owner-team'],
      ['GET', '/v1/owner-team/opponents'],
      ['GET', '/v1/owner-team/matches'],
      ['GET', '/v1/owner-team/stats'],
      ['GET', '/v1/owner-team/achievements'],
    ] as const) {
      const res = await call(method, path, { cookie: anon.cookie, body: {} });
      expect(res.status, `${method} ${path}`).toBe(403);
      const err = ErrorEnvelopeSchema.parse(await res.json()).error;
      expect(err.code).toBe('FORBIDDEN');
      expect(err.details).toEqual({ reason: 'GOOGLE_LOGIN_REQUIRED' });
    }
  });

  it('팀이 없으면 빈 목록과 내 은퇴 선수만(뛰는 중·남의 선수 제외) 돌려준다', async () => {
    const me = await issueGoogleCookie(ctx);
    const a = await addCareer(me.profileId, { peak: 88, publicName: '공개 선수' });
    const b = await addCareer(me.profileId, { pos: 'GK', peak: 70 });
    await addCareer(me.profileId, { status: 'active' });
    const other = await issueGoogleCookie(ctx);
    await addCareer(other.profileId);
    const res = await call('GET', '/v1/owner-team', { cookie: me.cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    const data = GetRes.parse(await res.json()).data;
    expect(data).toMatchObject({
      season: 0,
      current: 0,
      seasons: [{ id: 0, name: '프리시즌' }],
      team: null,
      lastManager: null,
    });
    expect(data.matchesLeft).toBe(TEAM_MATCHES_PER_DAY);
    expect(data.players.map((p) => p.careerId)).toEqual([a, b]);
    expect(data.players[0]).toMatchObject({
      pos: 'FW',
      dpos: null,
      peak: 88,
      publicName: '공개 선수',
    });
  });

  it('선수 카드 초상에 은퇴 때 저장한 꾸미기를 싣고 옛 선수는 코드를 생략한다', async () => {
    const me = await issueGoogleCookie(ctx);
    const custom = await addCareer(me.profileId, { peak: 88 });
    const old = await addCareer(me.profileId, { peak: 70 });
    await ctx.db.update(careers).set({ look: 's5h6y2g2' }).where(eq(careers.id, custom));
    const data = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(data.players.find((p) => p.careerId === custom)?.look).toBe('s5h6y2g2');
    expect(data.players.find((p) => p.careerId === old)?.look).toBeUndefined();
  });

  it('T-10-091 세부 포지션이 있는 선수는 제자리에서 적합도 1.0, 다른 세부 자리에서 0.9', async () => {
    const me = await issueGoogleCookie(ctx);
    const w = await addCareer(me.profileId, { peak: 80, dpos: 'W' });
    const data = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(data.players[0]).toMatchObject({ careerId: w, dpos: 'W' });
    // 4-3-3의 8번 칸은 W, 9번 칸은 ST.
    const res = await putTeam(me.cookie, { slots: slots(...Array(8).fill(null), w) });
    const team = PutRes.parse(await res.json()).data.team;
    expect(team.slots[8]).toMatchObject({ careerId: w, rating: 80, fit: 1 });
    const moved = await putTeam(me.cookie, { slots: slots(...Array(9).fill(null), w) });
    expect(PutRes.parse(await moved.json()).data.team.slots[9]).toMatchObject({
      rating: 72,
      fit: 0.9,
    });
  });

  it('추정 능력치 백필은 카드에서만 보이고 기존 편성과 경기 실력을 바꾸지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    const fw = await addCareer(me.profileId, { peak: 80 });
    const teamBefore = PutRes.parse(
      await (await putTeam(me.cookie, { slots: slots(null, null, fw) })).json(),
    ).data.team;
    const attrs = { pac: 83, sho: 86, pas: 65, dri: 76, def: 35, phy: 72 };
    await ctx.db
      .update(careers)
      .set({
        cardAttrsJson: JSON.stringify({ v: 1, source: 'estimated', attrs }),
      })
      .where(eq(careers.id, fw));
    const data = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(data.players[0]).toMatchObject({ attrs, attrsEstimated: true, roles: null });
    expect(data.team).toEqual(teamBefore);
    const [stored] = await ctx.db.select().from(careers).where(eq(careers.id, fw));
    expect(stored).toMatchObject({ peak: 80, peakProfile: null, legendScore: 300 });
  });

  it('원본 능력치가 추정치보다 우선하고 모양이 잘못된 추정치는 표시하지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    const roles = { GK: 22, CB: 83, FB: 79, DM: 74, CM: 66, AM: 58, W: 55, ST: 52 };
    const original = await addCareer(me.profileId, { peak: 90, roles });
    const invalid = await addCareer(me.profileId, { peak: 80 });
    const estimate = JSON.stringify({
      v: 1,
      source: 'estimated',
      attrs: { pac: 99, sho: 99, pas: 99, dri: 99, def: 99, phy: 99 },
    });
    await ctx.db.update(careers).set({ cardAttrsJson: estimate }).where(eq(careers.id, original));
    // T-11-080 카드 기준가는 cards에서 붙인다(소급 전이면 null).
    await ctx.db.update(cards).set({ cardValue: 123_000 }).where(eq(cards.careerId, original));
    await ctx.db
      .update(careers)
      .set({ cardAttrsJson: JSON.stringify({ v: 1, source: 'estimated', attrs: { pac: 120 } }) })
      .where(eq(careers.id, invalid));
    const data = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(data.players.find((p) => p.careerId === original)).toMatchObject({
      cardValue: 123_000,
      attrsEstimated: false,
      roles,
      attrs: { pac: 80, sho: 70 },
    });
    expect(data.players.find((p) => p.careerId === invalid)).toMatchObject({
      cardValue: null,
      attrsEstimated: false,
      attrs: null,
      roles: null,
    });
  });

  it('T-10-092 최고 시점 능력치가 있으면 자리마다 그 자리 실력으로 뛰고, 팀 줄 힘을 돌려준다', async () => {
    const me = await issueGoogleCookie(ctx);
    const roles = { GK: 22, CB: 83, FB: 79, DM: 74, CM: 66, AM: 58, W: 55, ST: 52 };
    const cb = await addCareer(me.profileId, { pos: 'DF', dpos: 'CB', peak: 82, roles });
    const data = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(data.players[0]).toMatchObject({ careerId: cb, roles, nation: 'KR' });
    // 4-3-3: 1번 칸 FB, 2번 칸 CB, 5번 칸 DM.
    const res = await putTeam(me.cookie, { slots: slots(null, cb) });
    const team = PutRes.parse(await res.json()).data.team;
    expect(team.slots[1]).toMatchObject({ slot: 'FB', rating: 79, fit: 0.96, nation: 'KR' });
    const moved = PutRes.parse(
      await (await putTeam(me.cookie, { slots: slots(null, null, cb) })).json(),
    ).data.team;
    expect(moved.slots[2]).toMatchObject({ slot: 'CB', rating: 83, fit: 1.01 }); // T-11-197 최고 OVR 82 + 2까지
    expect(moved.lines.def).toBeGreaterThan(moved.lines.atk);
    expect(moved.lines.gk).toBe(YOUTH_OVR);
  });

  it('시즌 1 기존 FB 선수는 팀에서 LB로 저장해도 원본과 옛 역할별 실력이 유지된다', async () => {
    vi.setSystemTime(new Date('2026-10-11T00:00:00.000Z'));
    const me = await issueGoogleCookie(ctx);
    const roles = { GK: 22, CB: 73, FB: 79, DM: 74, CM: 66, AM: 58, W: 55, ST: 52 };
    const id = await addCareer(me.profileId, {
      pos: 'DF',
      dpos: 'FB',
      peak: 82,
      roles,
      serviceSeason: 1,
    });
    const layout = positionedLayout(presetLayout('4-3-3'));
    const res = await putTeam(me.cookie, { slots: slots(null, id), layout });
    expect(res.status).toBe(200);
    const team = PutRes.parse(await res.json()).data.team;
    expect(team.slots[1]).toMatchObject({ slot: 'LB', rating: 79 });
    const mine = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(mine.players.find((p) => p.careerId === id)).toMatchObject({ dpos: 'FB', roles });
    expect(mine.team?.layout).toEqual(layout);
    const [stored] = await ctx.db.select().from(careers).where(eq(careers.id, id));
    expect(stored?.dpos).toBe('FB');
  });

  it('자유 배치와 로고를 저장하고 공개 프로필·경기에 같은 자리 실력을 쓴다', async () => {
    const me = await issueGoogleCookie(ctx);
    const roles = { GK: 22, CB: 83, FB: 79, DM: 74, CM: 66, AM: 58, W: 55, ST: 52 };
    const cb = await addCareer(me.profileId, {
      pos: 'DF',
      dpos: 'CB',
      peak: 82,
      roles,
      nation: 'BR',
    });
    const layout = presetLayout('4-3-3');
    layout[2] = { x: 50, y: 60, slot: 'DM' };
    const logo = { shape: 'r', pattern: 'sash', text: 'FC', bg: '#174386', fg: '#ffffff' };
    const ids = slots(null, null, cb);
    const res = await putTeam(me.cookie, { slots: ids, layout, logo });
    expect(res.status).toBe(200);
    const team = PutRes.parse(await res.json()).data.team;
    expect(team).toMatchObject({ layout, logo });
    expect(team.slots[2]).toMatchObject({ slot: 'DM', rating: 74, nation: 'BR' });
    expect(team.slots[0]?.nation).toBeNull();
    const mine = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(mine.players.find((p) => p.careerId === cb)?.nation).toBe('BR');
    expect(mine.team?.slots[2]?.nation).toBe('BR');
    const profile = successEnvelope(TeamProfileResponseSchema).parse(
      await (await call('GET', `/v1/teams/${team.id}`)).json(),
    ).data.team;
    expect(profile).toMatchObject({ layout, logo });
    expect(profile.slots[2]).toMatchObject({ slot: 'DM', rating: 74, nation: 'BR' });
    // T-11-165 선발 선수 카드(확대 카드용). 구단주만의 값(기준가 · 직접 키움 · 매물)은 싣지 않는다.
    expect(profile.players).toHaveLength(1);
    expect(profile.players![0]).toMatchObject({
      careerId: cb,
      pos: 'DF',
      peak: 82,
      nation: 'BR',
      roles,
    });
    expect(profile.players![0]).not.toHaveProperty('cardValue');
    expect(profile.players![0]).not.toHaveProperty('raised');
    expect(profile.players![0]).not.toHaveProperty('listing');
    const rival = await ownerWithTeam(1);
    const rivalLogo = { ...logo, text: 'RV', bg: '#a52e37' };
    await ctx.db
      .update(ownerTeams)
      .set({ logoJson: JSON.stringify(rivalLogo) })
      .where(eq(ownerTeams.id, rival.team.id));
    const ranking = successEnvelope(TeamRankResponseSchema).parse(
      await (await call('GET', '/v1/teams')).json(),
    ).data.items;
    expect(ranking.find((t) => t.teamId === team.id)?.logo).toEqual(logo);
    const opponents = OppRes.parse(
      await (await call('GET', '/v1/owner-team/opponents', { cookie: me.cookie })).json(),
    ).data.items;
    expect(opponents.find((t) => t.teamId === rival.team.id)?.logo).toEqual(rivalLogo);
    await rebuildStaleAchievements(ctx.db, new Date().toISOString());
    const achievements = AchRankRes.parse(
      await (await call('GET', '/v1/achievements/ranking')).json(),
    ).data.items;
    expect(achievements.find((r) => r.team?.id === team.id)?.team?.logo).toEqual(logo);
    const match = PlayRes.parse(
      await (
        await call('POST', '/v1/owner-team/matches', {
          cookie: me.cookie,
          headers: idem(),
          body: { opponentTeamId: rival.team.id },
        })
      ).json(),
    ).data.match;
    expect(match.home.ovr).toBe(team.ovr);
    // T-11-379 방금 치른 경기에는 두 팀 기대 득점과 줄 힘이 붙는다.
    expect(match.home.xg).toBeGreaterThan(0);
    expect(match.away.lines).toMatchObject({ atk: expect.any(Number), gk: expect.any(Number) });
    expect(match.home.logo).toEqual(logo);
    expect(match.away.logo).toEqual(rivalLogo);
    // 로고를 저장하지 않았던 옛 경기에도 현재 로고를 붙인다. 경기 원본은 덮어쓰지 않는다.
    const [storedBefore] = await ctx.db
      .select()
      .from(teamMatches)
      .where(eq(teamMatches.id, match.id));
    expect(JSON.parse(storedBefore!.detailJson).home).not.toHaveProperty('logo');
    // T-11-518 랭크 경기는 두 팀 선발 명단(커리어 id → 자리)을 남기고, 공개 응답에는 싣지 않는다.
    const xi = JSON.parse(storedBefore!.detailJson).home.xi as Record<string, string>;
    expect(Object.keys(xi).length).toBeGreaterThan(0);
    expect(match.home).not.toHaveProperty('xi');
    const nextLogo = { ...logo, text: 'NEW' };
    await ctx.db
      .update(ownerTeams)
      .set({ logoJson: JSON.stringify(nextLogo) })
      .where(eq(ownerTeams.id, team.id));
    const history = MatchesRes.parse(
      await (await call('GET', '/v1/owner-team/matches', { cookie: me.cookie })).json(),
    ).data.items;
    expect(history[0]!.home.logo).toEqual(nextLogo);
    expect(history[0]!.away.logo).toEqual(rivalLogo);
    const [storedAfter] = await ctx.db
      .select()
      .from(teamMatches)
      .where(eq(teamMatches.id, match.id));
    expect(storedAfter!.detailJson).toBe(storedBefore!.detailJson);
    await ctx.db
      .update(ownerTeams)
      .set({ logoJson: JSON.stringify(logo) })
      .where(eq(ownerTeams.id, team.id));
    // 옛 앱이 새 필드를 생략해도 저장된 값은 보존한다.
    const legacy = PutRes.parse(await (await putTeam(me.cookie, { slots: ids })).json()).data.team;
    expect(legacy).toMatchObject({ layout, logo });
    // 명시적 null은 기본 배치/로고로 되돌린다.
    const reset = PutRes.parse(
      await (await putTeam(me.cookie, { slots: ids, layout: null, logo: null })).json(),
    ).data.team;
    expect(reset).toMatchObject({ layout: null, logo: null });
    expect(reset.slots[2]).toMatchObject({ slot: 'CB', rating: 83 });
  });

  it('T-11-269 경기 기록을 커서로 이어 받고, 시즌 통계는 우리 쪽 골 · 도움과 날짜별 · 상대별 전적을 센다', async () => {
    const me = await ownerWithTeam(2, 80, '김골잡');
    const rival = await ownerWithTeam(1);
    const third = await ownerWithTeam(1);
    const [striker, winger] = me.ids as [string, string];
    const side = (t: { id: string; name: string }, owner: string) => ({
      teamId: t.id,
      name: t.name,
      owner,
      formation: '4-3-3',
      ovr: 80,
    });
    const ref = (careerId: string | null, anon = '익명의 공격수 No.9') => ({ careerId, anon });
    let n = 0;
    /** 경기 하나를 바로 넣는다(내가 건 경기면 home, 받은 경기면 away). at은 UTC ISO. */
    async function addMatch(
      opp: typeof rival,
      mineHome: boolean,
      my: number,
      their: number,
      at: string,
      events: {
        side: 'home' | 'away';
        scorer: ReturnType<typeof ref>;
        assist: ReturnType<typeof ref> | null;
      }[] = [],
    ) {
      const mine = side(me.team, '김감독');
      const other = side(opp.team, '상대 감독');
      await ctx.db.insert(teamMatches).values({
        id: `m${String(++n).padStart(3, '0')}`,
        profileId: mineHome ? me.profileId : opp.profileId,
        homeTeamId: mineHome ? me.team.id : opp.team.id,
        awayTeamId: mineHome ? opp.team.id : me.team.id,
        homeGoals: mineHome ? my : their,
        awayGoals: mineHome ? their : my,
        detailJson: JSON.stringify({
          home: mineHome ? mine : other,
          away: mineHome ? other : mine,
          events: events.map((e) => ({ minute: 10, ...e })),
        }),
        createdAt: at,
      });
    }
    // 한국 시각 9/29(UTC 9/28 15:00~): 받은 경기 2:1 승. 9/30: 건 경기 3:0 승 · 0:1 패 · 1:1 무(다른 상대).
    await addMatch(rival, false, 2, 1, '2026-09-28T16:00:00.000Z', [
      { side: 'away', scorer: ref(striker), assist: ref(winger) },
      { side: 'away', scorer: ref(null, '유스 선수'), assist: null },
      { side: 'home', scorer: ref(rival.ids[0]!), assist: null },
    ]);
    await addMatch(rival, true, 3, 0, '2026-09-29T15:30:00.000Z', [
      { side: 'home', scorer: ref(striker), assist: null },
      { side: 'home', scorer: ref(striker), assist: ref(winger) },
      { side: 'home', scorer: ref(winger), assist: ref(striker) },
    ]);
    await addMatch(rival, true, 0, 1, '2026-09-29T16:00:00.000Z', [
      { side: 'away', scorer: ref(rival.ids[0]!), assist: null },
    ]);
    await addMatch(third, true, 1, 1, '2026-09-29T17:00:00.000Z', [
      { side: 'home', scorer: ref(null, '유스 선수'), assist: null },
      { side: 'away', scorer: ref(third.ids[0]!), assist: null },
    ]);
    const stats = StatsRes.parse(
      await (await call('GET', '/v1/owner-team/stats', { cookie: me.cookie })).json(),
    ).data;
    expect(stats).toMatchObject({ season: 0, matches: 4, capped: false });
    expect(stats.total).toEqual({ w: 2, d: 1, l: 1, gf: 6, ga: 3 });
    // 옛 경기(선발 명단 없음)는 출전을 세지 않는다(T-11-518).
    expect(stats.xiMatches).toBe(0);
    expect(stats.players).toEqual([
      { careerId: striker, name: '김골잡', goals: 3, assists: 1, apps: 0 },
      { careerId: winger, name: '김골잡', goals: 1, assists: 2, apps: 0 },
      { careerId: null, name: '유스 선수', goals: 2, assists: 0, apps: 0 },
    ]);
    expect(stats.days).toEqual([
      { day: '2026-09-30', w: 1, d: 1, l: 1, gf: 4, ga: 2 },
      { day: '2026-09-29', w: 1, d: 0, l: 0, gf: 2, ga: 1 },
    ]);
    expect(stats.opponents.map((o) => [o.teamId, o.w, o.d, o.l, o.gf, o.ga])).toEqual([
      [rival.team.id, 2, 0, 1, 5, 2],
      [third.team.id, 0, 1, 0, 1, 1],
    ]);
    // 상대 쪽에서 보면 그 팀 쪽 골만 센다.
    const theirs = StatsRes.parse(
      await (await call('GET', '/v1/owner-team/stats', { cookie: rival.cookie })).json(),
    ).data;
    expect(theirs.total).toEqual({ w: 1, d: 0, l: 2, gf: 2, ga: 5 });
    expect(theirs.players.map((p) => [p.careerId, p.goals])).toEqual([[rival.ids[0], 2]]);
    // T-11-358 흐름 요약: 최신이 앞, 지금 1무, 가장 길게 2연승, 건 경기 · 받은 경기, 가장 큰 승패. 친선 · 컵은 아직 0.
    expect(stats.summary).toEqual({
      form: ['d', 'l', 'w', 'w'],
      streak: { kind: 'd', n: 1 },
      bestWinStreak: 2,
      home: { w: 1, d: 1, l: 1, gf: 4, ga: 2 },
      away: { w: 1, d: 0, l: 0, gf: 2, ga: 1 },
      biggestWin: { opponent: rival.team.name, gf: 3, ga: 0, at: '2026-09-29T15:30:00.000Z' },
      biggestLoss: { opponent: rival.team.name, gf: 0, ga: 1, at: '2026-09-29T16:00:00.000Z' },
      friendly: { w: 0, d: 0, l: 0, gf: 0, ga: 0 },
      cup: { w: 0, d: 0, l: 0, gf: 0, ga: 0 },
    });
    expect(theirs.summary).toMatchObject({ form: ['w', 'l', 'l'], streak: { kind: 'w', n: 1 } });
    // T-11-379 기대 득점이 없는 옛 경기는 리포트에 세지 않는다.
    expect(stats.report).toMatchObject({ matches: 0, xgFor: 0, formations: [] });
    // 친선전(받은 경기 0:2 패 · 건 경기 1:1 무)과 컵(승부차기 승 · 패 · 기권 · 아직 안 치른 경기)은 합계로 센다.
    const friendly = (id: string, home: typeof me, away: typeof me, hg: number, ag: number) =>
      ctx.db.insert(friendMatches).values({
        id,
        profileId: home.profileId,
        opponentId: away.profileId,
        homeTeamId: home.team.id,
        awayTeamId: away.team.id,
        homeGoals: hg,
        awayGoals: ag,
        detailJson: '{}',
        createdAt: '2026-09-29T18:00:00.000Z',
      });
    await friendly('f1', rival, me, 2, 0);
    await friendly('f2', me, third, 1, 1);
    const cup = (
      slot: number,
      home: string | null,
      away: string | null,
      hg: number | null,
      ag: number | null,
      winner: string | null,
      forfeit = 0,
    ) =>
      ctx.db.insert(cupMatches).values({
        id: `c${slot}`,
        cupId: 'cup1',
        round: 'r16',
        slot,
        homeTeamId: home,
        awayTeamId: away,
        at: '2026-09-29T12:00:00.000Z',
        playedAt: hg === null ? null : '2026-09-29T12:00:00.000Z',
        homeGoals: hg,
        awayGoals: ag,
        winnerTeamId: winner,
        forfeit,
      });
    await cup(1, me.team.id, rival.team.id, 1, 1, me.team.id);
    await cup(2, third.team.id, me.team.id, 2, 0, third.team.id);
    await cup(3, me.team.id, null, 3, 0, me.team.id, 1);
    await cup(4, rival.team.id, me.team.id, null, null, null);
    const kinds = StatsRes.parse(
      await (await call('GET', '/v1/owner-team/stats', { cookie: me.cookie })).json(),
    ).data.summary!;
    expect(kinds.friendly).toEqual({ w: 0, d: 1, l: 1, gf: 1, ga: 3 });
    expect(kinds.cup).toEqual({ w: 1, d: 0, l: 1, gf: 1, ga: 3 });

    // 경기 기록: 25경기 더(같은 시각 2경기 포함) → 10 · 20경기 쪽으로 빠짐없이 겹침 없이 이어 받는다.
    for (let i = 0; i < 25; i++)
      await addMatch(
        rival,
        i % 2 === 0,
        1,
        0,
        `2026-09-29T18:${String(Math.min(i, 23)).padStart(2, '0')}:00.000Z`,
      );
    const page = async (cursor?: string) =>
      MatchesRes.parse(
        await (
          await call(
            'GET',
            `/v1/owner-team/matches${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
            {
              cookie: me.cookie,
            },
          )
        ).json(),
      ).data;
    const first = await page();
    expect(first.items).toHaveLength(10);
    const second = await page(first.next!);
    expect(second.items).toHaveLength(19);
    expect(second.next).toBeNull();
    const ids = [...first.items, ...second.items].map((m) => m.id);
    expect(new Set(ids).size).toBe(29);
    expect(ids.at(-1)).toBe('m001');
    const bad = await call('GET', '/v1/owner-team/matches?cursor=nope', { cookie: me.cookie });
    expect(bad.status).toBe(400);
  });

  it('유효하지 않은 좌표·자리 및 큰 이미지 로고는 저장하지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    for (const point of [
      { x: 50, y: 95, slot: 'GK' },
      { x: 50, y: 30, slot: 'GK' },
      { x: 50, y: 60, slot: 'CB' },
    ]) {
      const layout = presetLayout('4-3-3');
      layout[point.slot === 'GK' ? 0 : 2] = point as (typeof layout)[number];
      expect((await putTeam(me.cookie, { slots: slots(), layout })).status).toBe(400);
    }
    const logo = {
      shape: 's',
      pattern: 'plain',
      text: 'FC',
      bg: '#1c4a35',
      fg: '#f0b437',
      img: `data:image/webp;base64,${'A'.repeat(16000)}`,
    };
    expect((await putTeam(me.cookie, { slots: slots(), logo })).status).toBe(400);
    expect(await ctx.db.select().from(ownerTeams)).toHaveLength(0);
  });

  it.each([
    { label: '기본 배치', free: false, cb: 99, dm: 70, youth: false, done: true, fit: 1 },
    { label: '자유배치 미달성 회귀', free: true, cb: 70, dm: 99, youth: false, done: true, fit: 1 },
    {
      label: '자유배치 잘못된 달성 회귀',
      free: true,
      cb: 99,
      dm: 70,
      youth: false,
      done: false,
      fit: 0.71,
    },
    {
      label: '1.00 바로 아래 경계',
      free: true,
      cb: 99,
      dm: 98,
      youth: false,
      done: false,
      fit: 0.99,
    },
    { label: '유스 적합도 1 제외', free: true, cb: 70, dm: 99, youth: true, done: false, fit: 1 },
  ])('$label: 실제 팀 자리와 업적의 적합도 판정을 일치시킨다', async (scenario) => {
    const me = await issueGoogleCookie(ctx);
    const group = DETAIL_GROUP;
    const ids: (string | null)[] = [];
    for (const [i, role] of FORMATIONS['4-3-3'].entries()) {
      const roles = { GK: 70, CB: 70, FB: 70, DM: 70, CM: 70, AM: 70, W: 70, ST: 70, [role]: 99 };
      if (i === 2) Object.assign(roles, { CB: scenario.cb, DM: scenario.dm });
      ids.push(await addCareer(me.profileId, { pos: group[role], peak: 99, roles }));
    }
    if (scenario.youth) ids[10] = null;
    const layout = presetLayout('4-3-3');
    layout[2] = { x: 50, y: 60, slot: 'DM' };
    const res = await putTeam(me.cookie, { slots: ids, ...(scenario.free ? { layout } : {}) });
    expect(res.status).toBe(200);
    const saved = PutRes.parse(await res.json()).data.team;
    expect(saved.slots[2]?.fit).toBe(scenario.fit);
    const shown = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data.team!;
    expect(shown.slots.map((s) => s.fit)).toEqual(saved.slots.map((s) => s.fit));
    const ach = AchRes.parse(
      await (await call('GET', '/v1/owner-team/achievements', { cookie: me.cookie })).json(),
    ).data;
    expect(ach.groups.flatMap((g) => g.items).find((i) => i.id === 'team-fit')?.done).toBe(
      scenario.done,
    );
    expect(shown.slots.every((s) => s.careerId !== null && s.fit >= 1)).toBe(scenario.done);
  });

  it('구단 시즌 업적은 그 시즌에 처음 올라온 내 은퇴 선수와 그 시즌 팀으로 판정한다', async () => {
    const me = await issueGoogleCookie(ctx);
    await addCareer(me.profileId, { pos: 'GK', peak: 70 });
    const s1 = await addCareer(me.profileId, { pos: 'DF', dpos: 'CB', peak: 80, serviceSeason: 1 });
    await addCareer(me.profileId, { status: 'active' });
    const read = async (q = '') => {
      const res = await call('GET', `/v1/owner-team/achievements${q}`, { cookie: me.cookie });
      return { status: res.status, body: await res.json() };
    };
    const item = (d: { groups: { items: { id: string; done: boolean }[] }[] }, id: string) =>
      d.groups.flatMap((g) => g.items).find((i) => i.id === id);

    const pre = AchRes.parse((await read()).body).data;
    expect(pre).toMatchObject({ season: 0, players: 1, seasons: [{ id: 0 }] });
    expect(item(pre, 'retire-GK')?.done).toBe(true);
    expect(item(pre, 'retire-DF')?.done).toBe(false);
    expect(item(pre, 'all-dpos')).toBeUndefined();
    // 지금 시즌(프리시즌) — 팀이 없어도 팀 업적 목록은 보인다. T-11-028 선수 → 팀 → 구단주 → 감독 순(T-11-310 감독 업적 공개).
    expect(pre.groups.map((g) => g.id).slice(7)).toEqual(['team', 'race', 'owner', 'manager']);
    // T-11-026 3~5단계가 열렸다 — 잠긴 단계 없이 시즌 요약(국적·은퇴 나이·시즌 골)까지 읽어 판정한다.
    expect(pre.groups.filter((g) => g.locked).map((g) => g.id)).toEqual([]);
    // T-11-028 점수(첫 골키퍼 은퇴 10점)와 업적 랭킹 순위.
    expect(pre).toMatchObject({ score: 10, rank: 1, ranked: 1 });
    expect(pre.groups.map((g) => g.stage).slice(3, 6)).toEqual(['3단계', '4단계', '5단계']);
    expect(item(pre, 'one-club')?.done).toBe(false);
    expect(item(pre, 'age-40')).toMatchObject({ label: '40세까지 현역', done: false });
    expect((await read('?season=1')).status).toBe(400); // 아직 열리지 않은 시즌
    // T-11-106 ?lang=en이면 문구만 영어다(id·점수·판정은 같다).
    const preEn = AchRes.parse((await read('?lang=en')).body).data;
    expect(preEn).toMatchObject({ season: 0, score: 10, seasons: [{ id: 0, name: 'Preseason' }] });
    expect(preEn.groups.map((g) => g.id)).toEqual(pre.groups.map((g) => g.id));
    expect(preEn.groups.map((g) => g.stage).slice(3, 6)).toEqual(['Stage 3', 'Stage 4', 'Stage 5']);
    expect(item(preEn, 'retire-GK')).toMatchObject({ label: 'Retire a goalkeeper', done: true });
    expect(item(preEn, 'age-40')).toMatchObject({ label: 'Still playing at 40', done: false });
    expect(
      JSON.stringify(
        preEn.groups.flatMap((g) => [g.title, g.stage, ...g.items.map((i) => i.label)]),
      ),
    ).not.toMatch(/[가-힣]/);

    vi.setSystemTime(new Date('2026-10-10T00:00:00.000Z')); // 시즌 1
    await putTeam(me.cookie, { slots: slots(null, null, s1) });
    const cur = AchRes.parse((await read()).body).data;
    expect(cur).toMatchObject({ season: 1, players: 1 });
    expect(cur.seasons.map((x) => x.id)).toEqual([0, 1]);
    expect(item(cur, 'retire-DF')?.done).toBe(true);
    expect(item(cur, 'all-dpos')).toMatchObject({ cur: 1, max: 8 });
    expect(item(cur, 'team-one')?.done).toBe(true);
    // T-11-046 시즌 1 선수는 45세에 은퇴하므로 은퇴 직전까지 현역도 44세다.
    expect(item(cur, 'age-40')).toMatchObject({ label: '44세까지 현역', done: false });
    const past = AchRes.parse((await read('?season=0')).body).data;
    expect(past).toMatchObject({ season: 0, players: 1 });
    expect(past.groups.some((g) => g.id === 'team')).toBe(false); // 프리시즌에는 팀을 만들지 않았다
  });

  it('장기근속·원클럽은 직접 육성·은퇴·서비스 시즌·숨김 정책을 유지하며 저장된 id를 읽는다', async () => {
    const me = await issueGoogleCookie(ctx);
    const other = await issueGoogleCookie(ctx);
    const ids = [
      await addCareer(me.profileId, { status: 'active' }),
      await addCareer(me.profileId, { serviceSeason: 1 }),
      await addCareer(me.profileId),
      await addCareer(other.profileId),
    ];
    await ctx.db.update(careers).set({ hidden: 1 }).where(eq(careers.id, ids[2]!));
    // 이름 비공개는 hidden과 다르다. 구매 카드의 소유자는 육성자가 되지 않는다.
    await ctx.db.update(cards).set({ ownerId: me.profileId }).where(eq(cards.careerId, ids[3]!));
    const addSeasons = async (id: string, n: number, military = false) => {
      for (let i = 0; i < n; i++)
        await ctx.db.insert(careerSeasons).values({
          careerId: id,
          year: 2026 + i,
          age: 20 + i,
          club: i < 5 ? '옛 이름' : '새 이름',
          clubId: military && i >= 8 ? 'sangmu' : 'A',
          league: i < 5 ? 'K리그2' : 'K리그1',
          apps: 0,
          goals: 0,
          assists: 0,
          rating: 0,
          rank: '-',
          ovr: 70,
          honorsJson: '[]',
          mil: 0,
          eventsJson: '[]',
          createdAt: '2026-09-28T00:00:00.000Z',
        });
    };
    for (const id of ids) await addSeasons(id, 10);
    const read = async () =>
      AchRes.parse(
        await (await call('GET', '/v1/owner-team/achievements', { cookie: me.cookie })).json(),
      ).data;
    const feats = (d: Awaited<ReturnType<typeof read>>) =>
      d.groups.flatMap((g) => g.items).filter((i) => ['long-service', 'one-club'].includes(i.id));
    expect(feats(await read()).map((i) => i.done)).toEqual([false, false]);
    const military = await addCareer(me.profileId, { publicName: null });
    await addSeasons(military, 10, true);
    expect(feats(await read()).map((i) => i.done)).toEqual([true, false]);
    const ordinary = await addCareer(me.profileId, { publicName: null });
    await addSeasons(ordinary, 10);
    const after = await read();
    expect(feats(after).map((i) => i.done)).toEqual([true, true]);
    expect(feats(after).map((i) => i.points)).toEqual([50, 50]);
    // T-11-357 50점 위업은 보상 문턱(80점) 아래라 점수만 오른다 — 다시 읽어도 아이템이 생기지 않는다.
    expect(feats(after).map((i) => i.got)).toEqual([undefined, undefined]);
    const boosts = async () =>
      (await ctx.db.select().from(ownerItems).where(eq(ownerItems.profileId, me.profileId))).find(
        (r) => r.item === 'boost',
      )?.qty;
    expect(await boosts()).toBeUndefined();
    await read();
    expect(await boosts()).toBeUndefined();
    // 판매해도 원 육성자의 선수 업적은 기존처럼 남는다.
    await ctx.db
      .update(cards)
      .set({ ownerId: other.profileId })
      .where(eq(cards.careerId, ordinary));
    expect(feats(await read()).map((i) => i.done)).toEqual([true, true]);
  });

  it('T-11-147 현역 복무 시즌(mil)은 원클럽맨의 구단 수에서 빠지고 장기근속 재적에도 들지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    const id = await addCareer(me.profileId);
    for (let i = 0; i < 10; i++) {
      const army = i === 4 || i === 5;
      await ctx.db.insert(careerSeasons).values({
        careerId: id,
        year: 2026 + i,
        age: 20 + i,
        club: army ? '현역 복무' : 'A',
        clubId: army ? null : 'A',
        league: army ? '병역' : 'K리그1',
        apps: 0,
        goals: 0,
        assists: 0,
        rating: 0,
        rank: '-',
        ovr: 70,
        honorsJson: '[]',
        mil: army ? 1 : 0,
        eventsJson: '[]',
        createdAt: '2026-09-28T00:00:00.000Z',
      });
    }
    const d = AchRes.parse(
      await (await call('GET', '/v1/owner-team/achievements', { cookie: me.cookie })).json(),
    ).data;
    const done = (k: string) => d.groups.flatMap((g) => g.items).find((i) => i.id === k)?.done;
    expect(done('one-club')).toBe(true);
    expect(done('long-service')).toBe(false);
  });

  it('T-11-103 영입한 선수도 팀 업적에 들고, 방출하려고 선발을 비워도 그 시즌 팀 업적은 남는다', async () => {
    const teamOne = async (cookie: string) =>
      AchRes.parse(await (await call('GET', '/v1/owner-team/achievements', { cookie })).json())
        .data.groups.flatMap((g) => g.items)
        .find((i) => i.id === 'team-one')?.done;
    // 다른 구단주가 키운 선수를 영입했다(카드 주인만 바뀐다).
    const seller = await issueGoogleCookie(ctx);
    const buyer = await issueGoogleCookie(ctx);
    const bought = await addCareer(seller.profileId, { peak: 75 });
    await ctx.db.update(cards).set({ ownerId: buyer.profileId }).where(eq(cards.careerId, bought));
    const slots: (string | null)[] = Array(11).fill(null);
    slots[9] = bought;
    expect((await putTeam(buyer.cookie, { slots })).status).toBe(200);
    expect(await teamOne(buyer.cookie)).toBe(true);

    // 직접 키운 선수로 달성한 뒤 선발에서 빼고 방출했다.
    const owner = await ownerWithTeam(1);
    expect(await teamOne(owner.cookie)).toBe(true);
    expect((await putTeam(owner.cookie, { slots: Array(11).fill(null) })).status).toBe(200);
    const res = await call('POST', '/v1/cards/release', {
      cookie: owner.cookie,
      headers: { 'Idempotency-Key': `ach-release-${seq}-key` },
      body: { careerIds: owner.ids },
    });
    expect(res.status).toBe(200);
    expect(await teamOne(owner.cookie)).toBe(true);
  });

  it('같은 국적 업적: 대한민국 선수(국적 NULL로 저장) 11명이면 달성하고, 보상은 한 번만 준다', async () => {
    await toSeason2();
    const read = async (cookie: string) =>
      AchRes.parse(await (await call('GET', '/v1/owner-team/achievements', { cookie })).json())
        .data.groups.flatMap((g) => g.items)
        .find((i) => i.id === 'team-nation');
    const items = async (profileId: string) =>
      (await ctx.db.select().from(ownerItems).where(eq(ownerItems.profileId, profileId)))
        .map((r) => `${r.item}:${r.qty}`)
        .sort();
    const lineup = async (nations: (string | null)[]) => {
      const who = await issueGoogleCookie(ctx, { nickname: `구단주${++seq}` });
      const ids: string[] = [];
      for (const nation of nations)
        ids.push(await addCareer(who.profileId, { nation, serviceSeason: 2 }));
      const order = [9, 8, 10, 7, 6, 5, 1, 2, 3, 4, 0];
      const s: (string | null)[] = Array(11).fill(null);
      ids.forEach((id, i) => (s[order[i]!] = id));
      expect((await putTeam(who.cookie, { slots: s, name: `팀${seq}` })).status).toBe(200);
      return { ...who, ids, slots: s };
    };
    const korea = await lineup(Array(11).fill(null));
    // 업로드는 대한민국 국적을 싣지 않는다 → careers · cards.nation 모두 NULL.
    const stored = await ctx.db.select({ nation: cards.nation }).from(cards);
    expect(stored.map((r) => r.nation)).toEqual(Array(11).fill(null));
    const first = await read(korea.cookie);
    expect(first?.done).toBe(true);
    // 시즌 2 보상 표(achRewardAt(2, 80)): 80점 위업은 잠재력 강화권 1장.
    expect(first?.got).toEqual({ boost: 1, scout: 0 });
    const afterFirst = await items(korea.profileId);
    expect(afterFirst.length).toBeGreaterThan(0);
    // 다시 읽어도 보상이 또 생기지 않는다.
    expect((await read(korea.cookie))?.done).toBe(true);
    expect(await items(korea.profileId)).toEqual(afterFirst);
    // 그 시즌에 한 번 닿으면 다른 국적 선수로 바꿔도 남고, 보상도 그대로다.
    const jp = await addCareer(korea.profileId, { nation: 'JP', serviceSeason: 2 });
    const swapped = [...korea.slots];
    swapped[9] = jp;
    expect((await putTeam(korea.cookie, { slots: swapped })).status).toBe(200);
    expect((await read(korea.cookie))?.done).toBe(true);
    expect(await items(korea.profileId)).toEqual(afterFirst);

    // 예전 클라이언트가 'KR'을 실은 기록이 섞여도 대한민국이다.
    expect((await read((await lineup([...Array(10).fill(null), 'KR'])).cookie))?.done).toBe(true);
    // 다른 국적이 하나라도 섞이면 아니다.
    expect((await read((await lineup([...Array(10).fill(null), 'JP'])).cookie))?.done).toBe(false);
    expect((await read((await lineup(Array(11).fill('JP'))).cookie))?.done).toBe(true);
  });

  it('T-11-028 업적 랭킹: 시즌 점수 순, 닉네임과 그 시즌 팀 이름만 보인다', async () => {
    const a = await issueGoogleCookie(ctx);
    const b = await issueGoogleCookie(ctx);
    await addCareer(a.profileId, { pos: 'GK', peak: 70 });
    await addCareer(b.profileId, { pos: 'GK', peak: 70 });
    await addCareer(b.profileId, { pos: 'FW', peak: 70 });
    const st = await addCareer(b.profileId, { pos: 'DF', peak: 70 });
    await putTeam(b.cookie, { slots: slots(null, st) });
    // 점수는 업적 화면을 열 때(그리고 은퇴·팀 저장·경기 응답 뒤) 다시 센다.
    for (const who of [a, b])
      await call('GET', '/v1/owner-team/achievements', { cookie: who.cookie });

    const res = await call('GET', '/v1/achievements/ranking');
    expect(res.status).toBe(200);
    const body = AchRankRes.parse(await res.json()).data;
    expect(body).toMatchObject({ season: 0, page: 1, total: 2 });
    expect(body.items.map((i) => i.rank)).toEqual([1, 2]);
    expect(body.items[0]).toMatchObject({ players: 3, team: { name: expect.any(String) } });
    expect(body.items[0]!.score).toBeGreaterThan(body.items[1]!.score);
    expect(body.items[1]).toMatchObject({ players: 1, team: null, score: 10 });
    expect(JSON.stringify(body)).not.toContain(b.profileId);
  });

  it('T-11-028 매일 cron은 점수보다 새 은퇴·팀 기록이 있는 구단주만 다시 센다', async () => {
    const a = await issueGoogleCookie(ctx);
    const anon = await issueCookie(ctx);
    await addCareer(a.profileId, { pos: 'GK', peak: 70 });
    await addCareer(anon.profileId, { pos: 'GK', peak: 70 }); // 로그인하지 않은 프로필은 구단주가 아니다
    const db = ctx.db;
    const now = new Date().toISOString();
    expect(await rebuildStaleAchievements(db, now)).toEqual({ season: 0, refreshed: 1 });
    expect(await rebuildStaleAchievements(db, now)).toEqual({ season: 0, refreshed: 0 });
    vi.setSystemTime(new Date('2026-09-30T01:00:00.000Z'));
    const fw = await addCareer(a.profileId, { pos: 'FW', peak: 70 });
    await ctx.db
      .update(careers)
      .set({ retiredAt: new Date().toISOString() })
      .where(eq(careers.id, fw));
    expect(await rebuildStaleAchievements(db, new Date().toISOString())).toEqual({
      season: 0,
      refreshed: 1,
    });
    const body = AchRankRes.parse(
      await (await call('GET', '/v1/achievements/ranking')).json(),
    ).data;
    expect(body.items).toMatchObject([{ rank: 1, score: 20, players: 2 }]);
  });

  it('팀을 만들고 고친다 — 빈 자리는 유스 선수, 시즌마다 한 팀', async () => {
    const me = await issueGoogleCookie(ctx);
    const st = await addCareer(me.profileId, { peak: 90 });
    const gk = await addCareer(me.profileId, { pos: 'GK', peak: 80 });
    const created = await putTeam(me.cookie, {
      name: '  우리 FC  ',
      slots: slots(gk, ...Array(8).fill(null), st),
    });
    expect(created.status).toBe(200);
    const team = PutRes.parse(await created.json()).data.team;
    expect(team.name).toBe('우리 FC');
    expect(team.slots[0]).toMatchObject({ slot: 'GK', careerId: gk, rating: 76, fit: 0.95 });
    expect(team.slots[9]).toMatchObject({
      slot: 'ST',
      careerId: st,
      rating: 86,
      name: '익명의 공격수 No.9',
    });
    expect(team.slots[1]).toMatchObject({ careerId: null, name: '유스 선수', rating: YOUTH_OVR });
    expect(team.ovr).toBe(Math.round((76 + 86 + 9 * YOUTH_OVR) / 11));
    expect(team.record).toEqual({ w: 0, d: 0, l: 0 });

    // 같은 시즌에 다시 저장하면 같은 팀이 바뀐다(시즌마다 한 팀 — 포메이션·자리·감독).
    const updated = await putTeam(me.cookie, {
      formation: '3-5-2',
      manager: '박감독',
      slots: slots(null, null, null, null, null, null, null, null, null, st),
    });
    expect(updated.status).toBe(200);
    const after = PutRes.parse(await updated.json()).data.team;
    expect(after).toMatchObject({ id: team.id, formation: '3-5-2', manager: '박감독', season: 0 });
    const got = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    );
    expect(got.data.team!.id).toBe(team.id);
    expect(got.data.team!.slots[9]!.careerId).toBe(st);
    expect(got.data.team!.slots[0]!.careerId).toBeNull();
    expect(got.data.lastManager).toBe('박감독');
    expect(await ctx.db.select().from(ownerTeams)).toHaveLength(1);
  });

  it('T-11-217 팀 프리셋은 팀을 저장한 뒤에만 통째로 바꾸고, 팀 응답에 같이 온다', async () => {
    const me = await issueGoogleCookie(ctx);
    const st = await addCareer(me.profileId, { peak: 90 });
    const preset = {
      name: '수비 위주',
      formation: '3-5-2',
      slots: slots(null, null, null, null, null, null, null, null, null, st),
      layout: null,
    };
    const putPresets = (presets: unknown[]) =>
      call('PUT', '/v1/owner-team/presets', { cookie: me.cookie, body: { presets } });
    // 팀이 없으면 404.
    expect((await putPresets([preset])).status).toBe(404);
    await putTeam(me.cookie, { slots: slots(...Array(9).fill(null), st) });
    const saved = await putPresets([preset, { ...preset, name: '  공격  ', formation: '4-4-2' }]);
    expect(saved.status).toBe(200);
    const got = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    );
    expect(got.data.team!.presets!.map((p) => p.name)).toEqual(['수비 위주', '공격']);
    // 프리셋 저장은 팀 편성을 바꾸지 않고, 팀을 다시 저장해도 프리셋은 남는다.
    expect(got.data.team!.formation).toBe('4-3-3');
    const resaved = PutRes.parse(
      await (await putTeam(me.cookie, { slots: slots(...Array(9).fill(null), st) })).json(),
    );
    expect(resaved.data.team.presets).toHaveLength(2);
    // 6개 · 빈 이름은 거절, 빈 목록은 모두 지운다.
    expect((await putPresets(Array(6).fill(preset))).status).toBe(400);
    expect((await putPresets([{ ...preset, name: ' ' }])).status).toBe(400);
    expect((await putPresets([])).status).toBe(200);
    const [row] = await ctx.db.select().from(ownerTeams);
    expect(row!.presetsJson).toBeNull();
  });

  it('시즌마다 새 팀 — 앞 시즌 선수는 와일드카드로 넣고(T-11-114), 지난 시즌 팀은 그대로 남는다', async () => {
    const me = await issueGoogleCookie(ctx);
    const pre = await addCareer(me.profileId, { peak: 90 });
    const s1 = await addCareer(me.profileId, { peak: 85, serviceSeason: 1 });
    // 프리시즌에는 시즌 1 선수를 넣을 수 없다.
    const early = await putTeam(me.cookie, { slots: slots(s1) });
    expect(ErrorEnvelopeSchema.parse(await early.json()).error.details).toEqual({
      reason: 'PLAYER_NOT_ELIGIBLE',
    });
    const preTeam = PutRes.parse(
      await (await putTeam(me.cookie, { name: '프리 FC', slots: slots(pre) })).json(),
    ).data.team;
    const rival = await ownerWithTeam(1);

    vi.setSystemTime(new Date('2026-10-10T00:00:00.000Z')); // 시즌 1
    const fresh = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(fresh).toMatchObject({ season: 1, current: 1, team: null, lastManager: '김감독' });
    expect(fresh.seasons.map((x) => x.id)).toEqual([0, 1]);
    expect(fresh.players.map((p) => p.careerId)).toEqual([pre, s1]);
    // 지난 시즌 팀으로는 경기할 수 없다(이번 시즌 팀이 없다).
    const noTeam = await call('POST', '/v1/owner-team/matches', {
      cookie: me.cookie,
      headers: idem(),
      body: { opponentTeamId: rival.team.id },
    });
    expect(noTeam.status).toBe(409);
    const s1Team = PutRes.parse(
      await (await putTeam(me.cookie, { name: '시즌 FC', slots: slots(s1, pre) })).json(),
    ).data.team;
    expect(s1Team).toMatchObject({ season: 1, name: '시즌 FC' });
    expect(s1Team.id).not.toBe(preTeam.id);
    // 프리시즌 팀은 상대가 될 수 없다.
    const vsOld = await call('POST', '/v1/owner-team/matches', {
      cookie: me.cookie,
      headers: idem(),
      body: { opponentTeamId: rival.team.id },
    });
    expect(vsOld.status).toBe(404);
    const past = GetRes.parse(
      await (await call('GET', '/v1/owner-team?season=0', { cookie: me.cookie })).json(),
    ).data;
    expect(past).toMatchObject({ season: 0, current: 1 });
    expect(past.team).toMatchObject({ id: preTeam.id, name: '프리 FC' });
    expect(past.team!.slots[0]!.careerId).toBe(pre);
    expect((await call('GET', '/v1/owner-team?season=2', { cookie: me.cookie })).status).toBe(400);
  });

  it('남의 선수·뛰는 중인 선수·같은 선수 두 번·욕설 이름은 거절한다', async () => {
    const me = await issueGoogleCookie(ctx);
    const mine = await addCareer(me.profileId);
    const active = await addCareer(me.profileId, { status: 'active' });
    const other = await issueGoogleCookie(ctx);
    const theirs = await addCareer(other.profileId);
    const reason = async (res: Response) => {
      expect(res.status).toBeGreaterThanOrEqual(400);
      return (ErrorEnvelopeSchema.parse(await res.json()).error.details as { reason?: string })
        ?.reason;
    };
    expect(await reason(await putTeam(me.cookie, { slots: slots(theirs) }))).toBe(
      'PLAYER_NOT_ELIGIBLE',
    );
    expect(await reason(await putTeam(me.cookie, { slots: slots(active) }))).toBe(
      'PLAYER_NOT_ELIGIBLE',
    );
    expect(await reason(await putTeam(me.cookie, { slots: slots(mine, mine) }))).toBe(
      'DUPLICATE_PLAYER',
    );
    expect(await reason(await putTeam(me.cookie, { name: '시발 FC', slots: slots() }))).toBe(
      'BLOCKED_WORD',
    );
    expect(await reason(await putTeam(me.cookie, { name: '운영자 FC', slots: slots() }))).toBe(
      'RESERVED_NAME',
    );
    expect(await reason(await putTeam(me.cookie, { manager: '시발감독', slots: slots() }))).toBe(
      'BLOCKED_WORD',
    );
    const short = await putTeam(me.cookie, { name: '가', slots: slots() });
    expect(short.status).toBe(400);
    const rows = await ctx.db.select().from(ownerTeams);
    expect(rows).toEqual([]);
  });

  it('상대 목록은 선수가 있는 다른 구단주의 팀만(내 팀·빈 팀·익명 전환한 구단주 제외)', async () => {
    const me = await ownerWithTeam(3);
    const rival = await ownerWithTeam(2, 75, '라이벌 에이스');
    const empty = await issueGoogleCookie(ctx);
    expect((await putTeam(empty.cookie, { slots: slots() })).status).toBe(200);
    const res = await call('GET', '/v1/owner-team/opponents', { cookie: me.cookie });
    expect(res.status).toBe(200);
    const items = OppRes.parse(await res.json()).data.items;
    expect(items.map((i) => i.teamId)).toEqual([rival.team.id]);
    expect(items[0]).toMatchObject({ owner: '김감독', rating: 1000, record: { w: 0, d: 0, l: 0 } });

    // 팀이 없으면 409 TEAM_REQUIRED.
    const noTeam = await issueGoogleCookie(ctx);
    const r = await call('GET', '/v1/owner-team/opponents', { cookie: noTeam.cookie });
    expect(r.status).toBe(409);
    // T-11-106 오류 안내도 ?lang=en이면 영어, code·reason은 그대로.
    const en = await call('GET', '/v1/owner-team/opponents?lang=en', { cookie: noTeam.cookie });
    expect(en.status).toBe(409);
    expect(await en.json()).toMatchObject({
      error: { message: "Create this season's team first.", details: { reason: 'TEAM_REQUIRED' } },
    });
    expect(
      await (await call('GET', '/v1/owner-team/opponents', { cookie: noTeam.cookie })).json(),
    ).toMatchObject({
      error: { message: '먼저 이번 시즌 팀을 만들어 주세요.' },
    });
  });

  it('시즌 1 개막 뒤 경기 결과와 상대 푸시가 함께 저장되고 재요청은 중복 발송하지 않는다', async () => {
    vi.setSystemTime(new Date('2026-10-06T00:01:00.000Z'));
    const me = await ownerWithTeam(3, 85, null, 1);
    const rival = await ownerWithTeam(3, 75, null, 1);
    await addAppPushDevice(ctx, rival.profileId);
    const options = { cookie: me.cookie, headers: idem(), body: { opponentTeamId: rival.team.id } };
    const first = await call('POST', '/v1/owner-team/matches', options);
    expect(first.status).toBe(201);
    const { match } = PlayRes.parse(await first.json()).data;
    expect(me.team.season).toBe(1);
    const stored = (await ctx.db.select().from(teamMatches))[0]!;
    expect(JSON.parse(stored.detailJson).home.synergy).toBeDefined();
    expect(match.home).not.toHaveProperty('synergy');
    const recent = await call('GET', '/v1/owner-team/matches', { cookie: rival.cookie });
    expect(recent.status).toBe(200);
    expect(MatchesRes.parse(await recent.json()).data.items[0]?.id).toBe(match.id);
    const notice = (await ctx.db.select().from(notifications))[0]!;
    expect(notice).toMatchObject({
      profileId: rival.profileId,
      kind: 'team',
      sourceKey: `team-match:${match.id}`,
    });
    expect(notice.body).toContain(`${match.away.goals} : ${match.home.goals}`);
    expect(await ctx.db.select().from(pushDeliveries)).toHaveLength(1);
    const again = await call('POST', '/v1/owner-team/matches', options);
    expect(again.status).toBe(201);
    expect(await ctx.db.select().from(notifications)).toHaveLength(1);
    expect(await ctx.db.select().from(pushDeliveries)).toHaveLength(1);
  });

  it('경기를 치르면 결과·전적이 남고, 상대 쪽 최근 경기에도 보인다', async () => {
    const me = await ownerWithTeam(5, 85);
    const rival = await ownerWithTeam(3, 70, '라이벌 에이스');
    await addAppPushDevice(ctx, rival.profileId);
    const res = await call('POST', '/v1/owner-team/matches', {
      cookie: me.cookie,
      headers: idem(),
      body: { opponentTeamId: rival.team.id },
    });
    expect(res.status).toBe(201);
    const { match, record, rating, matchesLeft } = PlayRes.parse(await res.json()).data;
    expect(await ctx.db.select().from(notifications)).toMatchObject([
      { profileId: rival.profileId, kind: 'team', sourceKey: `team-match:${match.id}` },
    ]);
    expect(await ctx.db.select().from(pushDeliveries)).toMatchObject([
      { profileId: rival.profileId, state: 'pending' },
    ]);
    expect(matchesLeft).toBe(TEAM_MATCHES_PER_DAY - 1);
    expect(match.home.teamId).toBe(me.team.id);
    expect(match.away).toMatchObject({ teamId: rival.team.id, name: rival.team.name });
    expect(match.mine).toBe('home');
    expect(match.events).toHaveLength(match.home.goals + match.away.goals);
    const won = match.home.goals > match.away.goals;
    const drew = match.home.goals === match.away.goals;
    expect(record).toEqual({ w: won ? 1 : 0, d: drew ? 1 : 0, l: !won && !drew ? 1 : 0 });
    // 상대 득점자 이름은 공개 이름이거나 익명·유스 표기다(비공개 이름은 서버에 없다).
    for (const e of match.events.filter((x) => x.side === 'away')) {
      expect(e.scorer).toMatch(/^(라이벌 에이스|유스 선수|익명의 .+)$/);
      // 상대 선수의 커리어 id는 내보내지 않는다.
      expect([e.scorerId, e.assistId]).toEqual([null, null]);
    }
    for (const e of match.events.filter((x) => x.side === 'home' && x.scorer !== '유스 선수'))
      expect(me.ids).toContain(e.scorerId);

    const [homeRow] = await ctx.db.select().from(ownerTeams).where(eq(ownerTeams.id, me.team.id));
    const [awayRow] = await ctx.db
      .select()
      .from(ownerTeams)
      .where(eq(ownerTeams.id, rival.team.id));
    expect(homeRow!.wins + homeRow!.draws + homeRow!.losses).toBe(1);
    expect(awayRow!.wins).toBe(homeRow!.losses);
    expect(awayRow!.losses).toBe(homeRow!.wins);
    // 레이팅은 홈 이점을 넣은 엘로만큼 옮겨 가고(두 팀 합은 그대로, T-10-095), 득실·연승·골 차가 쌓인다.
    const want = ratingChange(1000, 1000, matchScore(match.home.goals, match.away.goals));
    // JSON 응답은 -0을 0으로 직렬화하므로 기대값도 같은 표현으로 비교한다.
    expect([match.home.ratingChange, match.away.ratingChange]).toEqual([
      want.home + 0,
      want.away + 0,
    ]);
    expect(homeRow!.rating).toBe(rating);
    expect([homeRow!.rating, awayRow!.rating]).toEqual([1000 + want.home, 1000 + want.away]);
    expect(homeRow!.rating + awayRow!.rating).toBe(2000);
    expect([homeRow!.goalsFor, homeRow!.goalsAgainst]).toEqual([
      match.home.goals,
      match.away.goals,
    ]);
    expect([awayRow!.goalsFor, awayRow!.goalsAgainst]).toEqual([
      match.away.goals,
      match.home.goals,
    ]);
    expect(homeRow!.streak).toBe(won ? 1 : 0);
    expect(homeRow!.bestMargin).toBe(Math.max(0, match.home.goals - match.away.goals));

    const theirs = MatchesRes.parse(
      await (await call('GET', '/v1/owner-team/matches', { cookie: rival.cookie })).json(),
    ).data.items;
    expect(theirs).toHaveLength(1);
    expect(theirs[0]).toMatchObject({ id: match.id, mine: 'away' });
    expect(theirs[0]!.events.map((e) => [e.minute, e.side, e.scorer, e.assist])).toEqual(
      match.events.map((e) => [e.minute, e.side, e.scorer, e.assist]),
    );
    const mineList = MatchesRes.parse(
      await (await call('GET', '/v1/owner-team/matches', { cookie: me.cookie })).json(),
    ).data.items;
    expect(mineList.map((m) => m.mine)).toEqual(['home']);
  });

  it('같은 멱등 키로 다시 보내면 경기를 한 번만 치른다', async () => {
    const me = await ownerWithTeam(1);
    const rival = await ownerWithTeam(1);
    const headers = idem();
    const body = { opponentTeamId: rival.team.id };
    const a = await call('POST', '/v1/owner-team/matches', { cookie: me.cookie, headers, body });
    const b = await call('POST', '/v1/owner-team/matches', { cookie: me.cookie, headers, body });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.headers.get('Idempotent-Replayed')).toBe('true');
    expect(await ctx.db.select().from(teamMatches)).toHaveLength(1);
    expect(await ctx.db.select().from(notifications)).toMatchObject([
      { profileId: rival.profileId, kind: 'team' },
    ]);
  });

  it('T-11-823 랭크 경기를 건 구단주는 중계권료(이기면 승리 수당까지)를 받고, 받은 쪽은 받지 않는다', async () => {
    const me = await ownerWithTeam(5, 85);
    const rivals = [await ownerWithTeam(3, 70), await ownerWithTeam(3, 70)];
    let total = 0;
    const matchIds: string[] = [];
    for (const rival of rivals) {
      const res = await call('POST', '/v1/owner-team/matches', {
        cookie: me.cookie,
        headers: idem(),
        body: { opponentTeamId: rival.team.id },
      });
      const { match, income } = PlayRes.parse(await res.json()).data;
      const want =
        BALANCE_SPEC.rankMatchIncome.def +
        (match.home.goals > match.away.goals ? BALANCE_SPEC.rankWinIncome.def : 0);
      expect(income).toBe(want);
      total += want;
      matchIds.push(match.id);
    }
    // 잔액은 건 쪽만 생기고, 거래 기록은 경기마다 한 줄(ref = 경기 id)이다.
    expect(await ctx.db.select().from(ownerFunds)).toMatchObject([
      { profileId: me.profileId, balance: total },
    ]);
    const ledger = await ctx.db.select().from(ownerFundLedger);
    expect(ledger.map((l) => [l.profileId, l.kind, l.ref])).toEqual(
      matchIds.map((id) => [me.profileId, 'match_income', id]),
    );
    expect(ledger.at(-1)!.balance).toBe(total);
    // 자금 내역은 하루치를 한 줄로 묶고(id에 경기 수), 합계에 경기 수입을 따로 준다.
    const history = (
      (await (await call('GET', '/v1/market/funds/history', { cookie: me.cookie })).json()) as {
        data: FundsHistoryResponse;
      }
    ).data;
    expect(history.balance).toBe(total);
    expect(history.totals.matchIncome).toBe(total);
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({ kind: 'bonus', amount: total, card: null });
    expect(history.items[0]!.id).toMatch(/^match:\d{4}-\d{2}-\d{2}:2$/);
    expect(fundsMatchCount(history.items[0]!.id)).toBe(2);
  });

  it('T-11-823 건 경기의 수입은 경기마다 한 번 더 받을 수 있고, 받은 쪽 · 다시 누르기 · 없는 경기는 주지 않는다', async () => {
    const me = await ownerWithTeam(5, 85);
    const rival = await ownerWithTeam(3, 70);
    const res = await call('POST', '/v1/owner-team/matches', {
      cookie: me.cookie,
      headers: idem(),
      body: { opponentTeamId: rival.team.id },
    });
    const { match, income } = PlayRes.parse(await res.json()).data;
    const bonus = (cookie: string, id: string) =>
      call('POST', `/v1/owner-team/matches/${id}/income-bonus`, { cookie, headers: idem() });
    const data = async (r: Response) =>
      ((await r.json()) as { data: { amount: number; balance: number; taken: boolean } }).data;
    expect(await data(await bonus(me.cookie, match.id))).toEqual({
      amount: income,
      balance: income! * 2,
      taken: false,
    });
    // 다시 누르면 더 주지 않는다. 상대(받은 쪽)와 없는 경기는 404다.
    expect(await data(await bonus(me.cookie, match.id))).toEqual({
      amount: 0,
      balance: income! * 2,
      taken: true,
    });
    expect((await bonus(rival.cookie, match.id)).status).toBe(404);
    expect((await bonus(me.cookie, 'nope')).status).toBe(404);
    expect(await ctx.db.select().from(ownerFunds)).toMatchObject([
      { profileId: me.profileId, balance: income! * 2 },
    ]);
    const ledger = await ctx.db.select().from(ownerFundLedger);
    expect(ledger.map((l) => [l.kind, l.delta, l.balance, l.ref])).toEqual([
      ['match_income', income, income, match.id],
      ['match_income_ad', income, income! * 2, match.id],
    ]);
    // 내역은 같은 날 한 줄에 더하고, 경기 수는 치른 경기만 센다.
    const history = (
      (await (await call('GET', '/v1/market/funds/history', { cookie: me.cookie })).json()) as {
        data: FundsHistoryResponse;
      }
    ).data;
    expect(history.totals.matchIncome).toBe(income! * 2);
    expect(history.items).toHaveLength(1);
    expect(fundsMatchCount(history.items[0]!.id)).toBe(1);
  });

  it('활성 밸런스에서 경기 수입을 0으로 두면 자금을 주지 않는다', async () => {
    expect(rankMatchIncome(true, { rankMatchIncome: 0, rankWinIncome: 0 })).toBe(0);
    expect(rankMatchIncome(false, { rankMatchIncome: 30000, rankWinIncome: 20000 })).toBe(30000);
    expect(rankMatchIncome(true, { rankMatchIncome: 30000, rankWinIncome: 20000 })).toBe(50000);
  });

  it('내 팀·빈 팀·없는 팀은 상대가 될 수 없고, 내 팀에 선수가 없으면 경기할 수 없다', async () => {
    const me = await ownerWithTeam(1);
    const play = (cookie: string, opponentTeamId: string) =>
      call('POST', '/v1/owner-team/matches', { cookie, headers: idem(), body: { opponentTeamId } });
    expect((await play(me.cookie, me.team.id)).status).toBe(404);
    expect((await play(me.cookie, `tem_${crypto.randomUUID()}`)).status).toBe(404);
    const empty = await issueGoogleCookie(ctx);
    const emptyTeam = PutRes.parse(await (await putTeam(empty.cookie, { slots: slots() })).json())
      .data.team;
    expect((await play(me.cookie, emptyTeam.id)).status).toBe(404);
    const res = await play(empty.cookie, me.team.id);
    expect(res.status).toBe(409);
    expect(ErrorEnvelopeSchema.parse(await res.json()).error.details).toEqual({
      reason: 'TEAM_EMPTY',
    });
  });

  it('하루 경기를 다 치른 뒤 충전 간격이 지나면 1경기가 더 열린다', async () => {
    const me = await ownerWithTeam(1);
    const rival = await ownerWithTeam(1);
    const other = await ownerWithTeam(1);
    // 간격만큼 지난 시각에 하루 경기를 다 치른 것으로 둔다(시계는 하루 한가운데로 고정).
    const now = Date.now();
    const gap = TEAM_MATCH_RECHARGE_MIN * 60_000;
    const tenth = now - gap;
    await ctx.db.insert(teamMatches).values(
      Array.from({ length: TEAM_MATCHES_PER_DAY }, (_, i) => ({
        id: `mat_seed-${i}`,
        profileId: me.profileId,
        homeTeamId: me.team.id,
        awayTeamId: other.team.id,
        homeGoals: 0,
        awayGoals: 0,
        detailJson: '{"home":{},"away":{},"events":[]}',
        createdAt: new Date(tenth).toISOString(),
      })),
    );
    const data = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(data.matchesLeft).toBe(1);
    const res = await call('POST', '/v1/owner-team/matches', {
      cookie: me.cookie,
      headers: idem(),
      body: { opponentTeamId: rival.team.id },
    });
    expect(res.status).toBe(201);
    expect(PlayRes.parse(await res.json()).data.matchesLeft).toBe(0);
  });

  it('한국 시각 하루 경기 수를 넘으면 429 TEAM_MATCH_DAILY_LIMIT', async () => {
    const me = await ownerWithTeam(1);
    const rival = await ownerWithTeam(1);
    // 오늘 이미 치른 경기를 채워 둔다(어제 경기는 세지 않는다).
    const now = Date.now();
    const rows = Array.from({ length: TEAM_MATCHES_PER_DAY }, (_, i) => ({
      id: `mat_seed-${i}`,
      profileId: me.profileId,
      homeTeamId: me.team.id,
      awayTeamId: rival.team.id,
      homeGoals: 0,
      awayGoals: 0,
      detailJson: '{"home":{},"away":{},"events":[]}',
      createdAt: new Date(now - i).toISOString(),
    }));
    await ctx.db.insert(teamMatches).values(rows);
    await ctx.db.insert(teamMatches).values({
      ...rows[0]!,
      id: 'mat_yesterday',
      createdAt: new Date(now - 2 * 86_400_000).toISOString(),
    });
    const left = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data.matchesLeft;
    expect(left).toBe(0);
    const res = await call('POST', '/v1/owner-team/matches', {
      cookie: me.cookie,
      headers: idem(),
      body: { opponentTeamId: rival.team.id },
    });
    expect(res.status).toBe(429);
    const err = ErrorEnvelopeSchema.parse(await res.json()).error;
    expect(err).toMatchObject({ code: 'RATE_LIMITED', retryable: true });
    expect(err.details).toEqual({ reason: 'TEAM_MATCH_DAILY_LIMIT' });
  });

  it('상대 후보는 내 레이팅에 가까운 팀부터(OVR이 아니라), 목록은 레이팅 높은 순', async () => {
    const me = await ownerWithTeam(1);
    const teams = await Promise.all([1, 1, 1].map(() => ownerWithTeam(1)));
    const setRating = (id: string, rating: number) =>
      ctx.db.update(ownerTeams).set({ rating }).where(eq(ownerTeams.id, id));
    await setRating(me.team.id, 1100);
    await setRating(teams[0]!.team.id, 1120);
    await setRating(teams[1]!.team.id, 1080);
    await setRating(teams[2]!.team.id, 900);
    const items = OppRes.parse(
      await (await call('GET', '/v1/owner-team/opponents', { cookie: me.cookie })).json(),
    ).data.items;
    expect(items.map((i) => i.rating)).toEqual([1120, 1080, 900]);
  });

  describe('T-11-387 장면 경기', () => {
    const MomentRes = successEnvelope(TeamMomentResponseSchema);
    /** 고정 seed에서 장면이 나오는 경기. 실제 경기를 재시도하면 장면 없는 경기의
     * 기록/레이팅/알림이 fixture에 섞이므로 경기 ID만 고정하고 시뮬레이터는 그대로 쓴다. */
    async function startLive(me: Awaited<ReturnType<typeof ownerWithTeam>>) {
      const rival = await ownerWithTeam(5, 82, '라이벌 에이스');
      const original = ids.newId;
      const fixedId = 'mat_00000000-0000-4000-8000-000000000001';
      const idSpy = vi
        .spyOn(ids, 'newId')
        .mockImplementation((prefix) => (prefix === 'mat' ? fixedId : original(prefix)));
      try {
        const res = await call('POST', '/v1/owner-team/matches', {
          cookie: me.cookie,
          headers: idem(),
          body: { opponentTeamId: rival.team.id, live: true },
        });
        expect(res.status).toBe(201);
        const data = PlayRes.parse(await res.json()).data;
        expect(data.match.id).toBe(fixedId);
        expect(data.live?.moments.length).toBeGreaterThan(0);
        return { rival, data };
      } finally {
        idSpy.mockRestore();
      }
    }
    const choose = (cookie: string, id: string, index: number, choice: string) =>
      call('POST', `/v1/owner-team/matches/${id}/moments/${index}`, { cookie, body: { choice } });

    it('장면을 모두 고르면 경기가 남고, 시작 때는 기록 · 레이팅 · 알림이 없다', async () => {
      const me = await ownerWithTeam(8, 85);
      const { rival, data } = await startLive(me);
      const { match, live } = data;
      expect(live!.moments.length).toBeLessThanOrEqual(3);
      expect(live!.choiceSec).toBe(15);
      expect(data.rating).toBe(1000);
      expect(await ctx.db.select().from(teamMatches).where(eq(teamMatches.id, match.id))).toEqual(
        [],
      );
      // 장면 주인공은 내 선수(커리어 id), 상대 공격수 id는 내보내지 않는다.
      for (const m of live!.moments) {
        if (m.actor.id) expect(me.ids).toContain(m.actor.id);
        expect(m.opp.id).toBeNull();
        expect(m.choices.length).toBeGreaterThan(0);
      }
      // 모르는 선택지 · 남의 경기는 거절한다.
      const first = live!.moments[0]!;
      expect((await choose(me.cookie, match.id, first.index, 'nope')).status).toBe(400);
      expect((await choose(rival.cookie, match.id, first.index, first.choices[0]!.id)).status).toBe(
        404,
      );
      let final: PlayTeamMatchResponse | undefined;
      let goals = 0;
      for (const m of live!.moments) {
        const res = await choose(me.cookie, match.id, m.index, m.choices[0]!.id);
        expect(res.status).toBe(200);
        const body = MomentRes.parse(await res.json()).data;
        expect(body.moment).toMatchObject({ index: m.index, picked: m.choices[0]!.id });
        goals += body.goals.length;
        // 같은 장면을 다시 보내도 결과가 같다.
        const again = MomentRes.parse(
          await (await choose(me.cookie, match.id, m.index, m.choices.at(-1)!.id)).json(),
        ).data;
        expect(again.moment).toEqual(body.moment);
        final = body.final ?? final;
      }
      expect(final).toBeDefined();
      const f = final!;
      expect(f.match.home.goals + f.match.away.goals).toBe(
        match.home.goals + match.away.goals + goals,
      );
      expect(f.match.moments?.map((m) => m.picked)).toEqual(
        live!.moments.map((m) => m.choices[0]!.id),
      );
      const [row] = await ctx.db.select().from(teamMatches).where(eq(teamMatches.id, match.id));
      expect([row!.homeGoals, row!.awayGoals]).toEqual([f.match.home.goals, f.match.away.goals]);
      const want = ratingChange(1000, 1000, matchScore(f.match.home.goals, f.match.away.goals));
      expect(f.rating).toBe(1000 + want.home);
      expect(await ctx.db.select().from(notifications)).toMatchObject([
        { profileId: rival.profileId, sourceKey: `team-match:${match.id}` },
      ]);
      // 경기 기록에도 장면이 남는다.
      const mine = MatchesRes.parse(
        await (await call('GET', '/v1/owner-team/matches', { cookie: me.cookie })).json(),
      ).data.items;
      expect(mine.find((x) => x.id === match.id)?.moments).toHaveLength(live!.moments.length);
    });

    it('결과 바로 보기는 남은 장면을 자동 선택으로 마감하고, 다시 불러도 같은 결과다', async () => {
      const me = await ownerWithTeam(8, 85);
      const { data } = await startLive(me);
      const finish = () =>
        call('POST', `/v1/owner-team/matches/${data.match.id}/finish`, { cookie: me.cookie });
      const a = PlayRes.parse(await (await finish()).json()).data;
      const b = PlayRes.parse(await (await finish()).json()).data;
      expect(b).toEqual(a);
      expect(a.match.moments?.every((m) => m.picked === 'auto')).toBe(true);
      expect(await ctx.db.select().from(teamMatches)).toHaveLength(1);
      // T-11-823 장면 경기도 마감할 때 경기 수입을 한 번만 받는다(다시 마감해도 그대로).
      const wantIncome =
        BALANCE_SPEC.rankMatchIncome.def +
        (a.match.home.goals > a.match.away.goals ? BALANCE_SPEC.rankWinIncome.def : 0);
      expect(a.income).toBe(wantIncome);
      expect(await ctx.db.select().from(ownerFunds)).toMatchObject([
        { profileId: me.profileId, balance: wantIncome },
      ]);
      // 마감한 뒤 장면을 보내면 마감한 결과를 그대로 준다.
      const m = data.live!.moments[0]!;
      const late = MomentRes.parse(
        await (await choose(me.cookie, data.match.id, m.index, m.choices[0]!.id)).json(),
      ).data;
      expect(late.moment.picked).toBe('auto');
      expect(late.final).toEqual(a);
    });

    it('떠난 경기는 cron이 10분 뒤 자동 선택으로 마감한다', async () => {
      const me = await ownerWithTeam(8, 85);
      const { data } = await startLive(me);
      expect(await finishStaleLive(ctx.db, new Date(Date.now() + 60_000).toISOString())).toEqual({
        done: 0,
        checked: 0,
      });
      const later = new Date(Date.now() + 11 * 60_000).toISOString();
      expect((await finishStaleLive(ctx.db, later)).done).toBe(1);
      const [row] = await ctx.db
        .select()
        .from(teamMatches)
        .where(eq(teamMatches.id, data.match.id));
      expect(row).toBeDefined();
    });

    it('끝나지 않은 장면 경기도 같은 상대 하루 한 번에 센다', async () => {
      const me = await ownerWithTeam(8, 85);
      const { rival } = await startLive(me);
      const again = await call('POST', '/v1/owner-team/matches', {
        cookie: me.cookie,
        headers: idem(),
        body: { opponentTeamId: rival.team.id, live: true },
      });
      expect(again.status).toBe(429);
      expect(ErrorEnvelopeSchema.parse(await again.json()).error.details).toEqual({
        reason: 'TEAM_OPPONENT_DAILY_LIMIT',
      });
    });

    it('live 없이 부르면(옛 앱) 지금처럼 한 번에 끝난다', async () => {
      const me = await ownerWithTeam(5, 85);
      const rival = await ownerWithTeam(5, 82);
      const res = await call('POST', '/v1/owner-team/matches', {
        cookie: me.cookie,
        headers: idem(),
        body: { opponentTeamId: rival.team.id },
      });
      const data = PlayRes.parse(await res.json()).data;
      expect(data.live).toBeUndefined();
      expect(await ctx.db.select().from(teamMatches)).toHaveLength(1);
    });
  });

  it('T-10-095 같은 상대에게는 하루 한 번만 걸고, 다음 날 다시 만나면 레이팅 변화가 줄어든다', async () => {
    const me = await ownerWithTeam(1);
    const rival = await ownerWithTeam(1);
    const other = await ownerWithTeam(1);
    const play = (cookie: string, opponentTeamId: string) =>
      call('POST', '/v1/owner-team/matches', { cookie, headers: idem(), body: { opponentTeamId } });
    const opponents = async (cookie: string) =>
      OppRes.parse(await (await call('GET', '/v1/owner-team/opponents', { cookie })).json())
        .data.items.map((i) => i.teamId)
        .sort();

    expect((await play(me.cookie, rival.team.id)).status).toBe(201);
    // 오늘 건 상대는 후보에서 빠지고, 다시 걸면 429.
    expect(await opponents(me.cookie)).toEqual([other.team.id]);
    const again = await play(me.cookie, rival.team.id);
    expect(again.status).toBe(429);
    expect(ErrorEnvelopeSchema.parse(await again.json()).error.details).toEqual({
      reason: 'TEAM_OPPONENT_DAILY_LIMIT',
    });
    // 받은 쪽은 되갚을 수 있다(받은 경기는 세지 않는다).
    expect((await play(rival.cookie, me.team.id)).status).toBe(201);

    // 다음 날(한국 시각 자정 뒤) 다시 걸 수 있지만, 최근 7일 안에 두 번 만났으니 ×0.25.
    vi.setSystemTime(new Date('2026-10-01T00:00:00.000Z'));
    expect(await opponents(me.cookie)).toEqual([rival.team.id, other.team.id].sort());
    const rivalRating = async () =>
      (await ctx.db.select().from(ownerTeams).where(eq(ownerTeams.id, rival.team.id)))[0]!.rating;
    const [mineBefore] = await ctx.db
      .select()
      .from(ownerTeams)
      .where(eq(ownerTeams.id, me.team.id));
    const rivalBefore = await rivalRating();
    const res = await play(me.cookie, rival.team.id);
    expect(res.status).toBe(201);
    const { match } = PlayRes.parse(await res.json()).data;
    const score = matchScore(match.home.goals, match.away.goals);
    const want = ratingChange(mineBefore!.rating, rivalBefore, score, 2);
    // JSON 응답은 -0을 0으로 직렬화하므로 기대값도 같은 표현으로 비교한다.
    expect([match.home.ratingChange, match.away.ratingChange]).toEqual([
      want.home + 0,
      want.away + 0,
    ]);
    expect(await rivalRating()).toBe(rivalBefore + want.away);
  });

  it('T-11-510 시즌 1까지는 엘로 그대로, 디비전은 응답에 싣지 않는다', async () => {
    const me = await ownerWithTeam(5, 85);
    const rival = await ownerWithTeam(3, 70);
    const opp = OppRes.parse(
      await (await call('GET', '/v1/owner-team/opponents', { cookie: me.cookie })).json(),
    ).data;
    expect(opp.items.map((i) => i.teamId)).toEqual([rival.team.id]);
    const res = await call('POST', '/v1/owner-team/matches', {
      cookie: me.cookie,
      headers: idem(),
      body: { opponentTeamId: rival.team.id },
    });
    const body = PlayRes.parse(await res.json()).data;
    expect(body.division).toBeUndefined();
    const mine = GetRes.parse(
      await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
    ).data;
    expect(mine.team?.division).toBeUndefined();
  });

  describe('T-11-510 시즌 2 RP 사다리', () => {
    beforeEach(toSeason2);

    it('경기 뒤 RP는 건 쪽 그대로 · 받은 쪽은 깎일 때 절반, 두 팀 디비전을 같이 고치고 응답에 싣는다', async () => {
      const rules = divisionRules(resolveBalance());
      const me = await ownerWithTeam(5, 85, null, 2);
      const rival = await ownerWithTeam(3, 70, null, 2);
      // 나는 프로 II 경계(1,400) 바로 아래 세미프로 I, 상대는 경계 아래지만 강등 보호(30) 중인 프로 II.
      await ctx.db
        .update(ownerTeams)
        .set({ rating: 1395, division: 2 })
        .where(eq(ownerTeams.id, me.team.id));
      await ctx.db
        .update(ownerTeams)
        .set({ rating: 1390, division: 3 })
        .where(eq(ownerTeams.id, rival.team.id));
      const res = await call('POST', '/v1/owner-team/matches', {
        cookie: me.cookie,
        headers: idem(),
        body: { opponentTeamId: rival.team.id },
      });
      expect(res.status).toBe(201);
      const body = PlayRes.parse(await res.json()).data;
      const score = matchScore(body.match.home.goals, body.match.away.goals);
      expect([body.match.home.ratingChange, body.match.away.ratingChange]).toEqual([
        rankPoints(1395, 1390, score, 2),
        rankPoints(1390, 1395, (1 - score) as 0 | 0.5 | 1, 3, true),
      ]);
      const [homeRow] = await ctx.db.select().from(ownerTeams).where(eq(ownerTeams.id, me.team.id));
      const [awayRow] = await ctx.db
        .select()
        .from(ownerTeams)
        .where(eq(ownerTeams.id, rival.team.id));
      expect(homeRow!.division).toBe(nextDivision(homeRow!.rating, 2, rules));
      expect(awayRow!.division).toBe(nextDivision(awayRow!.rating, 3, rules));
      expect(body.division).toEqual({ from: 2, to: homeRow!.division });
      const mine = GetRes.parse(
        await (await call('GET', '/v1/owner-team', { cookie: me.cookie })).json(),
      ).data;
      expect(mine.team?.division).toBe(homeRow!.division);
    });

    it('T-11-626 운영 도구의 랭크 공격 계수를 일반 경기와 장면 경기에 바로 쓴다', async () => {
      const me = await ownerWithTeam(5, 80, null, 2);
      const play = async (live: boolean) => {
        const rival = await ownerWithTeam(5, 75, null, 2);
        const res = await call('POST', '/v1/owner-team/matches', {
          cookie: me.cookie,
          headers: idem(),
          body: { opponentTeamId: rival.team.id, ...(live ? { live: true } : {}) },
        });
        expect(res.status).toBe(201);
        return PlayRes.parse(await res.json()).data;
      };
      const liveXg = async (id: string) => {
        const [row] = await ctx.db.select().from(teamLiveMatches).where(eq(teamLiveMatches.id, id));
        return JSON.parse(row!.stateJson).state.report.home.xg as number;
      };
      const before = (await play(false)).match.home.xg!;
      const liveBefore = await liveXg((await play(true)).match.id);
      const now = new Date().toISOString();
      await ctx.db.insert(balanceVersions).values({
        status: 'active',
        valuesJson: JSON.stringify({ rankAtkK: 0.7 }),
        createdBy: 'test',
        createdAt: now,
        updatedAt: now,
        activatedAt: now,
      });
      expect((await play(false)).match.home.xg).toBeGreaterThan(before);
      expect(await liveXg((await play(true)).match.id)).toBeGreaterThan(liveBefore);
    });

    it('상대는 서버가 한 팀만 골라 주고, 같은 pick이면 같은 상대 · pick은 5까지', async () => {
      const me = await ownerWithTeam(3, 80, null, 2);
      const rivals = await Promise.all([1, 2, 3, 4, 5].map(() => ownerWithTeam(3, 80, null, 2)));
      const ids = new Set(rivals.map((t) => t.team.id));
      const get = async (q: string) =>
        OppRes.parse(
          await (await call('GET', `/v1/owner-team/opponents${q}`, { cookie: me.cookie })).json(),
        ).data.items.map((i) => i.teamId);
      const first = await get('');
      expect(first).toHaveLength(1);
      expect(ids.has(first[0]!)).toBe(true);
      expect(await get('?pick=0')).toEqual(first);
      const picks = await Promise.all(['?pick=1', '?pick=2', '?pick=5', '?pick=9'].map(get));
      for (const p of picks) expect(p).toHaveLength(1);
      expect(picks[3]).toEqual(picks[2]);
    });

    it('T-11-627 매칭된 상대에 경기 전 예상을 붙이고, 공격 계수 설정을 따른다', async () => {
      const me = await ownerWithTeam(3, 90, null, 2);
      await ownerWithTeam(3, 70, null, 2);
      const odds = async () => {
        const res = await call('GET', '/v1/owner-team/opponents', { cookie: me.cookie });
        return OppRes.parse(await res.json()).data.items[0]!.odds!;
      };
      const before = await odds();
      expect(before.win + before.draw + before.loss).toBe(100);
      expect(before.win).toBeGreaterThan(before.loss);
      const now = new Date().toISOString();
      await ctx.db.insert(balanceVersions).values({
        status: 'active',
        valuesJson: JSON.stringify({ rankAtkK: 0.9 }),
        createdBy: 'test',
        createdAt: now,
        updatedAt: now,
        activatedAt: now,
      });
      expect(await odds()).not.toEqual(before);
    });

    it('고른 상대 RP가 그새 멀어지면 409 TEAM_OPPONENT_STALE', async () => {
      const me = await ownerWithTeam(1, 80, null, 2);
      const near = await Promise.all(
        Array.from({ length: 13 }, () => ownerWithTeam(1, 80, null, 2)),
      );
      const far = near[0]!;
      await ctx.db.update(ownerTeams).set({ rating: 3000 }).where(eq(ownerTeams.id, far.team.id));
      const res = await call('POST', '/v1/owner-team/matches', {
        cookie: me.cookie,
        headers: idem(),
        body: { opponentTeamId: far.team.id },
      });
      expect(res.status).toBe(409);
      expect(ErrorEnvelopeSchema.parse(await res.json()).error.details).toEqual({
        reason: 'TEAM_OPPONENT_STALE',
      });
      // 가까운 상대에게는 그대로 걸 수 있다.
      const ok = await call('POST', '/v1/owner-team/matches', {
        cookie: me.cookie,
        headers: idem(),
        body: { opponentTeamId: near[1]!.team.id },
      });
      expect(ok.status).toBe(201);
    });

    it('디비전 랭킹은 RP 구간 팀만, 디비전별 팀 수는 세션 없이 경계와 함께', async () => {
      const teams = await Promise.all([1, 1, 1, 1].map(() => ownerWithTeam(1, 80, null, 2)));
      const ratings = [900, 1250, 1300, 2100];
      await Promise.all(
        teams.map((t, i) =>
          ctx.db
            .update(ownerTeams)
            .set({ rating: ratings[i]! })
            .where(eq(ownerTeams.id, t.team.id)),
        ),
      );
      const semi1 = RankRes.parse(
        await (await call('GET', '/v1/teams?sort=rating&division=2')).json(),
      ).data;
      expect(semi1.items.map((i) => i.rating)).toEqual([1300, 1250]);
      expect(semi1.total).toBe(2);
      const master = RankRes.parse(await (await call('GET', '/v1/teams?division=7')).json()).data;
      expect(master.items.map((i) => i.rating)).toEqual([2100]);
      const div = DivRes.parse(await (await call('GET', '/v1/teams/divisions')).json()).data;
      expect(div.bounds).toEqual([1050, 1200, 1400, 1700, 1800, 1900, 2000]);
      expect(div.guard).toBe(30);
      expect(div.counts).toEqual([1, 0, 2, 0, 0, 0, 0, 1]);
      expect(div.total).toBe(4);
      expect((await call('GET', '/v1/teams?division=8')).status).toBe(400);
    });
  });

  describe('T-11-901 새 구단주 임대 선수', () => {
    const loanOn = async (values: Record<string, number> = { rookieLoanOvr: 68 }) => {
      const now = new Date().toISOString();
      await ctx.db.insert(balanceVersions).values({
        status: 'active',
        valuesJson: JSON.stringify(values),
        createdBy: 'test',
        createdAt: now,
        updatedAt: now,
        activatedAt: now,
      });
    };
    const play = async (cookie: string, opponentTeamId: string) => {
      const res = await call('POST', '/v1/owner-team/matches', {
        cookie,
        headers: idem(),
        body: { opponentTeamId },
      });
      expect(res.status).toBe(201);
      return PlayRes.parse(await res.json()).data.match;
    };
    const getTeam = async (cookie: string) =>
      GetRes.parse(await (await call('GET', '/v1/owner-team', { cookie })).json()).data;
    const age = (teamId: string, days: number) =>
      ctx.db
        .update(ownerTeams)
        .set({ createdAt: new Date(Date.now() - days * 86_400_000).toISOString() })
        .where(eq(ownerTeams.id, teamId));

    it('기본값(50)이면 팀 응답에 없고 빈 자리는 유스 선수 실력 그대로', async () => {
      const me = await ownerWithTeam(3, 80);
      const rival = await ownerWithTeam(11, 80);
      expect(BALANCE_SPEC.rookieLoanOvr.def).toBe(50);
      expect((await getTeam(me.cookie)).rookieLoan).toBeUndefined();
      const m = await play(me.cookie, rival.team.id);
      const [row] = await ctx.db.select().from(ownerTeams).where(eq(ownerTeams.id, me.team.id));
      // 경기 OVR(선발 11자리 평균)이 저장된 팀 OVR(빈 자리 = 유스)과 같다.
      expect(m.home.ovr).toBe(row!.ovr);
    });

    it('켜면 첫 팀 30일 안의 빈 자리를 임대 선수로 채워 줄 힘만 오르고, 팀 OVR · 선수 수 저장값은 그대로', async () => {
      const me = await ownerWithTeam(3, 80);
      const r1 = await ownerWithTeam(11, 80);
      const r2 = await ownerWithTeam(11, 80);
      await age(r1.team.id, 40);
      await age(r2.team.id, 40);
      const off = await play(me.cookie, r1.team.id);
      await loanOn();
      const view = await getTeam(me.cookie);
      expect(view.rookieLoan?.ovr).toBe(68);
      expect(Date.parse(view.rookieLoan!.until)).toBeGreaterThan(Date.now() + 29 * 86_400_000);
      const on = await play(me.cookie, r2.team.id);
      // 빈 8자리(수비 · 골키퍼 포함)가 50 → 68이라 수비 · 골키퍼 힘이 오른다.
      expect(on.home.lines!.def).toBeGreaterThan(off.home.lines!.def + 10);
      expect(on.home.lines!.gk).toBe(68);
      expect(off.home.lines!.gk).toBe(50);
      // 경기에 적는 팀 OVR과 저장된 팀 OVR(매칭 · 순위가 읽는 값)은 임대로 바뀌지 않는다.
      const [row] = await ctx.db.select().from(ownerTeams).where(eq(ownerTeams.id, me.team.id));
      expect([on.home.ovr, off.home.ovr, row!.ovr]).toEqual([
        me.team.ovr,
        me.team.ovr,
        me.team.ovr,
      ]);
      expect(row!.filled).toBe(3);
      // 11명이 다 찬 40일 지난 팀은 임대 선수가 없다(줄 힘 그대로).
      expect(on.away.lines).toEqual(off.away.lines);
    });

    it('첫 팀을 만든 지 기간이 지났으면 임대 선수가 없다(기기 시각 · 화면 값과 무관하게 서버 생성 시각으로)', async () => {
      const me = await ownerWithTeam(3, 80);
      const rival = await ownerWithTeam(3, 80);
      await age(me.team.id, 31);
      await age(rival.team.id, 31);
      await loanOn();
      expect((await getTeam(me.cookie)).rookieLoan).toBeUndefined();
      const m = await play(me.cookie, rival.team.id);
      const [row] = await ctx.db.select().from(ownerTeams).where(eq(ownerTeams.id, me.team.id));
      expect(m.home.lines!.gk).toBe(50);
      expect(m.home.ovr).toBe(row!.ovr);
      // rookieLoanDays 0이면 새 팀도 끈다.
      await ctx.db
        .update(balanceVersions)
        .set({ valuesJson: JSON.stringify({ rookieLoanOvr: 68, rookieLoanDays: 0 }) });
      const fresh = await ownerWithTeam(3, 80);
      expect((await getTeam(fresh.cookie)).rookieLoan).toBeUndefined();
    });

    it('임대 선수를 켜도 기존 팀의 상대 매칭 목록 · 레이팅 · 팀 OVR은 바뀌지 않는다', async () => {
      const top = await ownerWithTeam(11, 95);
      const rookies = await Promise.all([1, 2, 3].map(() => ownerWithTeam(3, 80)));
      const others = await Promise.all([1, 2].map(() => ownerWithTeam(11, 90)));
      await age(top.team.id, 60);
      for (const o of others) await age(o.team.id, 60);
      const list = async () =>
        OppRes.parse(
          await (await call('GET', '/v1/owner-team/opponents', { cookie: top.cookie })).json(),
        )
          .data.items.map(({ teamId, ovr, rating, record }) => ({ teamId, ovr, rating, record }))
          // 같은 레이팅끼리의 순서는 정해져 있지 않다 — 목록 자체만 비교한다.
          .sort((x, y) => x.teamId.localeCompare(y.teamId));
      const before = await list();
      const teamsBefore = (await ctx.db.select().from(ownerTeams)).map((t) => [
        t.id,
        t.ovr,
        t.rating,
      ]);
      await loanOn();
      expect(await list()).toEqual(before);
      expect((await ctx.db.select().from(ownerTeams)).map((t) => [t.id, t.ovr, t.rating])).toEqual(
        teamsBefore,
      );
      expect(rookies).toHaveLength(3);
    });
  });

  it('프로필을 지우면 팀과 그 팀의 경기도 지워진다', async () => {
    const me = await ownerWithTeam(1);
    const rival = await ownerWithTeam(1);
    const res = await call('POST', '/v1/owner-team/matches', {
      cookie: me.cookie,
      headers: idem(),
      body: { opponentTeamId: rival.team.id },
    });
    expect(res.status).toBe(201);
    expect((await deleteProfile(ctx.env, me.cookie, 'team-del')).status).toBe(204);
    expect((await ctx.db.select().from(ownerTeams)).map((t) => t.id)).toEqual([rival.team.id]);
    expect(await ctx.db.select().from(teamMatches)).toEqual([]);
  });
  // ───────── T-11-098 친구 · 친선전 ─────────
  describe('친구 · 친선전 (T-11-098)', () => {
    const friendsOf = async (cookie: string) =>
      FriendsRes.parse(await (await call('GET', '/v1/friends', { cookie })).json()).data;
    const request = (cookie: string, body: Record<string, unknown>) =>
      call('POST', '/v1/friends/requests', { cookie, body });
    const reason = async (res: Response) =>
      (ErrorEnvelopeSchema.parse(await res.json()).error.details as { reason?: string } | undefined)
        ?.reason;
    /** 두 구단주를 친구로 만든다(a가 코드로 신청 → b가 수락). */
    async function befriend(a: { cookie: string }, b: { cookie: string }) {
      const bCode = (await friendsOf(b.cookie)).code;
      expect((await request(a.cookie, { code: bCode })).status).toBe(201);
      const aCode = (await friendsOf(a.cookie)).code;
      expect((await call('POST', `/v1/friends/${aCode}/accept`, { cookie: b.cookie })).status).toBe(
        200,
      );
      return { aCode, bCode };
    }
    const friendly = (cookie: string, code: string) =>
      call('POST', `/v1/friends/${code}/matches`, { cookie, headers: idem() });

    it('세션이 없으면 401, 익명 프로필은 403 GOOGLE_LOGIN_REQUIRED', async () => {
      expect((await call('GET', '/v1/friends')).status).toBe(401);
      const anon = await issueCookie(ctx);
      for (const [method, path] of [
        ['GET', '/v1/friends'],
        ['POST', '/v1/friends/requests'],
        ['POST', '/v1/friends/ABCDEFGH/accept'],
        ['DELETE', '/v1/friends/ABCDEFGH'],
        ['POST', '/v1/friends/ABCDEFGH/matches'],
      ] as const) {
        const res = await call(method, path, {
          cookie: anon.cookie,
          headers: idem(),
          body: { code: 'ABCDEFGH' },
        });
        expect(res.status, `${method} ${path}`).toBe(403);
        expect(await reason(res)).toBe('GOOGLE_LOGIN_REQUIRED');
      }
    });

    it('T-11-142 받은 신청 수: 신청하면 받은 쪽만 1, 수락하면 0, 익명은 0', async () => {
      const pending = async (cookie: string) =>
        (
          (await (await call('GET', '/v1/friends/pending', { cookie })).json()) as {
            data: { received: number };
          }
        ).data.received;
      expect((await call('GET', '/v1/friends/pending')).status).toBe(401);
      expect(await pending((await issueCookie(ctx)).cookie)).toBe(0);
      const a = await issueGoogleCookie(ctx, { nickname: '받은수가' });
      const b = await issueGoogleCookie(ctx, { nickname: '받은수나' });
      const bCode = (await friendsOf(b.cookie)).code;
      await friendsOf(a.cookie);
      expect((await request(a.cookie, { code: bCode })).status).toBe(201);
      expect([await pending(a.cookie), await pending(b.cookie)]).toEqual([0, 1]);
      const aCode = (await friendsOf(a.cookie)).code;
      expect((await call('POST', `/v1/friends/${aCode}/accept`, { cookie: b.cookie })).status).toBe(
        200,
      );
      expect(await pending(b.cookie)).toBe(0);
    });

    it('코드는 한 번 만들면 그대로이고, 신청 → 수락으로 서로 친구가 된다', async () => {
      const a = await issueGoogleCookie(ctx, { nickname: '가나다' });
      const b = await issueGoogleCookie(ctx, { nickname: '라마바' });
      await addAppPushDevice(ctx, a.profileId);
      await addAppPushDevice(ctx, b.profileId);
      const first = await friendsOf(a.cookie);
      expect(first.code).toMatch(/^[A-Z2-9]{8}$/);
      expect((await friendsOf(a.cookie)).code).toBe(first.code);
      expect(first).toMatchObject({ friends: [], received: [], sent: [], recent: [] });
      expect(first.matchesLeft).toBe(FRIENDLY_MATCHES_PER_DAY);

      const bCode = (await friendsOf(b.cookie)).code;
      // 사람이 넣은 코드는 소문자·하이픈이 섞여도 받는다.
      const label = `${bCode.slice(0, 4)}-${bCode.slice(4)}`.toLowerCase();
      const sent = await request(a.cookie, { code: label });
      expect(sent.status).toBe(201);
      expect(FriendReqRes.parse(await sent.json()).data).toMatchObject({
        state: 'sent',
        friend: { code: bCode, name: '라마바', team: null },
      });
      // 다시 보내도 그대로(자연 멱등).
      expect(
        FriendReqRes.parse(await (await request(a.cookie, { code: bCode })).json()).data.state,
      ).toBe('sent');
      expect((await friendsOf(a.cookie)).sent.map((p) => p.name)).toEqual(['라마바']);
      const bView = await friendsOf(b.cookie);
      expect(bView.received.map((p) => [p.code, p.name])).toEqual([[first.code, '가나다']]);

      // 보낸 사람은 수락할 수 없다.
      expect((await call('POST', `/v1/friends/${bCode}/accept`, { cookie: a.cookie })).status).toBe(
        404,
      );
      const ok = await call('POST', `/v1/friends/${first.code}/accept`, { cookie: b.cookie });
      expect(ok.status).toBe(200);
      expect(FriendReqRes.parse(await ok.json()).data.state).toBe('accepted');
      expect((await friendsOf(a.cookie)).friends.map((p) => p.name)).toEqual(['라마바']);
      expect((await friendsOf(b.cookie)).friends.map((p) => p.name)).toEqual(['가나다']);
      expect(
        (await call('POST', `/v1/friends/${first.code}/accept`, { cookie: b.cookie })).status,
      ).toBe(200);
      const messages = await ctx.db.select().from(notifications);
      expect(messages).toHaveLength(2);
      expect(messages.map((n) => [n.profileId, n.title])).toEqual([
        [b.profileId, '새 친구 신청이 왔어요'],
        [a.profileId, '친구 신청이 수락됐어요'],
      ]);
      expect(await ctx.db.select().from(pushDeliveries)).toHaveLength(2);
    });

    it('상대가 먼저 신청했으면 내 신청이 곧 수락이고, 팀 프로필에서도 신청할 수 있다', async () => {
      const a = await ownerWithTeam(1);
      const b = await ownerWithTeam(1);
      const view = async (cookie: string | null, teamId: string) =>
        TeamProfileRes.parse(
          await (await call('GET', `/v1/teams/${teamId}`, cookie ? { cookie } : {})).json(),
        ).data.friend;
      expect(await view(a.cookie, b.team.id)).toBe('none');
      expect(await view(a.cookie, a.team.id)).toBeNull();
      expect(await view(null, b.team.id)).toBeNull();
      expect(await view((await issueCookie(ctx)).cookie, b.team.id)).toBeNull();

      const sent = await request(a.cookie, { teamId: b.team.id });
      expect(FriendReqRes.parse(await sent.json()).data).toMatchObject({
        state: 'sent',
        friend: { team: { id: b.team.id, name: b.team.name, filled: 1 } },
      });
      expect(await view(a.cookie, b.team.id)).toBe('sent');
      expect(await view(b.cookie, a.team.id)).toBe('received');
      // 친구 화면을 연 적 없는(코드가 없던) 신청자도 받은 쪽 목록에 보인다.
      expect((await friendsOf(b.cookie)).received.map((p) => p.team?.id)).toEqual([a.team.id]);
      const back = await request(b.cookie, { teamId: a.team.id });
      expect(FriendReqRes.parse(await back.json()).data.state).toBe('accepted');
      expect(await view(a.cookie, b.team.id)).toBe('accepted');
      expect(await ctx.db.select().from(notifications)).toHaveLength(2);
    });

    it('틀린 코드·내 코드·차단한 사이는 신청할 수 없다', async () => {
      const a = await issueGoogleCookie(ctx);
      const b = await issueGoogleCookie(ctx);
      const aCode = (await friendsOf(a.cookie)).code;
      const bCode = (await friendsOf(b.cookie)).code;
      const bad = await request(a.cookie, { code: 'ZZZZ-ZZZZ' });
      expect(bad.status).toBe(404);
      expect(await reason(bad)).toBe('FRIEND_NOT_FOUND');
      const self = await request(a.cookie, { code: aCode });
      expect(self.status).toBe(400);
      expect(await reason(self)).toBe('FRIEND_SELF');
      await ctx.db.insert(boardBlocks).values({
        id: `blk_${crypto.randomUUID()}`,
        profileId: b.profileId,
        blockedProfileId: a.profileId,
        nickname: '누군가',
        createdAt: new Date().toISOString(),
      });
      const blocked = await request(a.cookie, { code: bCode });
      expect(blocked.status).toBe(403);
      expect(await reason(blocked)).toBe('FRIEND_UNAVAILABLE');
      expect(await ctx.db.select().from(friends)).toEqual([]);
    });

    it('T-11-901 친선전도 새 구단주의 빈 자리를 임대 선수로 채운다', async () => {
      const a = await ownerWithTeam(3, 80);
      const b = await ownerWithTeam(11, 80);
      await ctx.db
        .update(ownerTeams)
        .set({ createdAt: '2026-08-01T00:00:00.000Z' })
        .where(eq(ownerTeams.id, b.team.id));
      const now = new Date().toISOString();
      await ctx.db.insert(balanceVersions).values({
        status: 'active',
        valuesJson: JSON.stringify({ rookieLoanOvr: 68 }),
        createdBy: 'test',
        createdAt: now,
        updatedAt: now,
        activatedAt: now,
      });
      const { bCode } = await befriend(a, b);
      const res = await friendly(a.cookie, bCode);
      expect(res.status).toBe(201);
      const { match } = FriendlyRes.parse(await res.json()).data;
      expect(match.home.lines!.gk).toBe(68);
      expect(match.home.ovr).toBe(a.team.ovr);
      expect(match.away.ovr).toBe(b.team.ovr);
    });

    it.each([0, 1])(
      '친선전은 레이팅·전적·랭크 경기 수를 건드리지 않고 두 사람의 상대 전적만 남긴다 (시즌 %i)',
      async (season) => {
        if (season === 1) vi.setSystemTime(new Date('2026-10-06T00:01:00.000Z'));
        const a = await ownerWithTeam(5, 85, null, season);
        const b = await ownerWithTeam(3, 70, null, season);
        const { aCode, bCode } = await befriend(a, b);
        await addAppPushDevice(ctx, b.profileId);
        const res = await friendly(a.cookie, bCode);
        expect(res.status).toBe(201);
        const { match, h2h, matchesLeft } = FriendlyRes.parse(await res.json()).data;
        expect(match).toMatchObject({ friendly: true, mine: 'home' });
        expect([match.home.ratingChange, match.away.ratingChange]).toEqual([null, null]);
        expect(match.home.teamId).toBe(a.team.id);
        expect(match.away.teamId).toBe(b.team.id);
        expect(matchesLeft).toBe(FRIENDLY_MATCHES_PER_DAY - 1);
        const gf = match.home.goals;
        const ga = match.away.goals;
        expect(h2h).toEqual({ w: gf > ga ? 1 : 0, d: gf === ga ? 1 : 0, l: gf < ga ? 1 : 0 });

        for (const t of await ctx.db.select().from(ownerTeams)) {
          expect([t.rating, t.wins, t.draws, t.losses, t.goalsFor]).toEqual([1000, 0, 0, 0, 0]);
        }
        expect(await ctx.db.select().from(teamMatches)).toEqual([]);
        expect(await ctx.db.select().from(friendMatches)).toHaveLength(1);
        const message = (await ctx.db.select().from(notifications)).find(
          (n) => n.sourceKey === `friendly:${match.id}`,
        );
        expect(message).toMatchObject({
          profileId: b.profileId,
          kind: 'social',
          title: '친선전 결과가 도착했어요',
        });
        expect(message?.body).toContain(`${b.team.name} ${ga} : ${gf} ${a.team.name}`);
        const transport = vi
          .fn<typeof fetch>()
          .mockResolvedValue(Response.json({ data: [{ status: 'ok', id: 'friendly_ticket' }] }));
        await runPersonalPush(
          { ...ctx.env, ENVIRONMENT: 'production', PERSONAL_PUSH_ENABLED: '1' },
          Date.now(),
          transport,
        );
        expect(transport).toHaveBeenCalledTimes(1);
        expect(await ctx.db.select().from(pushDeliveries)).toMatchObject([
          { profileId: b.profileId, state: 'accepted' },
        ]);
        const owner = GetRes.parse(
          await (await call('GET', '/v1/owner-team', { cookie: a.cookie })).json(),
        ).data;
        expect(owner.matchesLeft).toBe(TEAM_MATCHES_PER_DAY);

        const aView = await friendsOf(a.cookie);
        expect(aView.friends[0]!.h2h).toEqual(h2h);
        expect(aView.recent.map((m) => [m.id, m.mine, m.friendly])).toEqual([
          [match.id, 'home', true],
        ]);
        expect(aView.matchesLeft).toBe(FRIENDLY_MATCHES_PER_DAY - 1);
        const bView = await friendsOf(b.cookie);
        expect(bView.friends[0]!.h2h).toEqual({ w: h2h.l, d: h2h.d, l: h2h.w });
        expect(bView.recent.map((m) => [m.id, m.mine])).toEqual([[match.id, 'away']]);
        // 받은 쪽의 친선전 수는 줄지 않는다.
        expect(bView.matchesLeft).toBe(FRIENDLY_MATCHES_PER_DAY);
        expect((await friendly(b.cookie, aCode)).status).toBe(201);
      },
    );

    it('guild practice verifies membership, opt-out, replay and shared friendly quota', async () => {
      const a = await ownerWithTeam(1),
        b = await ownerWithTeam(1);
      const now = new Date().toISOString();
      await ctx.db.insert(balanceVersions).values({
        version: 1,
        status: 'active',
        note: '',
        valuesJson: JSON.stringify({ guildOpen: 1 }),
        createdBy: 'test',
        createdAt: now,
        updatedAt: now,
        activatedAt: now,
      });
      await ctx.env.DB.prepare(
        "INSERT INTO guilds(id,name,name_key,code,emblem_json,lang,join_mode,created_at,last_active_at) VALUES ('g','test','test','ABCDEF','{}','ko','open',?,?)",
      )
        .bind(now, now)
        .run();
      const path = '/v1/guild-practice';
      const post = (cookie: string, body: object, key: string = crypto.randomUUID()) =>
        call('POST', path, { cookie, body, headers: { 'Idempotency-Key': key } });
      expect((await call('GET', path, { cookie: a.cookie })).status).toBe(409);
      for (const user of [a, b])
        await ctx.env.DB.prepare(
          "INSERT INTO guild_members(profile_id,guild_id,role,joined_at,seen_at) VALUES (?,'g','member',?,?)",
        )
          .bind(user.profileId, now, now)
          .run();
      const response = await call('GET', path, { cookie: a.cookie });
      expect(response.status).toBe(200);
      const info = (await response.json()) as { data: { players: string[] } };
      expect(info.data.players).toHaveLength(1);
      const body = { action: 'play', key: info.data.players[0] };
      const key = crypto.randomUUID();
      const played = await post(a.cookie, body, key);
      expect(played.status).toBe(201);
      const match = (await played.json()) as { data: { id: string; score: string } };
      const { fakeRoom } = await import('../test/chatRoom.js');
      const room = fakeRoom();
      ctx.env.CHAT = room.ns;
      const share = { action: 'share', id: match.data.id };
      expect((await post(b.cookie, share)).status).toBe(409);
      expect((await post(a.cookie, { ...share, score: '9:0' })).status).toBe(400);
      expect((await post(a.cookie, share)).status).toBe(200);
      expect((await post(a.cookie, share)).status).toBe(409);
      expect((await post(a.cookie, body, key)).status).toBe(201);
      expect((await friendsOf(a.cookie)).matchesLeft).toBe(FRIENDLY_MATCHES_PER_DAY - 1);
      expect((await friendsOf(b.cookie)).matchesLeft).toBe(FRIENDLY_MATCHES_PER_DAY);
      expect((await post(b.cookie, { action: 'allow', value: false })).status).toBe(200);
      expect((await post(a.cookie, body)).status).toBe(409);
    });

    it('친구가 아니거나 친구 팀이 없으면 친선전을 걸 수 없고, 하루 수를 넘으면 429', async () => {
      const a = await ownerWithTeam(1);
      const b = await ownerWithTeam(1);
      const bCode = (await friendsOf(b.cookie)).code;
      const notFriend = await friendly(a.cookie, bCode);
      expect(notFriend.status).toBe(404);
      expect(await reason(notFriend)).toBe('FRIEND_NOT_FOUND');

      const noTeam = await issueGoogleCookie(ctx);
      const { bCode: noTeamCode } = await befriend(a, noTeam);
      const r = await friendly(a.cookie, noTeamCode);
      expect(r.status).toBe(409);
      expect(await reason(r)).toBe('FRIEND_TEAM_REQUIRED');

      await befriend(a, b);
      for (let i = 0; i < FRIENDLY_MATCHES_PER_DAY; i++)
        expect((await friendly(a.cookie, bCode)).status).toBe(201);
      const over = await friendly(a.cookie, bCode);
      expect(over.status).toBe(429);
      expect(await reason(over)).toBe('FRIENDLY_DAILY_LIMIT');
    });

    it('T-11-113 개막 뒤 프리시즌 팀을 고쳐 프리시즌 친선전을 하고, 창단 멤버로 보인다 — 지난 랭킹·업적은 그대로', async () => {
      const a = await ownerWithTeam(1);
      const b = await issueGoogleCookie(ctx, { nickname: '창단' });
      const bPre = await addCareer(b.profileId, { peak: 85 });
      const { bCode } = await befriend(a, b);
      vi.setSystemTime(new Date('2026-10-10T00:00:00.000Z')); // 시즌 1
      const bS1 = await addCareer(b.profileId, { serviceSeason: 1 });
      const preFriendly = (cookie: string, code: string) =>
        call('POST', `/v1/friends/${code}/matches?season=0`, { cookie, headers: idem() });

      const view = await friendsOf(a.cookie);
      expect(view).toMatchObject({ canPlay: false, canPlayPreseason: true });
      expect(view.friends[0]).toMatchObject({
        name: '창단',
        founder: true,
        preseasonTeam: null,
        profileTeamId: null,
      });
      const none = await preFriendly(a.cookie, bCode);
      expect(none.status).toBe(409);
      expect(await reason(none)).toBe('FRIEND_TEAM_REQUIRED');

      // 프리시즌 팀은 지금 가진 프리시즌 선수로만 고친다. 다른 지난 시즌·시즌 1 선수는 안 된다.
      expect((await putTeam(b.cookie, { season: 0, slots: slots(bS1) })).status).toBe(400);
      expect((await putTeam(b.cookie, { season: 2, slots: slots(bPre) })).status).toBe(409);
      const legacy = await putTeam(b.cookie, { season: 0, name: '레전드 FC', slots: slots(bPre) });
      expect(legacy.status).toBe(200);
      const legacyTeam = PutRes.parse(await legacy.json()).data.team;
      expect(legacyTeam).toMatchObject({ season: 0, name: '레전드 FC' });
      const withLegacy = (await friendsOf(a.cookie)).friends[0]!;
      expect(withLegacy.preseasonTeam).toMatchObject({ name: '레전드 FC' });
      // T-11-601 이번 시즌 팀이 없어도 가장 최근 팀으로 구단주 프로필을 연다.
      expect(withLegacy).toMatchObject({ team: null, profileTeamId: legacyTeam!.id });

      const played = await preFriendly(a.cookie, bCode);
      expect(played.status).toBe(201);
      // 이번 시즌 친선전은 여전히 이번 시즌 팀이 있어야 한다.
      expect(await reason(await friendly(a.cookie, bCode))).toBe('TEAM_REQUIRED');

      // 이미 있던 프리시즌 팀을 고쳐도 최종 기록(랭킹·팀 프로필)은 그대로이고, 친선전·내 팀 화면만 새 편성을 쓴다.
      const aNew = await addCareer(a.profileId, { peak: 95 });
      const edited = await putTeam(a.cookie, { season: 0, name: '새 이름', slots: slots(aNew) });
      expect(PutRes.parse(await edited.json()).data.team).toMatchObject({
        id: a.team.id,
        name: '새 이름',
      });
      const mineNow = GetRes.parse(
        await (await call('GET', '/v1/owner-team?season=0', { cookie: a.cookie })).json(),
      ).data.team!;
      expect(mineNow.slots[0]!.careerId).toBe(aNew);
      // 개막 뒤 만든 프리시즌 팀은 프리시즌 최종 랭킹·팀 업적에 들지 않는다.
      const ranking = successEnvelope(TeamRankResponseSchema).parse(
        await (await call('GET', '/v1/teams?season=0')).json(),
      ).data.items;
      expect(ranking.map((t) => [t.teamId, t.name, t.ovr])).toEqual([
        [a.team.id, a.team.name, a.team.ovr],
      ]);
      const ach = AchRes.parse(
        await (
          await call('GET', '/v1/owner-team/achievements?season=0', { cookie: b.cookie })
        ).json(),
      ).data;
      expect(ach.groups.some((g) => g.id === 'team')).toBe(false);
      const team = GetRes.parse(
        await (await call('GET', '/v1/owner-team?season=0', { cookie: b.cookie })).json(),
      ).data;
      expect(team).toMatchObject({ season: 0, current: 1, founder: true });
    });

    it('지난 시즌 선수는 급여 예산 없이 몇 명이든 넣고, 카드 시즌이 보인다', async () => {
      const a = await issueGoogleCookie(ctx, { nickname: '급여' });
      const stars: string[] = [];
      for (let i = 0; i < 10; i++) stars.push(await addCareer(a.profileId, { peak: 99 }));
      vi.setSystemTime(new Date('2026-10-10T00:00:00.000Z')); // 시즌 1
      const s1 = await addCareer(a.profileId, { serviceSeason: 1, peak: 99 });
      // 예전 밸런스 버전에 남은 예산 값도 더는 읽지 않는다.
      const now = new Date().toISOString();
      await ctx.db.insert(balanceVersions).values({
        status: 'active',
        valuesJson: JSON.stringify({ pastSalaryBudget: 20 }),
        createdBy: 'test',
        createdAt: now,
        updatedAt: now,
        activatedAt: now,
      });

      const view = GetRes.parse(
        await (await call('GET', '/v1/owner-team', { cookie: a.cookie })).json(),
      ).data;
      expect(view.season).toBe(1);
      // OTA 전의 옛 앱이 편성을 막지 않게 닿지 않는 예산을 보낸다.
      expect(view.pastSalaryBudget).toBe(LEGACY_NO_SALARY_BUDGET);
      expect(view.players.find((p) => p.careerId === s1)?.season).toBe(1);
      expect(view.players.find((p) => p.careerId === stars[0])?.season).toBe(0);

      const ok = await putTeam(a.cookie, { slots: slots(s1, ...stars) });
      expect(ok.status).toBe(200);
      const team = PutRes.parse(await ok.json()).data.team;
      expect(team.season).toBe(1);
      expect(team.slots.map((s) => s.season)).toEqual([1, ...Array(10).fill(0)]);
    });

    it('친구를 끊으면 두 줄이 지워지고, 프로필을 지우면 친구 줄과 친선전이 사라진다', async () => {
      const a = await ownerWithTeam(1);
      const b = await ownerWithTeam(1);
      const c = await ownerWithTeam(1);
      const { bCode } = await befriend(a, b);
      const del = await call('DELETE', `/v1/friends/${bCode}`, { cookie: a.cookie });
      expect(FriendDelRes.parse(await del.json()).data.removed).toBe(true);
      expect(
        FriendDelRes.parse(
          await (await call('DELETE', `/v1/friends/${bCode}`, { cookie: a.cookie })).json(),
        ).data.removed,
      ).toBe(false);
      expect(await ctx.db.select().from(friends)).toEqual([]);

      const { bCode: cCode } = await befriend(a, c);
      expect((await friendly(a.cookie, cCode)).status).toBe(201);
      expect((await deleteProfile(ctx.env, c.cookie, 'friend-del')).status).toBe(204);
      expect(await ctx.db.select().from(friends)).toEqual([]);
      expect(await ctx.db.select().from(friendMatches)).toEqual([]);
      // 지운 사람의 코드로는 더 찾을 수 없다.
      expect((await request(a.cookie, { code: cCode })).status).toBe(404);
    });
  });

  describe('T-11-552 시즌이 넘어간 뒤 끝나지 않은 지난 시즌 컵', () => {
    it('컵에 참가 중인 시즌 1 팀은 시즌 2에도 컵 명단으로 고치고, 선발은 방출 · 판매할 수 없다', async () => {
      vi.setSystemTime(new Date('2026-10-20T03:00:00.000Z'));
      const a = await ownerWithTeam(9, 80, null, 1);
      const b = await ownerWithTeam(8, 80, null, 1);
      expect(a.team.season).toBe(1);
      const now = '2026-10-20T03:00:00.000Z';
      await ctx.db.insert(cupEntries).values({
        cupId: 's1-1',
        teamId: a.team.id,
        profileId: a.profileId,
        name: a.team.name,
        manager: a.team.manager,
        ovr: a.team.ovr,
        createdAt: now,
        updatedAt: now,
      });
      await toSeason2();
      const got = GetRes.parse(
        await (await call('GET', '/v1/owner-team', { cookie: a.cookie })).json(),
      ).data;
      expect(got).toMatchObject({ season: 2, current: 2, cupSeason: 1 });
      // 참가 중인 시즌 1 팀은 고친다(친선 편성이 아니라 컵이 읽는 명단 칸).
      const res = await putTeam(a.cookie, { season: 1, slots: slots(...a.ids.slice(1)) });
      expect(res.status).toBe(200);
      const [row] = await ctx.db.select().from(ownerTeams).where(eq(ownerTeams.id, a.team.id));
      expect(row!.filled).toBe(8);
      expect(row!.friendlyJson).toBeNull();
      // 참가하지 않은 구단주의 시즌 1 팀은 그대로 보기만 한다.
      const closed = await putTeam(b.cookie, { season: 1, slots: slots(...b.ids.slice(1)) });
      expect(closed.status).toBe(409);
      const none = GetRes.parse(
        await (await call('GET', '/v1/owner-team', { cookie: b.cookie })).json(),
      ).data;
      expect(none.cupSeason).toBeNull();
      // 시즌 1 컵 선발은 시즌 2에도 방출할 수 없다.
      const release = await call('POST', '/v1/cards/release', {
        cookie: a.cookie,
        headers: idem(),
        body: { careerIds: [a.ids[1]] },
      });
      expect(release.status).toBe(409);
      expect(
        ((await release.json()) as { error: { details?: { reason?: string } } }).error.details
          ?.reason,
      ).toBe('CUP_CARD_LOCKED');
    });
  });
});
