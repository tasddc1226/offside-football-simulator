import {
  GUILD_ACTIVE_MS,
  GUILD_APPLICATION_MS,
  GUILD_CODE_CHARS,
  GUILD_CODE_LEN,
  GUILD_IDLE_MS,
  GUILD_KICK_BAN_MS,
  GUILD_LEADER_IDLE_MS,
  GUILD_LEAVE_COOLDOWN_MS,
  GUILD_MAX_MEMBERS,
  GUILD_MAX_OFFICERS,
  GUILD_NAME_HOLD_MS,
  GUILD_PAGE,
  GUILD_SEEN_EVERY_MS,
  GUILD_TIDY_KEEP_MS,
  guildNameKey,
  guildWeekOf,
  guildWeekShift,
  type GuildEmblem,
  type GuildJoinMode,
  type GuildLang,
  type GuildRole,
} from '@offside/contracts/guild';
import { and, desc, inArray, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import {
  guildApplications,
  guildBans,
  guildMembers,
  guildTidied,
  ownerTeams,
  guildWeekMembers,
  guilds,
  profiles,
} from '../schema.js';

// T-11-860 길드 저장소. 인원 상한 · 한 사람 한 길드 · 권한 조건을 SQL 조건(가드)으로 걸어 한 batch(트랜잭션) 안에서 지킨다 —
// 동시에 들어와도 21번째 길드원이 생기지 않는다. 모든 표가 작아(길드 수천 · 길드원 수만) 큰 표 인덱스가 없다. 읽기는 기본 키 ·
// guild_members_guild_idx · guilds_list_idx만 탄다.

const d1 = (db: Db) => db.$client as D1Database;
const iso = (ms: number) => new Date(ms).toISOString();

export type GuildRow = {
  id: string;
  name: string;
  name_key: string;
  code: string;
  emblem_json: string;
  intro: string;
  lang: GuildLang;
  join_mode: GuildJoinMode;
  welcome_new: number;
  member_count: number;
  hidden: number;
  created_at: string;
  renamed_at: string | null;
  last_active_at: string;
  disbanded_at: string | null;
  /** T-11-928 누적 경험치(마이그레이션 0193 전 캐시 · 대역에는 없을 수 있다). */
  xp?: number;
};
export type MemberRow = {
  profile_id: string;
  guild_id: string;
  role: GuildRole;
  joined_at: string;
  seen_at: string;
};
/** last_seen_at은 프로필 접속 기록(앱 · 웹을 열 때와 길드원의 시즌 업로드 · 첫 은퇴 때 한 시간에 한 번 갱신). */
export type MemberView = MemberRow & { nickname: string | null; last_seen_at: string | null };

export const emblemOf = (row: Pick<GuildRow, 'emblem_json'>): GuildEmblem => {
  try {
    return JSON.parse(row.emblem_json) as GuildEmblem;
  } catch {
    return { shape: 's', pattern: 'plain', text: 'G', bg: '#1c4a35', fg: '#f0b437' };
  }
};

/** 새 초대 코드(겹치면 만들기 쪽이 다시 뽑는다). */
export function newGuildCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(GUILD_CODE_LEN));
  return [...bytes].map((b) => GUILD_CODE_CHARS[b % GUILD_CODE_CHARS.length]).join('');
}

/** 살아 있는(해산하지 않은) 길드 한 개. */
export async function guildById(db: Db, id: string): Promise<GuildRow | null> {
  return d1(db)
    .prepare('SELECT * FROM guilds WHERE id = ? AND disbanded_at IS NULL')
    .bind(id)
    .first<GuildRow>();
}

/** 운영 도구용 — 해산한 길드도 돌려준다. */
export async function guildByIdAny(db: Db, id: string): Promise<GuildRow | null> {
  return d1(db).prepare('SELECT * FROM guilds WHERE id = ?').bind(id).first<GuildRow>();
}

export async function guildByCode(db: Db, code: string): Promise<GuildRow | null> {
  return d1(db)
    .prepare('SELECT * FROM guilds WHERE code = ? AND disbanded_at IS NULL')
    .bind(code)
    .first<GuildRow>();
}

/** 내 길드원 줄과 길드(기본 키 조회 한 번). */
export async function membershipOf(
  db: Db,
  profileId: string,
): Promise<{ member: MemberRow; guild: GuildRow } | null> {
  const row = await d1(db)
    .prepare(
      `SELECT m.profile_id, m.guild_id, m.role, m.joined_at, m.seen_at, g.*
       FROM guild_members m JOIN guilds g ON g.id = m.guild_id WHERE m.profile_id = ?`,
    )
    .bind(profileId)
    .first<MemberRow & GuildRow>();
  if (!row) return null;
  const { profile_id, guild_id, role, joined_at, seen_at, ...guild } = row;
  return { member: { profile_id, guild_id, role, joined_at, seen_at }, guild: guild as GuildRow };
}

/**
 * T-11-860e 업로드 읽기 batch에 끼우는 내 길드(기본 키 한 줄). 길드원이 아니면 빈 배열.
 * T-11-995 프로필 접속 기록도 기본 키로 같이 읽는다(업로드 뒤 접속 기록을 쓸지 쿼리 없이 고르려고).
 */
export const guildMemberQuery = (db: Db, profileId: string) =>
  db
    .select({
      guildId: guildMembers.guildId,
      joinedAt: guildMembers.joinedAt,
      memberCount: guilds.memberCount,
      lastSeenAt: profiles.lastSeenAt,
    })
    .from(guildMembers)
    .innerJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .leftJoin(profiles, eq(profiles.id, guildMembers.profileId))
    .where(eq(guildMembers.profileId, profileId))
    .limit(1);
/**
 * T-11-944 구단주 프로필의 소속 길드(기본 키 한 줄 + 길드 한 줄). 해산했거나 신고로 가려진 길드는 싣지 않는다.
 */
export const ownerGuildQuery = (db: Db, profileId: string) =>
  db
    .select({ id: guilds.id, name: guilds.name, emblemJson: guilds.emblemJson })
    .from(guildMembers)
    .innerJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .where(
      and(
        eq(guildMembers.profileId, profileId),
        eq(guilds.hidden, false),
        isNull(guilds.disbandedAt),
      ),
    )
    .limit(1);
export type GuildMemberBrief = {
  guildId: string;
  joinedAt: string;
  memberCount: number;
  /** 프로필 접속 기록(guildMemberQuery가 읽는다). 모르면 비운다. */
  lastSeenAt?: string | null;
};

/** 길드원 모두(닉네임 · 프로필 접속 기록 포함, 많아야 GUILD_MAX_MEMBERS명). */
export async function membersOf(db: Db, guildId: string): Promise<MemberView[]> {
  const { results } = await d1(db)
    .prepare(
      `SELECT m.profile_id, m.guild_id, m.role, m.joined_at, m.seen_at, p.nickname, p.last_seen_at
       FROM guild_members m LEFT JOIN profiles p ON p.id = m.profile_id
       WHERE m.guild_id = ? ORDER BY m.joined_at LIMIT ?`,
    )
    .bind(guildId, GUILD_MAX_MEMBERS * 2)
    .all<MemberView>();
  return results;
}

/** 지금 걸린 가입 제한 — 전체 쿨다운('*')과 그 길드 추방 중 늦게 끝나는 시각. 없으면 null. */
export async function banUntil(
  db: Db,
  profileId: string,
  guildId: string | null,
  now: string,
): Promise<{ until: string; guildId: string } | null> {
  return d1(db)
    .prepare(
      `SELECT guild_id AS guildId, until FROM guild_bans
       WHERE profile_id = ? AND guild_id IN ('*', ?) AND until > ? ORDER BY until DESC LIMIT 1`,
    )
    .bind(profileId, guildId ?? '*', now)
    .first<{ until: string; guildId: string }>();
}

/**
 * T-11-860i since 뒤에 길드에서 나왔거나(탈퇴 · 해산, 24시간 쿨다운) 내보내졌는가(그 길드 7일 금지). 가입 제한 행은 늦게 끝나는
 * 쪽으로만 늘어나고 지우지 않으므로, 끝 시각에서 제한 길이를 빼면 마지막으로 빠진 시각이다.
 */
export async function leftGuildSince(db: Db, profileId: string, since: string): Promise<boolean> {
  const at = Date.parse(since);
  const row = await d1(db)
    .prepare(
      `SELECT 1 AS ok FROM guild_bans WHERE profile_id = ?1
       AND ((guild_id = '*' AND until > ?2) OR (guild_id <> '*' AND until > ?3)) LIMIT 1`,
    )
    .bind(profileId, iso(at + GUILD_LEAVE_COOLDOWN_MS), iso(at + GUILD_KICK_BAN_MS))
    .first<{ ok: number }>();
  return !!row;
}

/** 쿨다운 · 재가입 금지. 같은 batch의 앞 쓰기로 left 길드에서 실제로 빠졌을 때만 건다(실패한 탈퇴 · 추방엔 걸지 않는다). */
const banStatement = (db: Db, profileId: string, guildId: string, until: string, left: string) =>
  d1(db)
    .prepare(
      `INSERT INTO guild_bans (profile_id, guild_id, until)
       SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM guild_members WHERE profile_id = ?1 AND guild_id = ?4)
       ON CONFLICT (profile_id, guild_id) DO UPDATE SET until = max(until, excluded.until)`,
    )
    .bind(profileId, guildId, until, left);

const recountStatement = (db: Db, guildId: string) =>
  d1(db)
    .prepare(
      'UPDATE guilds SET member_count = (SELECT count(*) FROM guild_members WHERE guild_id = ?1) WHERE id = ?1',
    )
    .bind(guildId);

/**
 * 가입 문장(길드가 살아 있고 자리가 있을 때만 들어간다, 이미 다른 길드원이면 아무것도 안 한다) + 인원 다시 세기 + 들어갔으면
 * 그 사람의 다른 신청 지우기. 첫 문장의 changes가 1이면 들어간 것이다.
 * T-11-927 자리 정리로 나간 지 30일 안에 같은 길드로 돌아오면 가입일(joined_at)을 되살리고, 들어갔으면 정리 기록을 지운다
 * (맨 끝 문장이라 앞 문장 결과의 위치는 그대로다).
 */
export function joinStatements(
  db: Db,
  profileId: string,
  guildId: string,
  role: GuildRole,
  now: string,
) {
  return [
    d1(db)
      .prepare(
        `INSERT INTO guild_members (profile_id, guild_id, role, joined_at, seen_at)
         SELECT ?1, ?2, ?3, COALESCE((SELECT t.joined_at FROM guild_tidied t
             WHERE t.profile_id = ?1 AND t.guild_id = ?2 AND t.at >= ?6), ?4), ?4
         WHERE EXISTS (SELECT 1 FROM guilds WHERE id = ?2 AND disbanded_at IS NULL)
           AND (SELECT count(*) FROM guild_members WHERE guild_id = ?2) < ?5
         ON CONFLICT (profile_id) DO NOTHING`,
      )
      .bind(
        profileId,
        guildId,
        role,
        now,
        GUILD_MAX_MEMBERS,
        iso(Date.parse(now) - GUILD_TIDY_KEEP_MS),
      ),
    recountStatement(db, guildId),
    d1(db)
      .prepare(
        `DELETE FROM guild_applications WHERE profile_id = ?1
         AND EXISTS (SELECT 1 FROM guild_members WHERE profile_id = ?1)`,
      )
      .bind(profileId),
    d1(db)
      .prepare(
        `DELETE FROM guild_tidied WHERE profile_id = ?1
         AND EXISTS (SELECT 1 FROM guild_members WHERE profile_id = ?1)`,
      )
      .bind(profileId),
  ];
}

/** 가입. 들어갔으면 true(자리가 없거나 이미 길드원이면 false). */
export async function joinGuild(
  db: Db,
  profileId: string,
  guildId: string,
  now: string,
): Promise<boolean> {
  const [insert] = await d1(db).batch(joinStatements(db, profileId, guildId, 'member', now));
  return (insert?.meta.changes ?? 0) === 1;
}

export type NewGuild = {
  id: string;
  name: string;
  nameKey: string;
  code: string;
  emblem: GuildEmblem;
  intro: string;
  lang: GuildLang;
  joinMode: GuildJoinMode;
  welcomeNew: boolean;
};

/**
 * 길드를 만들고 만든 사람을 길드장으로 넣는다. 묶어 둔 기간이 지난 해산 길드가 같은 이름을 들고 있으면 먼저 지운다. 이름 ·
 * 코드가 겹치거나 이미 길드원이면 UNIQUE 오류가 나고 아무것도 남지 않는다(트랜잭션).
 */
export async function createGuild(db: Db, profileId: string, g: NewGuild, now: string) {
  const hold = iso(Date.parse(now) - GUILD_NAME_HOLD_MS);
  await d1(db).batch([
    d1(db)
      .prepare(
        'DELETE FROM guilds WHERE name_key = ? AND disbanded_at IS NOT NULL AND disbanded_at < ?',
      )
      .bind(g.nameKey, hold),
    d1(db)
      .prepare(
        `INSERT INTO guilds (id, name, name_key, code, emblem_json, intro, lang, join_mode, welcome_new,
           member_count, hidden, created_at, renamed_at, last_active_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, NULL, ?)`,
      )
      .bind(
        g.id,
        g.name,
        g.nameKey,
        g.code,
        JSON.stringify(g.emblem),
        g.intro,
        g.lang,
        g.joinMode,
        g.welcomeNew ? 1 : 0,
        now,
        now,
      ),
    d1(db)
      .prepare(
        `INSERT INTO guild_members (profile_id, guild_id, role, joined_at, seen_at) VALUES (?, ?, 'leader', ?, ?)`,
      )
      .bind(profileId, g.id, now, now),
    d1(db).prepare('DELETE FROM guild_applications WHERE profile_id = ?').bind(profileId),
    // T-11-927 다른 길드를 만들었으니 옛 길드 가입일은 더 쓰지 않는다.
    d1(db).prepare('DELETE FROM guild_tidied WHERE profile_id = ?').bind(profileId),
  ]);
}

/** 탈퇴(길드장이 아닐 때). 24시간 쿨다운을 건다. 빠졌으면 true. */
export async function leaveGuild(db: Db, m: MemberRow, now: string): Promise<boolean> {
  const [del] = await d1(db).batch([
    d1(db)
      .prepare(
        `DELETE FROM guild_members WHERE profile_id = ? AND guild_id = ? AND role != 'leader'`,
      )
      .bind(m.profile_id, m.guild_id),
    recountStatement(db, m.guild_id),
    banStatement(db, m.profile_id, '*', iso(Date.parse(now) + GUILD_LEAVE_COOLDOWN_MS), m.guild_id),
  ]);
  return (del?.meta.changes ?? 0) === 1;
}

/** 해산 — 길드장 혼자 남았을 때만. 이름은 GUILD_NAME_HOLD_MS 동안 묶인다. 해산했으면 true. */
export async function disbandGuild(db: Db, m: MemberRow, now: string): Promise<boolean> {
  const [upd] = await d1(db).batch([
    d1(db)
      .prepare(
        `UPDATE guilds SET disbanded_at = ?2, member_count = 0 WHERE id = ?1 AND disbanded_at IS NULL
         AND (SELECT count(*) FROM guild_members WHERE guild_id = ?1) = 1`,
      )
      .bind(m.guild_id, now),
    d1(db)
      .prepare(
        `DELETE FROM guild_members WHERE guild_id = ?1
         AND EXISTS (SELECT 1 FROM guilds WHERE id = ?1 AND disbanded_at IS NOT NULL)`,
      )
      .bind(m.guild_id),
    d1(db)
      .prepare(
        `DELETE FROM guild_applications WHERE guild_id = ?1
         AND EXISTS (SELECT 1 FROM guilds WHERE id = ?1 AND disbanded_at IS NOT NULL)`,
      )
      .bind(m.guild_id),
    banStatement(db, m.profile_id, '*', iso(Date.parse(now) + GUILD_LEAVE_COOLDOWN_MS), m.guild_id),
  ]);
  return (upd?.meta.changes ?? 0) === 1;
}

/** 추방 — 대상의 역할이 그대로일 때만. 같은 길드 7일 재가입 금지. 빠졌으면 true. */
export async function kickMember(
  db: Db,
  guildId: string,
  target: Pick<MemberRow, 'profile_id' | 'role'>,
  now: string,
): Promise<boolean> {
  const [del] = await d1(db).batch([
    d1(db)
      .prepare('DELETE FROM guild_members WHERE profile_id = ? AND guild_id = ? AND role = ?')
      .bind(target.profile_id, guildId, target.role),
    recountStatement(db, guildId),
    banStatement(db, target.profile_id, guildId, iso(Date.parse(now) + GUILD_KICK_BAN_MS), guildId),
  ]);
  return (del?.meta.changes ?? 0) === 1;
}

/**
 * T-11-927 오래 접속하지 않은 길드원인가 — 길드 화면 기록과 프로필 접속 기록이 모두 GUILD_IDLE_MS 넘게 지났다(화면의
 * 'N일 전 접속'과 같은 값). 프로필 접속 기록이 없으면 길드 화면 기록만 본다.
 */
export function isIdleMember(
  m: Pick<MemberView, 'seen_at' | 'last_seen_at'>,
  now: string,
): boolean {
  const cut = iso(Date.parse(now) - GUILD_IDLE_MS);
  return m.seen_at < cut && (!m.last_seen_at || m.last_seen_at < cut);
}

/**
 * T-11-927 자리 정리 — 고른 길드원 가운데 지금도 오래 접속하지 않았고, 지난주 · 지지난주 미션 기여가 없고, 내 역할로 내보낼 수
 * 있는 사람만 내보낸다(쓰기 순간 SQL 가드로 다시 판정). 추방과 달리 재가입 제한을 걸지 않고, 30일 안에 돌아오면 가입일을
 * 되살리도록 guild_tidied에 남긴다. 한 batch(근속 남기기 → 내보내기 → 인원 다시 세기). 실제로 내보낸 프로필 id를 돌려준다.
 */
export async function tidyMembers(
  db: Db,
  input: {
    guildId: string;
    me: string;
    /** 부길드장이면 길드원만, 길드장이면 길드장이 아닌 사람. */
    myRole: 'leader' | 'officer';
    profileIds: readonly string[];
    now: string;
  },
): Promise<string[]> {
  const ids = [...new Set(input.profileIds)].filter((id) => id !== input.me);
  if (ids.length === 0) return [];
  const cut = iso(Date.parse(input.now) - GUILD_IDLE_MS);
  const week = guildWeekOf(input.now);
  const marks = ids.map((_, i) => `?${i + 7}`).join(', ');
  const guard = `guild_id = ?1 AND profile_id IN (${marks}) AND profile_id != ?2
    AND ${input.myRole === 'leader' ? "role != 'leader'" : "role = 'member'"}
    AND seen_at < ?3
    AND NOT EXISTS (SELECT 1 FROM profiles p
      WHERE p.id = guild_members.profile_id AND p.last_seen_at >= ?3)
    AND NOT EXISTS (SELECT 1 FROM guild_week_members w
      WHERE w.week IN (?4, ?5) AND w.profile_id = guild_members.profile_id)`;
  const params = [
    input.guildId,
    input.me,
    cut,
    guildWeekShift(week, -1),
    guildWeekShift(week, -2),
    input.now,
    ...ids,
  ];
  const [, del] = await d1(db).batch([
    d1(db)
      .prepare(
        `INSERT OR REPLACE INTO guild_tidied (profile_id, guild_id, joined_at, at)
         SELECT profile_id, guild_id, joined_at, ?6 FROM guild_members WHERE ${guard}`,
      )
      .bind(...params),
    d1(db)
      .prepare(`DELETE FROM guild_members WHERE ${guard} AND ?6 IS NOT NULL RETURNING profile_id`)
      .bind(...params),
    recountStatement(db, input.guildId),
  ]);
  return ((del?.results ?? []) as { profile_id: string }[]).map((r) => r.profile_id);
}

/** 역할 바꾸기(부길드장 임명 · 해임). from 역할일 때만, 부길드장은 max명까지. 바뀌었으면 true. */
export async function setRole(
  db: Db,
  guildId: string,
  profileId: string,
  from: GuildRole,
  to: 'officer' | 'member',
  maxOfficers: number,
): Promise<boolean> {
  const res = await d1(db)
    .prepare(
      `UPDATE guild_members SET role = ?4 WHERE profile_id = ?1 AND guild_id = ?2 AND role = ?3
       AND (?4 != 'officer' OR (SELECT count(*) FROM guild_members WHERE guild_id = ?2 AND role = 'officer') < ?5)`,
    )
    .bind(profileId, guildId, from, to, maxOfficers)
    .run();
  return res.meta.changes === 1;
}

/** 길드장 넘기기 — from(지금 길드장)은 myRole이 되고 to가 길드장이 된다. 넘겼으면 true. */
export async function transferLeader(
  db: Db,
  guildId: string,
  from: string,
  to: string,
  myRole: 'officer' | 'member',
  /** 운영자 교체처럼 새 길드장이 한동안 오지 않았을 수 있으면 접속 시각을 지금으로(handoverIfIdle가 바로 되돌리지 않게). */
  seenAt?: string,
): Promise<boolean> {
  const [demote] = await d1(db).batch([
    d1(db)
      .prepare(
        `UPDATE guild_members SET role = ?3 WHERE profile_id = ?1 AND guild_id = ?2 AND role = 'leader'
         AND EXISTS (SELECT 1 FROM guild_members WHERE profile_id = ?4 AND guild_id = ?2)`,
      )
      .bind(from, guildId, myRole, to),
    d1(db)
      .prepare(
        `UPDATE guild_members SET role = 'leader', seen_at = coalesce(?3, seen_at) WHERE profile_id = ?1 AND guild_id = ?2
         AND NOT EXISTS (SELECT 1 FROM guild_members WHERE guild_id = ?2 AND role = 'leader')`,
      )
      .bind(to, guildId, seenAt ?? null),
  ]);
  return (demote?.meta.changes ?? 0) === 1;
}

/**
 * 길드장이 없거나(계정 삭제) GUILD_LEADER_IDLE_MS 넘게 길드 화면을 열지 않았으면 가장 오래된 부길드장 → 최근 접속 길드원에게
 * 넘긴다. 넘겼으면 새 길드장 프로필 id. 길드원 화면을 열 때(GET /v1/guilds/me) 부른다 — 조건이 맞을 때만 쓴다.
 */
export async function handoverIfIdle(
  db: Db,
  guildId: string,
  members: readonly MemberRow[],
  now: string,
): Promise<string | null> {
  const leader = members.find((m) => m.role === 'leader');
  const idleBefore = Date.parse(now) - GUILD_LEADER_IDLE_MS;
  if (leader && Date.parse(leader.seen_at) >= idleBefore) return null;
  const others = members.filter((m) => m.role !== 'leader');
  // 넘겨받을 사람도 최근에 온 사람 중에서: 가장 오래된 부길드장 → 가장 최근에 온 길드원.
  const active = others.filter((m) => Date.parse(m.seen_at) >= idleBefore);
  const officer = active
    .filter((m) => m.role === 'officer')
    .sort((a, b) => a.joined_at.localeCompare(b.joined_at))[0];
  const next = officer ?? [...active].sort((a, b) => b.seen_at.localeCompare(a.seen_at))[0];
  if (!next) return null;
  const officers = others.filter((m) => m.role === 'officer' && m !== next).length;
  await d1(db).batch([
    ...(leader
      ? [
          d1(db)
            .prepare(
              `UPDATE guild_members SET role = ? WHERE profile_id = ? AND guild_id = ? AND role = 'leader'`,
            )
            .bind(officers < GUILD_MAX_OFFICERS ? 'officer' : 'member', leader.profile_id, guildId),
        ]
      : []),
    d1(db)
      .prepare(
        `UPDATE guild_members SET role = 'leader' WHERE profile_id = ?1 AND guild_id = ?2
         AND NOT EXISTS (SELECT 1 FROM guild_members WHERE guild_id = ?2 AND role = 'leader')`,
      )
      .bind(next.profile_id, guildId),
  ]);
  return next.profile_id;
}

/** 길드원 접속 기록(하루 한 번만 쓴다). 썼으면 true. */
export async function touchSeen(db: Db, m: MemberRow, now: string): Promise<boolean> {
  const before = iso(Date.parse(now) - GUILD_SEEN_EVERY_MS);
  if (m.seen_at > before) return false;
  await d1(db).batch([
    d1(db)
      .prepare('UPDATE guild_members SET seen_at = ? WHERE profile_id = ?')
      .bind(now, m.profile_id),
    d1(db)
      .prepare('UPDATE guilds SET last_active_at = ? WHERE id = ? AND last_active_at < ?')
      .bind(now, m.guild_id, before),
  ]);
  return true;
}

/** 길드 정보 바꾸기(길드장). 이름을 바꾸면 가림이 풀린다. 이름이 겹치면 UNIQUE 오류. */
export async function patchGuild(
  db: Db,
  guildId: string,
  set: {
    /** unhide: 이름(비교 키)이 바뀌었다 — 가림을 풀고 열린 이름 신고를 닫는다. */
    name?: { name: string; nameKey: string; unhide: boolean };
    emblem?: GuildEmblem;
    intro?: string;
    lang?: GuildLang;
    joinMode?: GuildJoinMode;
    welcomeNew?: boolean;
  },
  now: string,
) {
  const cols: string[] = [];
  const vals: unknown[] = [];
  const put = (col: string, v: unknown) => {
    cols.push(`${col} = ?`);
    vals.push(v);
  };
  if (set.name) {
    put('name', set.name.name);
    put('name_key', set.name.nameKey);
    if (set.name.unhide) put('hidden', 0);
  }
  if (set.emblem) put('emblem_json', JSON.stringify(set.emblem));
  if (set.name || set.emblem) put('renamed_at', now);
  if (set.intro !== undefined) put('intro', set.intro);
  if (set.lang) put('lang', set.lang);
  if (set.joinMode) put('join_mode', set.joinMode);
  if (set.welcomeNew !== undefined) put('welcome_new', set.welcomeNew ? 1 : 0);
  if (cols.length === 0) return;
  const hold = iso(Date.parse(now) - GUILD_NAME_HOLD_MS);
  await d1(db).batch([
    ...(set.name
      ? [
          d1(db)
            .prepare(
              'DELETE FROM guilds WHERE name_key = ? AND disbanded_at IS NOT NULL AND disbanded_at < ?',
            )
            .bind(set.name.nameKey, hold),
        ]
      : []),
    d1(db)
      .prepare(`UPDATE guilds SET ${cols.join(', ')} WHERE id = ?`)
      .bind(...vals, guildId),
    ...(set.name?.unhide
      ? [
          d1(db)
            .prepare(
              `UPDATE name_reports SET resolved_at = ? WHERE kind = 'guild' AND target_id = ? AND resolved_at IS NULL`,
            )
            .bind(now, guildId),
        ]
      : []),
  ]);
}

// ── 가입 신청 ──

/** 내 살아 있는 신청(길드 이름 · 엠블럼 포함). */
export async function myApplications(db: Db, profileId: string, now: string) {
  const { results } = await d1(db)
    .prepare(
      `SELECT a.guild_id, a.created_at, g.name, g.hidden, g.emblem_json FROM guild_applications a
       JOIN guilds g ON g.id = a.guild_id
       WHERE a.profile_id = ? AND a.expires_at > ? AND g.disbanded_at IS NULL ORDER BY a.created_at`,
    )
    .bind(profileId, now)
    .all<{
      guild_id: string;
      created_at: string;
      name: string;
      hidden: number;
      emblem_json: string;
    }>();
  return results;
}

/** 신청자 전원의 공개 팀 정보만 한 번에 조회한다. owner_teams_profile_season_unique 사용. */
export async function applicantTeams(db: Db, ids: string[], season: number | null) {
  const result = new Map<
    string,
    {
      id: string;
      manager: string;
      latestName: string;
      current: { name: string; ovr: number; logoJson: string | null } | null;
    }
  >();
  if (!ids.length) return result;
  const rows = await db
    .select({
      profileId: ownerTeams.profileId,
      id: ownerTeams.id,
      season: ownerTeams.season,
      manager: ownerTeams.manager,
      name: ownerTeams.name,
      ovr: ownerTeams.ovr,
      logoJson: ownerTeams.logoJson,
    })
    .from(ownerTeams)
    .where(inArray(ownerTeams.profileId, ids))
    .orderBy(desc(ownerTeams.season));
  for (const row of rows) {
    const item = result.get(row.profileId) ?? {
      id: row.id,
      manager: '',
      latestName: row.name,
      current: null,
    };
    item.manager ||= row.manager.trim();
    if (row.season === season) item.current = row;
    result.set(row.profileId, item);
  }
  return result;
}

/** 길드에 온 살아 있는 신청(닉네임 포함, 오래된 순). */
export async function pendingOf(db: Db, guildId: string, now: string, limit: number) {
  const { results } = await d1(db)
    .prepare(
      `SELECT a.profile_id, a.created_at, p.nickname, p.last_seen_at FROM guild_applications a
       LEFT JOIN profiles p ON p.id = a.profile_id
       WHERE a.guild_id = ? AND a.expires_at > ? ORDER BY a.created_at LIMIT ?`,
    )
    .bind(guildId, now, limit)
    .all<{
      profile_id: string;
      created_at: string;
      nickname: string | null;
      last_seen_at: string | null;
    }>();
  return results;
}

export async function applyTo(db: Db, guildId: string, profileId: string, now: string) {
  await d1(db)
    .prepare(
      `INSERT INTO guild_applications (guild_id, profile_id, created_at, expires_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (guild_id, profile_id) DO UPDATE SET created_at = excluded.created_at, expires_at = excluded.expires_at`,
    )
    .bind(guildId, profileId, now, iso(Date.parse(now) + GUILD_APPLICATION_MS))
    .run();
}

/** 신청 지우기(거절 · 취소). 지웠으면 true. */
export async function dropApplication(db: Db, guildId: string, profileId: string) {
  const res = await d1(db)
    .prepare('DELETE FROM guild_applications WHERE guild_id = ? AND profile_id = ?')
    .bind(guildId, profileId)
    .run();
  return res.meta.changes === 1;
}

// ── 목록 ──

export type ListFilter = { lang?: GuildLang; q?: string; welcome?: boolean; page: number };

/**
 * 목록 · 검색 한 쪽(GUILD_PAGE + 1줄을 읽어 다음 쪽이 있는지 본다). 가려진 · 해산한 · 꽉 찬 길드는 뺀다. 이름 검색은
 * name_key 앞부분 범위(유니크 인덱스)로, 그 밖은 최근 활동 순(guilds_list_idx · guilds_active_idx).
 */
export async function listGuilds(db: Db, f: ListFilter): Promise<GuildRow[]> {
  const where = ['disbanded_at IS NULL', 'hidden = 0', `member_count < ${GUILD_MAX_MEMBERS}`];
  const vals: unknown[] = [];
  if (f.lang) {
    where.push('lang = ?');
    vals.push(f.lang);
  }
  if (f.welcome) where.push('welcome_new = 1');
  let order = 'last_active_at DESC';
  if (f.q) {
    where.push('name_key >= ? AND name_key < ?');
    vals.push(f.q, `${f.q}￿`);
    order = 'name_key';
  }
  const { results } = await d1(db)
    .prepare(`SELECT * FROM guilds WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .bind(...vals, GUILD_PAGE + 1, f.page * GUILD_PAGE)
    .all<GuildRow>();
  return results;
}

/** 길드마다 최근 7일 안에 길드 화면을 연 길드원 수. */
export async function activeCounts(
  db: Db,
  guildIds: readonly string[],
  now: string,
): Promise<Map<string, number>> {
  if (guildIds.length === 0) return new Map();
  const since = iso(Date.parse(now) - GUILD_ACTIVE_MS);
  const { results } = await d1(db)
    .prepare(
      `SELECT guild_id, count(*) AS n FROM guild_members
       WHERE guild_id IN (${guildIds.map(() => '?').join(', ')}) AND seen_at > ? GROUP BY guild_id`,
    )
    .bind(...guildIds, since)
    .all<{ guild_id: string; n: number }>();
  return new Map(results.map((r) => [r.guild_id, Number(r.n)]));
}

// ── 이름 신고 ──

/** 길드 이름 신고 뒤 열린 신고 수가 hideAt 이상이면 길드를 가린다. 가렸으면 true. */
export async function hideIfReported(db: Db, guildId: string, hideAt: number): Promise<boolean> {
  const res = await d1(db)
    .prepare(
      `UPDATE guilds SET hidden = 1 WHERE id = ?1 AND hidden = 0 AND (SELECT count(*) FROM name_reports
         WHERE kind = 'guild' AND target_id = ?1 AND resolved_at IS NULL) >= ?2`,
    )
    .bind(guildId, hideAt)
    .run();
  return res.meta.changes === 1;
}

/** 끝낸(은퇴한) 커리어가 n개 이상인가(careers_profile_status 인덱스로 n줄까지만 읽는다). */
export async function hasRetiredCareers(db: Db, profileId: string, n: number): Promise<boolean> {
  const row = await d1(db)
    .prepare(
      `SELECT count(*) AS n FROM (SELECT 1 FROM careers WHERE profile_id = ? AND status = 'retired' LIMIT ?)`,
    )
    .bind(profileId, n)
    .first<{ n: number }>();
  return Number(row?.n ?? 0) >= n;
}

export async function hasOwnerTeam(db: Db, profileId: string): Promise<boolean> {
  const row = await d1(db)
    .prepare('SELECT 1 AS x FROM owner_teams WHERE profile_id = ? LIMIT 1')
    .bind(profileId)
    .first();
  return !!row;
}

/**
 * 계정 삭제(T-11-860). 프로필은 소프트 삭제라 FK CASCADE가 돌지 않으니 길드 줄을 직접 지운다. 길드장이면 가장 오래된
 * 부길드장 → 가장 먼저 들어온 길드원에게 넘기고, 혼자였으면 해산한다(이름은 해산 규칙대로 묶인다).
 */
export function deleteGuildStatements(db: Db, profileId: string, now: string) {
  const myGuild = sql`(SELECT guild_id FROM guild_members WHERE profile_id = ${profileId})`;
  return [
    db
      .update(guildMembers)
      .set({ role: 'leader' })
      .where(
        sql`${guildMembers.profileId} = (
          SELECT o.profile_id FROM guild_members o
          WHERE o.guild_id = (SELECT guild_id FROM guild_members WHERE profile_id = ${profileId} AND role = 'leader')
            AND o.profile_id != ${profileId}
          ORDER BY o.role = 'officer' DESC, o.joined_at LIMIT 1)`,
      ),
    db
      .update(guilds)
      .set({ disbandedAt: now, memberCount: 0 })
      .where(
        sql`${guilds.id} = ${myGuild} AND ${guilds.disbandedAt} IS NULL
          AND (SELECT count(*) FROM guild_members WHERE guild_id = ${guilds.id}) = 1`,
      ),
    db
      .update(guilds)
      .set({ memberCount: sql`${guilds.memberCount} - 1` })
      .where(sql`${guilds.id} = ${myGuild} AND ${guilds.disbandedAt} IS NULL`),
    db.delete(guildMembers).where(eq(guildMembers.profileId, profileId)),
    db.delete(guildApplications).where(eq(guildApplications.profileId, profileId)),
    db.delete(guildBans).where(eq(guildBans.profileId, profileId)),
    // T-11-927 자리 정리로 남긴 가입일도.
    db.delete(guildTidied).where(eq(guildTidied.profileId, profileId)),
    // T-11-860e 받지 않은 주간 보상 기록도(프로필은 지우지 않고 표시만 하므로 cascade가 돌지 않는다).
    db.delete(guildWeekMembers).where(eq(guildWeekMembers.profileId, profileId)),
  ];
}

// ───────── T-11-860f 운영 도구 ─────────

/** 운영 목록 한 쪽(최근 활동 순, guilds_active_idx). q가 있으면 이름 앞부분(name_key 유일 인덱스)으로 찾고 이름 순이다. 해산한 길드도 보인다. */
export async function adminListGuilds(
  db: Db,
  f: { q?: string | undefined; page: number; size: number },
): Promise<GuildRow[]> {
  const q = f.q?.trim() ? guildNameKey(f.q) : null;
  const { results } = await d1(db)
    .prepare(
      q
        ? `SELECT * FROM guilds WHERE name_key >= ?1 AND name_key < ?2 ORDER BY name_key LIMIT ?3 OFFSET ?4`
        : 'SELECT * FROM guilds ORDER BY last_active_at DESC LIMIT ?3 OFFSET ?4',
    )
    .bind(q, q ? `${q}\uffff` : null, f.size + 1, f.page * f.size)
    .all<GuildRow>();
  return results;
}

/** 길드마다 열린 신고 수(채팅 줄 · 이름). 열린 신고만 보니 열린 신고 인덱스로 끝난다. */
export async function openReportCounts(
  db: Db,
  ids: string[],
): Promise<Map<string, { chat: number; name: number }>> {
  const out = new Map<string, { chat: number; name: number }>(
    ids.map((id) => [id, { chat: 0, name: 0 }]),
  );
  if (!ids.length) return out;
  const marks = ids.map(() => '?').join(',');
  const [chat, name] = await d1(db).batch([
    d1(db)
      .prepare(
        `SELECT room_ref AS id, count(DISTINCT message_id) AS n FROM chat_reports
         WHERE resolved_at IS NULL AND room = 'guild' AND room_ref IN (${marks}) GROUP BY room_ref`,
      )
      .bind(...ids),
    d1(db)
      .prepare(
        `SELECT target_id AS id, count(*) AS n FROM name_reports
         WHERE kind = 'guild' AND resolved_at IS NULL AND target_id IN (${marks}) GROUP BY target_id`,
      )
      .bind(...ids),
  ]);
  for (const r of (chat?.results ?? []) as { id: string; n: number }[]) out.get(r.id)!.chat = r.n;
  for (const r of (name?.results ?? []) as { id: string; n: number }[]) out.get(r.id)!.name = r.n;
  return out;
}

/**
 * 운영자 해산 — 인원과 상관없이. 길드원 · 신청을 지우고 이름은 GUILD_NAME_HOLD_MS 동안 묶인다(해산 길드와 같다).
 * 지운 길드원 id(소켓 닫기용, 같은 batch라 사이에 들어온 사람도 포함)를 돌려준다. 이미 해산했으면 null.
 */
export async function adminDisbandGuild(
  db: Db,
  guildId: string,
  now: string,
): Promise<string[] | null> {
  const [upd, del] = await d1(db).batch([
    d1(db)
      .prepare(
        'UPDATE guilds SET disbanded_at = ?2, member_count = 0 WHERE id = ?1 AND disbanded_at IS NULL',
      )
      .bind(guildId, now),
    d1(db)
      .prepare('DELETE FROM guild_members WHERE guild_id = ? RETURNING profile_id')
      .bind(guildId),
    d1(db).prepare('DELETE FROM guild_applications WHERE guild_id = ?').bind(guildId),
  ]);
  if ((upd?.meta.changes ?? 0) !== 1) return null;
  return ((del?.results ?? []) as { profile_id: string }[]).map((r) => r.profile_id);
}

// ───────── T-11-928 길드 레벨 · 주간 길드 순위 ─────────

/** 그 주 정산을 끝냈다는 app_meta 키(마감 cron이 쓴다, 순위 API가 최근 정산 주를 고를 때 읽는다). */
export const guildRankKey = (week: string) => `guild-week-rank:${week}`;

/** 주어진 주(최근 것부터) 가운데 정산을 끝낸 가장 최근 주(없으면 null). app_meta 기본 키 IN 한 번. */
export async function settledRankWeek(db: Db, weeks: readonly string[]): Promise<string | null> {
  if (weeks.length === 0) return null;
  const { results } = await d1(db)
    .prepare(`SELECT key FROM app_meta WHERE key IN (${weeks.map(() => '?').join(', ')})`)
    .bind(...weeks.map(guildRankKey))
    .all<{ key: string }>();
  const has = new Set(results.map((r) => r.key));
  return weeks.find((w) => has.has(guildRankKey(w))) ?? null;
}

export type RankingRow = GuildRow & {
  w_rank: number;
  w_score: number;
  w_stage: number;
  w_active: number;
};

/** 그 주 순위가 있는(rank > 0) 살아 있고 숨기지 않은 길드, 순위 · id 순(guild_weeks 기본 키 + guilds 기본 키). */
export async function rankingOf(db: Db, week: string, limit: number): Promise<RankingRow[]> {
  const { results } = await d1(db)
    .prepare(
      `SELECT g.*, w.rank AS w_rank, w.score AS w_score, w.stage AS w_stage, w.active AS w_active
       FROM guild_weeks w JOIN guilds g ON g.id = w.guild_id
       WHERE w.week = ? AND w.rank > 0 AND g.disbanded_at IS NULL AND g.hidden = 0
       ORDER BY w.rank, w.guild_id LIMIT ?`,
    )
    .bind(week, limit)
    .all<RankingRow>();
  return results;
}

/**
 * 그 길드의 그 주 순위. 기본 키 한 줄. 줄이 없거나 아직 정산 전(rank NULL)이면 undefined(응답에 싣지 않는다 — 화면이
 * '순위에 들지 않았어요'로 잘못 그리지 않게), 정산했는데 순위가 없으면(0) null.
 */
export async function weekRankOf(
  db: Db,
  guildId: string,
  week: string,
): Promise<{ week: string; rank: number; score: number } | null | undefined> {
  const row = await d1(db)
    .prepare('SELECT rank, score FROM guild_weeks WHERE guild_id = ? AND week = ?')
    .bind(guildId, week)
    .first<{ rank: number | null; score: number | null }>();
  if (!row || row.rank === null || row.rank === undefined) return undefined;
  if (row.rank < 1) return null;
  return { week, rank: Number(row.rank), score: Number(row.score ?? 0) };
}
