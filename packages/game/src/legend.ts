// ───────── 레전드 점수 · 은퇴 스냅샷 (T-11-126) ─────────
// 첫 화면(app-core legend·career)이 쓰는 순수 계산만 둔다. season.ts에 두면 홈이 시즌 엔진을 끌어온다.
import type { LegendSnapshot } from '@offside/contracts';
import { legendTermsOfRecord } from '@offside/contracts/hof-rules';
import type { AuctionGrade, AuctionKind, GameState, LegendSource } from './types.js';

/** 30인 후보 기록과 구분한 실제 발롱도르 수상 횟수. */
export const ballonWinsOf = (s: Pick<LegendSource, 'awards'>): number =>
  s.awards.filter((x) => x.t === '발롱도르').length; // i18n-ignore 저장값

/** 레전드 점수의 각 항. 합을 반올림한 값이 legendScore()다. */
export const legendTermsOf = (s: LegendSource): ReturnType<typeof legendTermsOfRecord> =>
  legendTermsOfRecord(s);
/** 레전드 점수 항의 합(반올림 전). */
export const legendRawScore = (s: LegendSource): number =>
  Object.values(legendTermsOf(s)).reduce((sum, v) => sum + v, 0);
export function legendScore(s: LegendSource): number {
  return Math.round(legendRawScore(s));
}

/** T-10-005. 은퇴 상세를 다시 그리는 데 필요한 필드만 복사한다(서버 계약 LegendSnapshotSchema와 같은
 * 모양 — strictObject라 CareerRecord의 부가 필드(comps·lgApps 등)는 빼고 옮긴다). 선수 이름은 넣지 않는다.
 * miles: 은퇴(season.ts retire)는 서버 상한에 맞춘 이정표(goal-lines fitMiles)를 넘긴다. 첫 화면이 이 파일을 쓰므로 여기서
 * 부르지 않는다 — 여기서 바로 뜨는 곳은 세리머니가 나오기 전에 은퇴한 옛 세이브뿐이라 상한에 닿지 않는다(app-core career.ts). */
export function legendSnapshot(s: GameState, miles = s.miles ?? []): LegendSnapshot {
  return {
    number: s.number,
    pos: s.pos,
    ...(s.dpos && { dpos: s.dpos }),
    age: s.age,
    peak: s.peak,
    lastClub: s.club.name,
    lastClubId: s.club.id,
    career: s.career.map((r) => ({
      year: r.year,
      age: r.age,
      club: r.club,
      ...(r.clubId ? { clubId: r.clubId } : {}),
      league: r.league,
      apps: r.apps,
      goals: r.goals,
      assists: r.assists,
      cs: r.cs || 0,
      rating: r.rating,
      rank: r.rank,
      ovr: r.ovr,
      honors: r.honors,
      ...(r.mil ? { mil: true } : {}),
      ...(r.ch?.length ? { ch: r.ch } : {}),
    })),
    trophies: s.trophies.map(({ year, t, club, clubId }) => ({
      year,
      t,
      club,
      ...(clubId ? { clubId } : {}),
    })),
    awards: s.awards.map(({ year, t }) => ({ year, t })),
    ballon: (s.ballon || []).map(({ year, rank }) => ({ year, rank })),
    nat: { caps: s.nat.caps, goals: s.nat.goals, assists: s.nat.assists },
    storyLog: (s.storyLog || []).map(({ year, key, name, ending }) => ({
      year,
      key,
      name,
      ending,
    })),
    miles: miles.map(({ year, t }) => ({ year, t })),
    titles: (s.titles || []).map(({ id, year }) => ({ id, year })),
    ...(s.style ? { style: { ...s.style } } : {}),
    ...(s.legacy ? { legacy: { ...s.legacy } } : {}),
    ...(s.auction?.items.length ? { items: auctionShowcase(s.auction.items) } : {}),
  };
}

/** T-11-735 명예의 전당에 남길 대표 소장품 3개 — 등급이 높은 순, 같으면 먼저 얻은 순. auction.ts를 끌어오지 않으려고 여기 둔다. */
export function auctionShowcase(
  items: readonly { k: AuctionKind; g: AuctionGrade }[],
): { k: AuctionKind; g: AuctionGrade }[] {
  return items
    .map((x, i) => ({ x, i }))
    .sort((a, b) => b.x.g - a.x.g || a.i - b.i)
    .slice(0, 3)
    .map(({ x }) => ({ k: x.k, g: x.g }));
}
