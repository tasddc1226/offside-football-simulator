// ───────── 골 세리머니 이정표 읽기 (T-11-990) ─────────
// 세리머니 줄은 저장할 때의 언어로 `골 세리머니 · 동작 · 리그 통산 득점 N`처럼 s.miles에 남는다(app-core celebrations finish).
// 저장된 줄은 고치지 않고, 은퇴 여정과 '첫 해트트릭' 판정이 이 함수로 종류만 읽는다. 문구가 네 언어 사전과 같은지는 app-core
// celebrations.test.ts가 본다. 순수 함수만 있고 RNG를 쓰지 않는다.
import type { CareerRecord } from './types.js';

/** 저장된 세리머니 줄의 이름표와 뜻이 정해진 동작(playerStyle moves 16~19). */
export const GOAL_LINE_WORDS = {
  goal: ['골 세리머니', 'Goal celebration', 'ゴールパフォーマンス', '進球慶祝'], // i18n-ignore 저장값
  record: ['리그 통산 득점', 'Career league goals', 'リーグ通算得点', '聯賽生涯進球'], // i18n-ignore 저장값
  first: ['두 손으로 얼굴 감싸기', 'Cover your face', '顔を覆う', '雙手掩面'], // i18n-ignore 저장값
  newClub: ['새 등번호 가리키기', 'Point to your new number', '新しい背番号を指す', '指向新背號'], // i18n-ignore 저장값
  hat: ['손가락 세 개 펼치기', 'Hold up three fingers', '指を3本立てる', '舉起三根手指'], // i18n-ignore 저장값
  milestone: [
    '기록을 기념하며 인사하기', // i18n-ignore 저장값
    'Salute the milestone',
    '記録を祝って一礼',
    '向紀錄致意',
  ],
} as const;

export interface GoalLine {
  year: number;
  /** first: 첫 리그 골 · century: 100골 단위 · hat: 해트트릭 · other: 그 밖(50골 · 이적 후 첫 골 · 친정팀 상대 골 · 대표 세리머니). */
  kind: 'first' | 'century' | 'hat' | 'other';
  /** century면 100 · 200 …, 아니면 그 경기까지의 리그 통산 득점. */
  n: number;
  /** 고른 동작(저장할 때의 언어). */
  move: string;
}

const has = (list: readonly string[], t: string) => list.includes(t);

/**
 * 이정표 한 줄이 세리머니 줄이면 종류를, 아니면 null. 유저가 다른 동작을 골라 동작만으로 알 수 없으면 득점 수로 가린다 —
 * 해트트릭이면 그 시즌에만 3골이 넘게 늘었고, 기록 경기는 50 · 100골 단위를 막 넘긴 값이다.
 */
export function goalLine(
  m: { year: number; t: string },
  career: readonly Pick<CareerRecord, 'year' | 'lgGoals' | 'goals'>[],
): GoalLine | null {
  const [label, move, tail, ...rest] = m.t.split(' · ');
  if (!label || !move || !tail || rest.length) return null;
  const cut = tail.lastIndexOf(' ');
  const total = Number(tail.slice(cut + 1));
  if (!has(GOAL_LINE_WORDS.record, tail.slice(0, cut)) || !Number.isInteger(total)) return null;
  const line = (kind: GoalLine['kind'], n = total): GoalLine => ({ year: m.year, kind, n, move });
  if (!has(GOAL_LINE_WORDS.goal, label)) return line('other'); // 친정팀 상대 골
  const W = GOAL_LINE_WORDS;
  if (has(W.hat, move)) return line('hat');
  if (has(W.newClub, move)) return line('other');
  const before = career.reduce((t, r) => t + (r.year < m.year ? (r.lgGoals ?? r.goals) : 0), 0);
  if (has(W.first, move) || (!before && total <= 2)) return line('first');
  const over = total % 100;
  const named = has(W.milestone, move);
  if (total >= 100 && (named ? over < 50 : over <= 2)) return line('century', total - over);
  if (named || (total >= 50 && total < 53)) return line('other');
  return line(total - before >= 3 ? 'hat' : 'other');
}
