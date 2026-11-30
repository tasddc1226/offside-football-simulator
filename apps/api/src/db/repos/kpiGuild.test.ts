// T-11-860f 운영 지표의 길드 지금 상태: 있는 길드 · 길드원 · 7일 안 접속 길드원 · 지난주 미션 단계별 길드 수.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestD1, type TestD1 } from '../../test/d1.js';
import { issueCookie } from '../../test/http.js';
import { guildMembers, guilds, guildWeeks } from '../schema.js';
import { collectGuildSnapshot } from './kpi.js';

const EMBLEM = JSON.stringify({
  shape: 's',
  pattern: 'plain',
  text: 'FC',
  bg: '#1c4a35',
  fg: '#f0b437',
});
// 2026-12-08(화) 정오 KST. 지난주는 2026-11-30 주.
const AT = Date.parse('2026-12-08T03:00:00.000Z');

describe('collectGuildSnapshot (T-11-860f)', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
  });
  afterEach(() => ctx.dispose());

  it('해산한 길드는 빼고, 지난주 미션은 단계마다 센다', async () => {
    const people = await Promise.all([0, 1, 2].map(() => issueCookie(ctx)));
    const row = (id: string, disbandedAt: string | null) => ({
      id,
      name: id,
      nameKey: id,
      code: id.toUpperCase(),
      emblemJson: EMBLEM,
      lang: 'ko' as const,
      joinMode: 'open' as const,
      createdAt: '2026-11-01T00:00:00.000Z',
      lastActiveAt: '2026-11-01T00:00:00.000Z',
      disbandedAt,
    });
    await ctx.db
      .insert(guilds)
      .values([row('g1', null), row('g2', null), row('g3', '2026-12-01T00:00:00.000Z')]);
    await ctx.db.insert(guildMembers).values([
      {
        profileId: people[0]!.profileId,
        guildId: 'g1',
        role: 'leader',
        joinedAt: '2026-11-01T00:00:00.000Z',
        seenAt: '2026-12-07T00:00:00.000Z',
      },
      {
        profileId: people[1]!.profileId,
        guildId: 'g1',
        role: 'member',
        joinedAt: '2026-11-01T00:00:00.000Z',
        seenAt: '2026-11-20T00:00:00.000Z',
      },
      {
        profileId: people[2]!.profileId,
        guildId: 'g2',
        role: 'leader',
        joinedAt: '2026-11-01T00:00:00.000Z',
        seenAt: '2026-12-02T00:00:00.000Z',
      },
    ]);
    const week = (guildId: string, w: string, stage: number) => ({
      guildId,
      week: w,
      mission: 'seasons',
      progress: 10,
      stage,
      members: 2,
      closedAt: '2026-12-07T00:00:00.000Z',
    });
    await ctx.db
      .insert(guildWeeks)
      .values([
        week('g1', '2026-11-30', 2),
        week('g2', '2026-11-30', 0),
        week('g2', '2026-11-23', 3),
      ]);

    const rows = await collectGuildSnapshot(ctx.env.DB, AT);
    expect(rows).toEqual([
      { metric: 'guild_count', dim: 'all', value: 2 },
      { metric: 'guild_members', dim: 'all', value: 3 },
      { metric: 'guild_members_active7', dim: 'all', value: 2 },
      { metric: 'guild_mission_done', dim: '2', value: 1 },
    ]);
  });
});
