// ───────── 기록실 '영구결번' 벽 표시 로직 (웹·앱 공용, T-10-076 · 공용 T-11-044) ─────────
import type { RetiredNumbersResponse, RetiredNumbersSummary } from '@offside/contracts';
import { defaultClubName, leagueOfClub } from '@offside/contracts/club-names';
import { tn } from '@offside/game/i18n/names';
import { hofRnText as L } from './i18n/ko/hofRn.js';

type Item = RetiredNumbersResponse['items'][number];

/** 리그 이름(화면용 — 지금 언어로). 모르는 구단이면 ''. */
export const rnLeagueName = (clubId: string) => tn(leagueOfClub(clubId)?.name ?? '');
/** 결번 당시 기록된 이름은 유저가 바꿔 부른 이름일 수 있다 — 모두가 보는 벽에는 게임 기본 이름을 건다. */
export const rnClubName = (it: Pick<Item, 'clubId' | 'club'>) =>
  tn(defaultClubName(it.clubId) ?? it.club);
/** 결번 날짜(기기 시간대 기준 "2026.10.2"). */
export const rnDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
};

type ClubSum = RetiredNumbersSummary['clubs'][number];

/** 리그별 — 결번이 많은 리그 먼저, 리그 안에서는 서버 순서(결번 많은 구단 먼저). 리그를 모르는 구단은 '기타'. */
export function rnByLeague<T extends Pick<ClubSum, 'clubId' | 'count'>>(
  clubs: readonly T[],
): { league: string; count: number; clubs: T[] }[] {
  const by = new Map<string, { league: string; count: number; clubs: T[] }>();
  for (const c of clubs) {
    const league = rnLeagueName(c.clubId) || L.otherLeague;
    const g = by.get(league) ?? { league, count: 0, clubs: [] };
    g.count += c.count;
    g.clubs.push(c);
    by.set(league, g);
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

/** 고를 수 있는 등번호 범위(선수 만들기와 같다). */
export const RN_NUMBERS = { min: 1, max: 99 } as const;

/**
 * T-11-356 한 구단에서 아직 결번이 아닌 등번호(작은 번호 먼저). 결번은 구단·시즌마다 따로라 구단 화면이 이미 받은
 * 그 구단 결번 목록만으로 센다 — 따로 묻지 않는다.
 */
export function rnFreeNumbers(items: readonly Pick<Item, 'number'>[]): number[] {
  const taken = new Set(items.map((it) => it.number));
  const free: number[] = [];
  for (let n = RN_NUMBERS.min; n <= RN_NUMBERS.max; n++) if (!taken.has(n)) free.push(n);
  return free;
}

import type { RnBook } from '@offside/contracts';
import { CLUB_NAMES, clubIdOf, isAmateurClubId } from '@offside/contracts/club-names';
import { PRESEASON, SERVICE_SEASONS } from '@offside/contracts/service-seasons';
import { teamSeasonLabel } from './seasonName.js';
export const rnSections = () => [
  { key: 'clubs', label: L.clubsTitle },
  { key: 'board', label: L.board },
  { key: 'mine', label: L.myBook },
];
export const rnSeasons = (now: string) => [
  { value: -1, label: L.lifetime },
  ...[PRESEASON, ...SERVICE_SEASONS]
    .filter((s) => s.startsAt <= now)
    .reverse()
    .map((s) => ({ value: s.id, label: teamSeasonLabel(s.id) })),
];
export const rnAwards = () =>
  [1, 5, 10, 20, 30, 50, 100].map((n, i) => ({
    n,
    title: [L.t1, L.t5, L.t10, L.t20, L.t30, L.t50, L.t100][i]!,
  }));
export const rnBadge = (n: number) =>
  rnAwards()
    .filter((a) => a.n <= n)
    .at(-1)?.title;
export function rnCollection(book: RnBook) {
  const clubs = new Map<string, number>(),
    seasons = new Map<number, number>();
  for (const i of book.items) {
    clubs.set(i.clubId, (clubs.get(i.clubId) ?? 0) + 1);
    seasons.set(i.season, (seasons.get(i.season) ?? 0) + 1);
  }
  const all = Object.entries(CLUB_NAMES)
    .flatMap(([lg, names]) =>
      names.map((club, i) => {
        const clubId = clubIdOf(lg, i);
        return { clubId, club, count: clubs.get(clubId) ?? 0 };
      }),
    )
    .filter((c) => !isAmateurClubId(c.clubId));
  const next = rnAwards().find((a) => a.n > book.owner.lifetime);
  return {
    first: rnDay(book.items[book.items.length - 1]!.grantedAt),
    next,
    leagues: rnByLeague(all),
    progress: all.filter((c) => c.count).length + ' / ' + all.length,
    seasons: [...seasons].sort(([a], [b]) => b - a),
  };
}
export const rnItemClub = (clubId: string) => rnClubName({ clubId, club: clubId });

// 40 × 40 pixel trophy, shared by web, native and the exported card.
export const rnTrophy = [
  ['#08251f', 'M9 7h22v3h5v9h-2v3h-5v2h-3v2h-3v3h4v2h2v6H11v-6h2v-2h4v-3h-3v-2h-3v-2H6v-3H4v-9h5z'],
  [
    '#d58529',
    'M10 10H5v8h2v3h6v-3H9v-2H8v-3h3z M30 10h5v8h-2v3h-6v-3h4v-2h1v-3h-3z M10 8h20v4h-1v8h-2v3h-3v2h-2v4h4v2H14v-2h4v-4h-2v-2h-3v-3h-2v-8h-1z',
  ],
  [
    '#ffca44',
    'M10 8h20v3H10z M11 12h16v7h-2v3h-3v2h-5v-2h-3v-3h-2v-4h-1z M18 25h2v5h-2z M14 29h11v1H14z M5 10h5v2H7v5H5z M30 10h5v2h-5z',
  ],
  ['#fff6b3', 'M11 8h16v1H11z M13 12h2v6h-2z M15 18h2v2h-2z M17 29h3v1h-3z M5 11h2v3H5z'],
  ['#ad5720', 'M19 13h2v2h3v2h-2v3l-2-1-2 1v-3h-2v-2h3z'],
  ['#774124', 'M12 32h16v4H12z'],
  [
    '#ffdf81',
    'M15 33h10v2H15z M5 3h1v2h2v1H6v2H5V6H3V5h2z M33 3h1v1h1v1h-1v1h-1V5h-1V4h1z M34 25h1v2h2v1h-2v2h-1v-2h-2v-1h2z M6 26h2v2H6z M19 1h2v4h-2z M13 3h2v2h-2z M25 3h2v2h-2z',
  ],
] as const;
export const rnMedal = (rank: number) => ['#ffcf66', '#cbdce7', '#efad80'][rank - 1];
