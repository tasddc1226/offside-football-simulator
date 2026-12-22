import type { RnBook, RnBoard } from '@offside/contracts';
import type { Db } from '../client.js';

type Entry = RnBook['items'][number] & { profileId: string; nickname: string | null };
type Group = {
  profileId: string;
  nickname: string | null;
  anchor: string | null;
  items: RnBook['items'];
  counts: Record<number, number>;
};

// One edge snapshot for all pages, seasons and personal lookups. Only the internal
// grouping knows profile ids. Never copy a custom club name or a private player's id.
// Start with the small retired-number table. A freely reordered join scanned every
// visible career on cold caches, blocking other D1 requests for seconds.
export const RN_OWNERS_SQL = `SELECT c.profile_id profileId,p.nickname,
 r.season,r.club_id clubId,r.number,r.granted_at grantedAt,c.public_name name,
 CASE WHEN c.public_name IS NOT NULL THEN r.career_id END careerId
 FROM retired_numbers r CROSS JOIN careers c ON c.id=r.career_id
 CROSS JOIN profiles p ON p.id=c.profile_id WHERE c.hidden=0 AND p.deleted_at IS NULL`;
export async function readOwners(db: Db) {
  const { results } = await db.$client.prepare(RN_OWNERS_SQL).all<Entry>();
  return groupOwners(results);
}
export function groupOwners(entries: Entry[]) {
  const byOwner = new Map<string, Group>();
  for (const { profileId, nickname, ...item } of entries) {
    let group = byOwner.get(profileId);
    if (!group) {
      group = { profileId, nickname, anchor: null, items: [], counts: {} };
      byOwner.set(profileId, group);
    }
    group.items.push(item);
    group.counts[item.season] = (group.counts[item.season] ?? 0) + 1;
  }
  for (const group of byOwner.values()) {
    group.items.sort(
      (a, b) =>
        b.grantedAt.localeCompare(a.grantedAt) ||
        a.clubId.localeCompare(b.clubId) ||
        a.number - b.number,
    );
    group.anchor = group.items.findLast((i) => i.careerId)?.careerId ?? null;
  }
  return [...byOwner.values()];
}
function ranked(groups: Group[], season?: number) {
  const count = (g: Group) => (season === undefined ? g.items.length : (g.counts[season] ?? 0));
  let rank = 0,
    previous = 0;
  return groups
    .filter((g) => count(g) > 0)
    .sort((a, b) => count(b) - count(a) || a.profileId.localeCompare(b.profileId))
    .map((g, i) => {
      const n = count(g);
      if (previous !== n) {
        rank = i + 1;
        previous = n;
      }
      return {
        group: g,
        owner: { anchor: g.anchor, nickname: g.nickname, rank, count: n, lifetime: g.items.length },
      };
    });
}
export function ownerBoard(groups: Group[], page: number, season?: number): RnBoard {
  const rows = ranked(groups, season);
  return {
    rows: rows.slice((page - 1) * 20, page * 20).map((r) => r.owner),
    pages: Math.ceil(rows.length / 20),
  };
}
export function ownerBook(
  groups: Group[],
  key: { profileId: string } | { anchor: string },
): RnBook | null {
  const hit = ranked(groups).find(({ group }) =>
    'profileId' in key ? group.profileId === key.profileId : group.anchor === key.anchor,
  );
  return hit ? { owner: hit.owner, items: hit.group.items } : null;
}
