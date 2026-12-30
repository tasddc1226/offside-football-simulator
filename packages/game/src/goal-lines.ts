// ───────── 골 세리머니 이정표 읽기 (T-11-990) ─────────
// 세리머니 줄은 저장할 때의 언어로 `골 세리머니 · 동작 · 리그 통산 득점 N`처럼 s.miles에 남는다(app-core celebrations finish).
// 은퇴 여정과 '첫 해트트릭' 판정이 goalLine으로 종류만 읽는다. 문구가 네 언어 사전과 같은지는 app-core
// celebrations.test.ts가 본다. 지금 판은 세리머니 줄로 추측하지 않고 첫 골 · 100골은 넘긴 순간에(scoredLine), 해트트릭은
// 시즌마다 `리그 해트트릭 N번` 한 줄로 남긴다(addHats).
// 순수 함수만 있고 RNG를 쓰지 않는다.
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
  /** first: 첫 리그 골 · century: 100골 단위 · hat: 예전 판이 남긴 '손가락 세 개' 해트트릭 · other: 그 밖(50골 · 이적 후 첫 골 ·
   * 친정팀 상대 골 · 대표 세리머니 · 다른 동작을 골라 무엇인지 알 수 없는 줄). */
  kind: 'first' | 'century' | 'hat' | 'other';
  /** century면 100 · 200 …, 아니면 그 경기까지의 리그 통산 득점. */
  n: number;
  /** 고른 동작(저장할 때의 언어). 세리머니 장면이 없었으면 빈 문자열. */
  move: string;
}

const has = (list: readonly string[], t: string) => list.includes(t);

// 지금 판이 남기는 줄. 언어와 상관없이 한국어로 저장하고 화면은 tn()으로 옮긴다. 첫 골 · 100골 줄 뒤에는 고른 동작이
// 저장할 때의 언어로 붙는다. 첫 골 줄은 이 판에서 첫 골을 넣은 커리어에만 있어, 해트트릭을 처음부터 셌다는 표시도 된다.
const FIRST = '첫 리그 골'; // i18n-ignore 저장값
const HATS = /^리그 해트트릭 (?:(\d+)번|달성)$/; // i18n-ignore 저장값
const SCORED = /^(?:첫 리그 골|리그 통산 (\d+)골)(?: · (.+))?$/; // i18n-ignore 저장값
/** 해트트릭 줄이 말하는 횟수. 횟수를 모르는 줄('달성')은 0, 해트트릭 줄이 아니면 null. */
export const hatCount = (t: string): number | null => {
  const m = HATS.exec(t);
  return m && Number(m[1] ?? 0);
};

type Mile = { year: number; t: string };
/** 그 시즌의 해트트릭 줄에 n번을 더한다(없으면 만든다). 시즌마다 한 줄이라 줄 수가 뛴 시즌 수를 넘지 않는다.
 * 첫 골 줄이 없는 옛 커리어는 그전 해트트릭 수를 알 수 없어 횟수 없이 '달성'으로 남긴다. */
export function addHats(miles: readonly Mile[], year: number, n: number): Mile[] {
  const at = miles.findIndex((m) => m.year === year && hatCount(m.t) !== null);
  const exact = miles.some((m) => m.t.startsWith(FIRST));
  const had = at < 0 ? 0 : hatCount(miles[at]!.t)!;
  const line = { year, t: exact ? `리그 해트트릭 ${had + n}번` : '리그 해트트릭 달성' }; // i18n-ignore 저장값
  return at < 0 ? [...miles, line] : miles.map((m, i) => (i === at ? line : m));
}

/** n: 0이면 첫 골, 아니면 100골 단위. 넘긴 순간에 남기고, 세리머니를 고르면 그 줄에 동작을 붙인다.
 * 줄이 없으면(예전 판에서 열어 둔 장면) null — 예전 형식으로 남긴다. */
export const scoredLine = (year: number, n: number): Mile => ({
  year,
  t: n ? `리그 통산 ${n}골` : FIRST, // i18n-ignore 저장값
});
export function addMove(
  miles: readonly Mile[],
  year: number,
  n: number,
  move: string,
): Mile[] | null {
  const { t } = scoredLine(year, n);
  const at = miles.findIndex((m) => m.year === year && m.t === t);
  return at < 0 ? null : miles.map((m, i) => (i === at ? { year, t: `${t} · ${move}` } : m));
}

/** 서버가 받는 한 줄 길이. 긴 영어 구단명이 든 친정팀 줄만 넘을 수 있어 맨 앞 구단 이름을 줄인다. */
const LINE_MAX = 80;
function shorten(m: Mile): Mile {
  const over = m.t.length - LINE_MAX;
  if (over <= 0) return m;
  const head = m.t.split(' · ')[0]!;
  const keep = head.length - over - 1;
  const t =
    keep > 0
      ? `${head.slice(0, keep).trimEnd()}…${m.t.slice(head.length)}`
      : `${m.t.slice(0, LINE_MAX - 1).trimEnd()}…`;
  return { ...m, t };
}

/**
 * 은퇴 기록에 넣을 이정표. 서버는 80자 · max줄까지만 받는다(contracts LegendSnapshotSchema). 줄 수가 넘으면 은퇴 여정이 읽지
 * 않는 세리머니 줄을 빼고 예전 판의 해트트릭 줄을 시즌마다 한 줄로 모은다 — 여정에 보이는 내용은 같다. 넘지 않으면 그대로다.
 */
export function fitMiles(
  miles: readonly Mile[],
  career: Parameters<typeof goalLine>[1],
  max = 300,
): Mile[] {
  const fit = miles.map(shorten);
  if (fit.length <= max) return fit;
  let out: Mile[] = [];
  for (const m of fit) {
    const kind = goalLine(m, career)?.kind;
    if (kind === 'hat') out = addHats(out, m.year, 1);
    else if (kind !== 'other') out.push(m);
  }
  return out.slice(-max);
}

/**
 * 이정표 한 줄이 첫 골 · 100골 · 세리머니 줄이면 종류를, 아니면 null. 예전 판의 줄은 유저가 다른 동작을 골라 동작만으로 알 수 없으면 득점 수로 가린다 —
 * 첫 골 경기는 통산 득점이 그 경기 득점과 같고, 기록 경기는 100골 단위를 막 넘긴 값이다. 해트트릭은 득점 수로 알 수 없어
 * 단정하지 않는다. 이른 시즌의 다른 줄이 first로 읽혀도 첫 골 줄이 늘 먼저 있어, 읽는 쪽은 처음 나온 것만 쓴다.
 */
export function goalLine(
  m: { year: number; t: string },
  career: readonly Pick<CareerRecord, 'year' | 'lgGoals' | 'goals'>[],
): GoalLine | null {
  const scored = SCORED.exec(m.t);
  if (scored) {
    const n = Number(scored[1] ?? 0);
    return { year: m.year, kind: n ? 'century' : 'first', n, move: scored[2] ?? '' };
  }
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
  if (has(W.first, move) || total <= 3 || (!before && total <= 6)) return line('first');
  const over = total % 100;
  const named = has(W.milestone, move);
  if (total >= 100 && (named ? over < 50 : over <= 3)) return line('century', total - over);
  return line('other');
}
