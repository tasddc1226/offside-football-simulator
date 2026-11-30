// ───────── 오늘의 커리어 화면 모델 (웹 · 앱 공용, T-11-865b) ─────────
// 소개 · 결과 화면이 같은 문구 · 숫자를 그리도록 여기서 만든다(홈 칸 · 게임 띠는 엔진 없는 dailyClock). 그날의 선수는 엔진(daily-player)이 시드에서
// 만드는 것을 그대로 보여 준다(서버는 선수를 내려 주지 않는다).
import type {
  DailyBoardResponse,
  DailyChallenge,
  DailyMeResponse,
  DailySummary,
} from '@offside/contracts';
import { DEFAULT_NATION } from '@offside/contracts/nations';
import type { BalanceOverrides } from '@offside/contracts/balance';
import { dailyPlayerOf } from '@offside/game/daily-player';
import { ATTR_KEYS, attrLabels, posLabel, TRAITS, typeName } from '@offside/game/data';
import { gradeOf } from '@offside/game/stats';
import { dailyChallengeText as L } from './i18n/ko/dailyChallenge.js';
import { nationName } from './market.js';

export { dailyBand, dailyDateLabel, dailyLeftText } from './dailyClock.js';

export interface DailyPlayerView {
  pos: string;
  type: string | null;
  trait: string | null;
  nation: string;
  /** 스카우트 평가 등급(첫 평가 전 오차를 둔 범위, 예: B~A). */
  pot: string;
  attrs: { key: string; label: string; value: number }[];
}

/** 그날의 선수 요약(홈 칸 · 소개 화면). */
export function dailyPlayerView(c: DailyChallenge): DailyPlayerView {
  const p = dailyPlayerOf(c.day, c.seed, c.bal.values as BalanceOverrides);
  const lo = gradeOf((p.pot?.scouted ?? 0) - 4),
    hi = gradeOf((p.pot?.scouted ?? 0) + 4);
  const labels = attrLabels(p.pos);
  return {
    pos: posLabel({ pos: p.pos, dpos: p.dpos }),
    type: typeName(p.pos, p.type),
    trait: TRAITS.find((t) => t.id === p.trait)?.name ?? null,
    nation: nationName(p.nation ?? DEFAULT_NATION),
    pot: L.pot({ grade: lo === hi ? lo : `${lo}~${hi}` }),
    attrs: ATTR_KEYS.map((k) => ({ key: k, label: labels[k], value: p.attrs?.[k] ?? 0 })),
  };
}

export interface DailyResultView {
  score: string;
  rank: string | null;
  rankNote: string | null;
  /** 확정된 1~3위 표식(예: 오늘의 1위). */
  mark: string | null;
  /** 연속 참여(확정된 날 기준). 없으면 null. */
  streak: string | null;
  stats: { label: string; value: string }[];
}

const num = (n: number) => n.toLocaleString();

/** 결과 화면. me는 결과를 올린 뒤 서버가 돌려준 값(아직 없으면 null). */
export function dailyResultView(
  r: { score: number; summary: DailySummary },
  me: DailyMeResponse | null,
): DailyResultView {
  const s = r.summary;
  return {
    score: num(r.score),
    ...dailyMeView(me),
    stats: [
      { label: L.retireAge, value: L.age({ n: s.retireAge }) },
      { label: L.seasons, value: num(s.seasons) },
      { label: L.peak, value: num(s.peak) },
      { label: L.apps, value: num(s.apps) },
      { label: L.goals, value: num(s.goals) },
      { label: L.assists, value: num(s.assists) },
      { label: L.trophies, value: num(s.trophies) },
    ],
  };
}

/** 서버 결과(me)에서 순위 · 표식 · 연속 참여 문구. 그날 확정이 끝났으면(final) 최종 순위로 적는다. */
export function dailyMeView(
  me: DailyMeResponse | null,
): Pick<DailyResultView, 'rank' | 'rankNote' | 'mark' | 'streak'> {
  if (!me) return { rank: null, rankNote: null, mark: null, streak: null };
  // 이 기기에 굳혀 둔 옛 결과(final · streak 칸 전)도 그린다.
  const old: Partial<DailyMeResponse> = me;
  const final = old.final ?? (me.status === 'verified' || me.status === 'unverifiable');
  const streak = old.streak ?? { current: 0, best: 0 };
  const p = me.rank != null ? { rank: num(me.rank), total: num(me.ranked) } : null;
  return {
    rank: p ? (final ? L.finalRank(p) : L.rank(p)) : null,
    rankNote: me.status === 'rejected' ? L.rejected : p ? (final ? null : L.rankNote) : L.notRanked,
    mark: old.mark ? L.mark({ n: old.mark }) : null,
    streak: streak.current > 0 ? L.streak({ n: streak.current, best: streak.best }) : null,
  };
}

export interface DailyBoardRowView {
  rank: number;
  owner: string;
  score: string;
  /** 엔진 판이 바뀌어 다시 돌려 보지 못한 판. */
  held: boolean;
  /** 그날이 끝난 뒤의 간 길(은퇴 나이 · 시즌 · 골). */
  line: string | null;
}

/** 순위표 화면. */
export function dailyBoardView(b: DailyBoardResponse): {
  note: string;
  total: string;
  rows: DailyBoardRowView[];
} {
  return {
    note: b.final ? L.boardFinal : L.rankNote,
    total: L.boardTotal({ n: num(b.total) }),
    rows: b.rows.map((r) => ({
      rank: r.rank,
      owner: r.owner ?? L.noName,
      score: num(r.score),
      held: r.status === 'unverifiable',
      line: r.summary
        ? L.boardLine({
            age: r.summary.retireAge,
            seasons: num(r.summary.seasons),
            goals: num(r.summary.goals),
          })
        : null,
    })),
  };
}
