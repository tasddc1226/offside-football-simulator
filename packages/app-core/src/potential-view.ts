// 잠재력 등급·수치는 은퇴 기록에서만 표시한다. 계산·원본 로그·서버 관측값은 바꾸지 않는다.
// 육성 중에는 시즌 결산에 스카우트 한마디(scoutHint.ts)로 대략적인 수준만 알려 준다.
import { gradeOf, truePot } from '@offside/game/stats';
import type { GameState, HofEntry, LogEntry } from '@offside/game/types';
import { gStatsText as GS } from '@offside/game/i18n/ko/gStats';
import { gamePotentialNoteText } from './i18n/ko/gamePotentialNote';

/** 안내 문구 — 언어가 정해진 뒤에 읽도록 함수로 둔다(모듈 최상위 상수는 영어가 안 나온다). */
export const potentialNotice = (): string => gamePotentialNoteText.notice;
export const retirementPotentialNote = (): string => gamePotentialNoteText.retirementNote;

/** 이미 저장된 은퇴 수치(반올림한 truePot)만 사용한다. 없는 과거 값은 추정하지 않는다. */
export function retirementPotential(value: number | null | undefined) {
  if (value == null || !Number.isInteger(value) || value < 0 || value > 150) return undefined;
  return { real: gradeOf(value), value };
}

/** T-11-141 은퇴 리포트의 '잠재력이 바뀐 과정'. 시작 값(origin)이 없는 옛 세이브는 강화·마지막 값만 있다. */
export interface PotentialFlow {
  start?: { grade: string; value: number };
  /** 성장기(25세까지) 실제 잠재력이 오르내린 합. */
  drift?: number;
  /** 잠재력 강화와 이벤트(트레이너 · 스토리)로 오른 값의 합. */
  boost: number;
  /** T-11-408 그중 잠재력 강화 성공 단계. 없으면(옛 기록) 나눠 보이지 않는다. */
  boostLv?: number;
  seed?: number;
  /** 마지막 시즌에 적용된 밸런스 버전(0 = 기본값). */
  bal: number;
}

function flowOf(pot: number, f: NonNullable<HofEntry['potFlow']>): PotentialFlow {
  const o = f.origin;
  return {
    ...(o && {
      start: { grade: gradeOf(o.pot), value: o.pot },
      drift: pot - f.boost - o.pot,
      seed: o.seed,
    }),
    boost: f.boost,
    ...(f.lv !== undefined && { boostLv: Math.min(f.lv, f.boost) }),
    bal: f.bal,
  };
}

/** 방금 은퇴한 세이브에서. */
export function potentialFlow(s: GameState): PotentialFlow | undefined {
  if (!s.retired) return undefined;
  return flowOf(Math.round(truePot(s)), {
    ...(s.origin && { origin: s.origin }),
    boost: s.flags.potBonus ?? 0,
    lv: s.boost?.lv ?? 0,
    bal: s.bal?.v ?? 0,
  });
}

/** 기록실의 은퇴 기록에서(세이브를 지운 뒤에도 같은 흐름). */
export const hofPotentialFlow = (h: HofEntry): PotentialFlow | undefined =>
  h.pot !== undefined && h.potFlow ? flowOf(h.pot, h.potFlow) : undefined;

/**
 * 옛 세이브·복원된 결산(T-11-935 전, tag 없는 로그 · 결산 notes의 재평가 문장)에만 쓰는 문장 판정. 네 언어 머리말을 본다.
 * 새 로그는 언어와 상관없는 LogEntry.tag로, 새 결산은 SeasonEndResult.rescoutEnd로 판정한다.
 */
export const isPotentialReassessment = (text: string): boolean =>
  /^(?:스카우트 재평가|Scout reassessment|スカウト再評価|球探重新評估)(?:[: ·：]|$)/.test(text);
/** 시즌 결산 안내. 재평가 문장은 숨기고, 마지막(24세) 재평가를 한 시즌이면 등급 없는 안내 한 줄을 붙인다. */
export const visibleSeasonNotes = (notes: readonly string[], rescoutEnd?: boolean): string[] => {
  const out = notes.filter((text) => !isPotentialReassessment(text));
  return rescoutEnd ? [...out, GS.rescoutEnd] : out;
};
/** 최근 소식. 21세 재평가 줄은 숨기고, 24세 재평가 줄은 등급 · 오르내림(kind) 없이 안내로 바꿔 그린다. 원본은 그대로 둔다. */
export const visibleCareerLog = (entries: readonly LogEntry[]): LogEntry[] =>
  entries.flatMap((entry) => {
    if (entry.tag === 'rescoutEnd') return [{ ...entry, text: GS.rescoutEnd, kind: '' }];
    if (entry.tag === 'rescout' || isPotentialReassessment(entry.text)) return [];
    return [entry];
  });
