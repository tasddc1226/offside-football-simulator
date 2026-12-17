// T-11-961 감독 커리어 시즌 기록(감독 카드에서 다시 보는 값, contracts ManagerSeasonLogSchema). 커리어 2(MgrSeason)와
// 3(M3SeasonRecord)의 기기 기록을 같은 모양으로 줄인다. 끝내면 기기 상태가 지워지므로 결과에 실어 서버에 남긴다.

export interface ManagerSeasonLogRow {
  n: number;
  club: string | null;
  league: string | null;
  rank: number;
  teams: number;
  w: number;
  d: number;
  l: number;
  title: boolean;
  cup: boolean;
  promoted: boolean;
  relegated: boolean;
  sacked: boolean;
}

interface SeasonLike {
  n: number;
  clubId: string | null;
  club: string | null;
  leagueId: string | null;
  rank: number;
  teams: number;
  w: number;
  d: number;
  l: number;
  title: boolean;
  cup: boolean;
  promoted: boolean;
  relegated: boolean;
  outcome: string;
}

const cap = (x: number, hi: number) => Math.max(0, Math.min(hi, Math.round(x)));

/** 기기 시즌 기록 → 서버에 남길 시즌 기록(최대 max시즌, 앞에서부터). 쉰 시즌은 club · league가 null. */
export function managerSeasonLog(
  history: readonly SeasonLike[],
  max: number,
): ManagerSeasonLogRow[] {
  return history.slice(0, max).map((h) => {
    const coached = !!(h.clubId && h.club);
    return {
      n: cap(h.n, max),
      club: coached ? h.club!.slice(0, 40) : null,
      league: coached && h.leagueId ? h.leagueId.slice(0, 8) : null,
      rank: coached ? cap(h.rank, 40) : 0,
      teams: coached ? cap(h.teams, 40) : 0,
      w: cap(h.w, 100),
      d: cap(h.d, 100),
      l: cap(h.l, 100),
      title: coached && h.title,
      cup: coached && h.cup,
      promoted: coached && h.promoted,
      relegated: coached && h.relegated,
      sacked: h.outcome === 'sacked',
    };
  });
}

/** 최고 시즌: 우승이 먼저, 그다음 순위 비율(같으면 먼저 치른 시즌). 쉰 시즌은 뺀다. 맡은 시즌이 없으면 null. */
export function bestSeasonOf<
  T extends { club: string | null; title: boolean; rank: number; teams: number },
>(history: readonly T[]): T | null {
  return (
    history
      .filter((h) => h.club)
      .sort(
        (a, b) => Number(b.title) - Number(a.title) || a.rank / a.teams - b.rank / b.teams,
      )[0] ?? null
  );
}
