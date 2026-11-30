import type { AdminNameReport } from '@offside/contracts';
import {
  HIDDEN_MANAGER_NAME,
  HIDDEN_TEAM_NAME,
  type NameReportKind,
} from '@offside/contracts/board-limits';
import { and, count, desc, eq, inArray, isNotNull, isNull, max, or } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { Db } from '../client.js';
import { readInChunks } from '../chunk.js';
import { auditLogStatement } from './auditLog.js';
import { runBatch } from './batch.js';
import {
  cards,
  careers,
  guildMembers,
  guilds,
  nameReports,
  ownerTeams,
  profiles,
} from '../schema.js';

// 공개 이름 신고(앱스토어 UGC 정책). 명예의 전당 선수 이름과 구단 이름·감독 이름을 신고받아 운영자가 가리거나
// 기각한다. 선수 이름은 careers.name_hidden_at을 남겨 시즌·은퇴 업로드가 다시 채우지 않게 하고, 구단은 이름을
// 바꿔 둔다(구단주가 다시 고칠 수 있다).

export type NameTarget = { ownerId: string; name: string };

/** 신고할 수 있는 대상과 지금 보이는 이름. 없거나 이름이 공개되지 않았으면 null. */
export async function getNameTarget(
  db: Db,
  kind: NameReportKind,
  id: string,
): Promise<NameTarget | null> {
  if (kind === 'career') {
    const [row] = await db
      .select({ ownerId: careers.profileId, name: careers.publicName })
      .from(careers)
      .where(eq(careers.id, id))
      .limit(1);
    if (row) return row.name ? { ownerId: row.ownerId, name: row.name } : null;
    // T-11-548 키운 사람이 계정을 지운 카드는 지금 주인이 붙인 카드 이름을 신고한다.
    const [card] = await db
      .select({ ownerId: cards.ownerId, name: cards.publicName })
      .from(cards)
      .where(eq(cards.careerId, id))
      .limit(1);
    return card?.name && card.ownerId ? { ownerId: card.ownerId, name: card.name } : null;
  }
  if (kind === 'guild') {
    // T-11-860 길드 이름 · 소개. 신고는 길드 라우트(POST /v1/guilds/:id/report)가 받고, 대상 주인은 길드장이다.
    const [row] = await db
      .select({ ownerId: guildMembers.profileId, name: guilds.name, intro: guilds.intro })
      .from(guilds)
      .leftJoin(
        guildMembers,
        and(eq(guildMembers.guildId, guilds.id), eq(guildMembers.role, 'leader')),
      )
      .where(eq(guilds.id, id))
      .limit(1);
    return row ? { ownerId: row.ownerId ?? '', name: guildLabel(row.name, row.intro) } : null;
  }
  if (kind === 'owner') {
    const [row] = await db
      .select({ ownerId: ownerTeams.profileId, name: profiles.nickname })
      .from(ownerTeams)
      .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
      .where(eq(ownerTeams.id, id))
      .limit(1);
    return row?.name ? { ownerId: row.ownerId, name: row.name } : null;
  }
  const [row] = await db
    .select({
      ownerId: ownerTeams.profileId,
      name: ownerTeams.name,
      manager: ownerTeams.manager,
    })
    .from(ownerTeams)
    .where(eq(ownerTeams.id, id))
    .limit(1);
  return row ? { ownerId: row.ownerId, name: teamLabel(row.name, row.manager) } : null;
}

const teamLabel = (name: string, manager: string) => (manager ? `${name} · ${manager}` : name);
const guildLabel = (name: string, intro: string) => (intro ? `${name} · ${intro}` : name);

/** 한 사람이 대상 하나에 한 줄. 처리된 신고를 다시 하면 다시 열린다. */
export async function reportName(
  db: Db,
  input: { kind: NameReportKind; targetId: string; profileId: string; name: string },
  now: string,
): Promise<void> {
  await db
    .insert(nameReports)
    .values({ ...input, createdAt: now })
    .onConflictDoUpdate({
      target: [nameReports.kind, nameReports.targetId, nameReports.profileId],
      set: { name: input.name, createdAt: now, resolvedAt: null },
    });
}

const OPEN_LIMIT = 100;

/** 처리를 기다리는 신고 — 대상마다 한 줄, 최근 신고 순. */
export async function listOpenNameReports(db: Db): Promise<AdminNameReport[]> {
  const lastAt = max(nameReports.createdAt);
  const rows = await db
    .select({
      kind: nameReports.kind,
      targetId: nameReports.targetId,
      reports: count(),
      lastReportedAt: lastAt,
    })
    .from(nameReports)
    .where(isNull(nameReports.resolvedAt))
    .groupBy(nameReports.kind, nameReports.targetId)
    .orderBy(desc(lastAt))
    .limit(OPEN_LIMIT);
  const ids = (kind: NameReportKind) => rows.filter((r) => r.kind === kind).map((r) => r.targetId);
  const careerIds = ids('career');
  const teamIds = ids('team');
  const ownerIds = ids('owner');
  const guildIds = ids('guild');
  const [careerNames, teamNames, ownerNames, guildNames] = await Promise.all([
    // T-11-555 신고가 100건까지라 커리어 · 카드를 한 문장에 묶으면 변수 100개를 넘는다 — 나눠 읽고, careers 행이 있으면 그 이름이 우선이다.
    Promise.all([
      readInChunks(careerIds, (chunk) =>
        db
          .select({ id: cards.careerId, name: cards.publicName })
          .from(cards)
          .where(and(inArray(cards.careerId, chunk), isNotNull(cards.publicName))),
      ),
      readInChunks(careerIds, (chunk) =>
        db
          .select({ id: careers.id, name: careers.publicName })
          .from(careers)
          .where(inArray(careers.id, chunk)),
      ),
    ]).then(([cardNames, careerRows]) => [...cardNames, ...careerRows]),
    teamIds.length
      ? db
          .select({ id: ownerTeams.id, name: ownerTeams.name, manager: ownerTeams.manager })
          .from(ownerTeams)
          .where(inArray(ownerTeams.id, teamIds))
      : [],
    ownerIds.length
      ? db
          .select({ id: ownerTeams.id, name: profiles.nickname })
          .from(ownerTeams)
          .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
          .where(inArray(ownerTeams.id, ownerIds))
      : [],
    guildIds.length
      ? db
          .select({ id: guilds.id, name: guilds.name, intro: guilds.intro })
          .from(guilds)
          .where(inArray(guilds.id, guildIds))
      : [],
  ]);
  const names = new Map<string, string | null>([
    ...careerNames.map((r) => [`career:${r.id}`, r.name] as const),
    ...teamNames.map((r) => [`team:${r.id}`, teamLabel(r.name, r.manager)] as const),
    ...ownerNames.map((r) => [`owner:${r.id}`, r.name] as const),
    ...guildNames.map((r) => [`guild:${r.id}`, guildLabel(r.name, r.intro)] as const),
  ]);
  return rows.map((r) => ({
    ...r,
    name: names.get(`${r.kind}:${r.targetId}`) ?? null,
    lastReportedAt: r.lastReportedAt ?? '',
  }));
}

/** 대상 id가 구단(owner_teams.id)인 종류 — 구단명과 그 구단주의 닉네임. */
const TEAM_ID_KINDS = ['team', 'owner'] satisfies NameReportKind[];

/** 가리기 — 선수는 공개 이름(T-11-548 careers 행이 없는 카드는 카드 이름), 구단은 구단명·감독명, 구단주는 닉네임을 비운다. */
function hideStatements(
  db: Db,
  kind: NameReportKind,
  id: string,
  ownerId: string | null,
  now: string,
) {
  if (kind === 'career')
    return [
      db.update(careers).set({ publicName: null, nameHiddenAt: now }).where(eq(careers.id, id)),
      db.update(cards).set({ publicName: null }).where(eq(cards.careerId, id)),
    ];
  // 닉네임을 비운다. 다시 정하기 전까지 랭킹엔 익명 구단주로, 댓글·채팅은 닉네임을 정해야 쓸 수 있다.
  // T-11-860 길드는 가려 둔 채로 둔다(이미 3명 신고로 가려졌으면 그대로) — 길드장이 이름을 바꾸면 풀린다.
  if (kind === 'guild') return [db.update(guilds).set({ hidden: true }).where(eq(guilds.id, id))];
  if (kind === 'owner')
    return ownerId
      ? [db.update(profiles).set({ nickname: null }).where(eq(profiles.id, ownerId))]
      : [];
  return [
    db
      .update(ownerTeams)
      .set({ name: HIDDEN_TEAM_NAME, manager: HIDDEN_MANAGER_NAME, updatedAt: now })
      .where(eq(ownerTeams.id, id)),
  ];
}

/** 신고를 닫는다. hide면 이름을 가린다. 열린 신고가 없으면 null, 있으면 대상 구단의 시즌(엣지 캐시 퍼지용 —
 *  선수이거나 구단이 지워졌으면 null). */
export async function resolveNameReports(
  db: Db,
  input: { kind: NameReportKind; id: string; action: 'hide' | 'dismiss' },
  adminProfileId: string,
  now: string,
): Promise<{ season: number | null } | null> {
  const { kind, id, action } = input;
  const open = and(
    eq(nameReports.kind, kind),
    eq(nameReports.targetId, id),
    isNull(nameReports.resolvedAt),
  );
  const [first] = await db
    .select({ name: nameReports.name, season: ownerTeams.season, ownerId: ownerTeams.profileId })
    .from(nameReports)
    .leftJoin(
      ownerTeams,
      and(inArray(nameReports.kind, TEAM_ID_KINDS), eq(ownerTeams.id, nameReports.targetId)),
    )
    .where(open)
    .limit(1);
  if (!first) return null;
  const statements: BatchItem<'sqlite'>[] = [];
  if (action === 'hide') statements.push(...hideStatements(db, kind, id, first.ownerId, now));
  // T-11-860 신고 3건으로 저절로 가린 길드는 기각하면 다시 보인다.
  if (action === 'dismiss' && kind === 'guild')
    statements.push(db.update(guilds).set({ hidden: false }).where(eq(guilds.id, id)));
  statements.push(
    db.update(nameReports).set({ resolvedAt: now }).where(open),
    auditLogStatement(db, {
      kind: 'NAME_REPORT_RESOLVED',
      profileId: adminProfileId,
      payload: { kind, id, action, name: first.name },
      createdAt: now,
    }),
  );
  await runBatch(db, statements);
  return { season: first.season };
}

/** 프로필 삭제 batch용 — 그 사람이 한 신고와 그 사람의 선수·구단이 받은 신고를 지운다. 커리어·팀을 지우는
 *  문장보다 먼저 넣는다(대상 id를 그 테이블에서 찾는다). */
export const deleteNameReportsStatement = (db: Db, profileId: string) =>
  db
    .delete(nameReports)
    .where(
      or(
        eq(nameReports.profileId, profileId),
        and(
          eq(nameReports.kind, 'career'),
          inArray(
            nameReports.targetId,
            db.select({ id: careers.id }).from(careers).where(eq(careers.profileId, profileId)),
          ),
        ),
        and(
          inArray(nameReports.kind, TEAM_ID_KINDS),
          inArray(
            nameReports.targetId,
            db
              .select({ id: ownerTeams.id })
              .from(ownerTeams)
              .where(eq(ownerTeams.profileId, profileId)),
          ),
        ),
      ),
    );
