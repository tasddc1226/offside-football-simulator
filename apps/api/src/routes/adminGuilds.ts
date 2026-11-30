// T-11-860f 길드 운영 도구(한국어만): 목록(이름 · 인원 · 열린 신고 수) · 상세(길드원 · 역할) · 해산 · 길드장 교체.
// 이름 강제 변경은 이름 신고(name_reports kind guild) 처리로 가린다. 채팅 줄 신고는 채팅 신고 목록(room guild)에서 처리한다.
import {
  AdminGuildDetailSchema,
  AdminGuildLeaderBodySchema,
  AdminGuildListSchema,
  type AdminGuildRow,
} from '@offside/contracts';
import type { Hono } from 'hono';
import { requireAdmin } from '../auth/admin.js';
import {
  adminDisbandGuild,
  adminListGuilds,
  guildById,
  guildByIdAny,
  membersOf,
  openReportCounts,
  transferLeader,
  type GuildRow,
} from '../db/repos/guilds.js';
import { purgeEdge, waitUntil } from '../edgeCache.js';
import { guildRoom } from '../chat/socket.js';
import { EDGE } from '../edgeKeys.js';
import { getDb, type AppEnv } from '../env.js';
import { NO_STORE, conflictError, notFoundError, nowIso, ok, readBody } from './shared.js';

const PAGE = 50;

const rowOf = (g: GuildRow, n: { chat: number; name: number } | undefined): AdminGuildRow => ({
  id: g.id,
  name: g.name,
  lang: g.lang,
  members: g.member_count,
  hidden: !!g.hidden,
  disbandedAt: g.disbanded_at,
  createdAt: g.created_at,
  lastActiveAt: g.last_active_at,
  chatReports: n?.chat ?? 0,
  nameReports: n?.name ?? 0,
});

export function registerAdminGuildRoutes(app: Hono<AppEnv>): void {
  app.get('/v1/admin/guilds', async (c) => {
    await requireAdmin(c);
    const db = getDb(c);
    const page = Math.max(0, Math.min(200, Number(c.req.query('page') ?? 0) || 0));
    const rows = await adminListGuilds(db, { q: c.req.query('q')?.slice(0, 40), page, size: PAGE });
    const items = rows.slice(0, PAGE);
    const counts = await openReportCounts(
      db,
      items.map((g) => g.id),
    );
    return ok(
      c,
      AdminGuildListSchema,
      { items: items.map((g) => rowOf(g, counts.get(g.id))), more: rows.length > PAGE },
      200,
      NO_STORE,
    );
  });

  app.get('/v1/admin/guilds/:id', async (c) => {
    await requireAdmin(c);
    const db = getDb(c);
    const g = await guildByIdAny(db, c.req.param('id')); // 해산한 길드도 연다(목록에 보이므로)
    if (!g) throw notFoundError('길드를 찾을 수 없어요.', 'GUILD_NOT_FOUND'); // i18n-ignore 운영 도구
    const [members, counts] = await Promise.all([
      membersOf(db, g.id),
      openReportCounts(db, [g.id]),
    ]);
    return ok(
      c,
      AdminGuildDetailSchema,
      {
        guild: { ...rowOf(g, counts.get(g.id)), intro: g.intro, code: g.code },
        members: members.map((m) => ({
          profileId: m.profile_id,
          nickname: m.nickname,
          role: m.role,
          joinedAt: m.joined_at,
          seenAt: m.seen_at,
        })),
      },
      200,
      NO_STORE,
    );
  });

  // 해산 — 인원과 상관없이. 열린 소켓은 모두 닫는다(길드원마다 evict).
  app.post('/v1/admin/guilds/:id/disband', async (c) => {
    await requireAdmin(c);
    const db = getDb(c);
    const g = await guildById(db, c.req.param('id'));
    if (!g) throw notFoundError('길드를 찾을 수 없어요.', 'GUILD_NOT_FOUND'); // i18n-ignore 운영 도구
    const removed = await adminDisbandGuild(db, g.id, nowIso());
    if (!removed) throw conflictError('이미 해산한 길드예요.', 'GUILD_CLOSED'); // i18n-ignore 운영 도구
    const ns = c.env.CHAT;
    if (ns)
      waitUntil(
        c,
        (async () => {
          const room = guildRoom(ns, g.id);
          for (const id of removed) await room.evict(id);
        })(),
      );
    purgeEdge(c, [EDGE.guild(g.id)]);
    return c.body(null, 204);
  });

  // 길드장 교체 — 지금 길드장은 길드원이 된다.
  app.post('/v1/admin/guilds/:id/leader', async (c) => {
    await requireAdmin(c);
    const db = getDb(c);
    const { profileId } = readBody(c, AdminGuildLeaderBodySchema);
    const id = c.req.param('id');
    const members = await membersOf(db, id);
    const leader = members.find((m) => m.role === 'leader');
    const to = members.find((m) => m.profile_id === profileId);
    if (!leader || !to || to.role === 'leader')
      throw notFoundError('길드원을 찾을 수 없어요.', 'GUILD_MEMBER_NOT_FOUND'); // i18n-ignore 운영 도구
    if (!(await transferLeader(db, id, leader.profile_id, profileId, 'member', nowIso())))
      throw conflictError('잠시 뒤 다시 시도해 주세요.', 'GUILD_BUSY'); // i18n-ignore 운영 도구
    purgeEdge(c, [EDGE.guild(id)]);
    return c.body(null, 204);
  });
}
