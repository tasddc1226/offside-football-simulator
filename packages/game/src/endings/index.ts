// ───────── 선수 엔딩 ─────────
// 은퇴 기록 하나로 "이 선수는 어떻게 끝났나"를 한 이름과 한 문장으로 정한다. 등급(legend-bands)과는 따로다.
// 순수 함수다: 기록만 읽고 RNG · 게임 상태 · 세이브를 건드리지 않는다. 같은 기록이면 언제나 같은 엔딩이다.
//
// 고르는 규칙
//  1. 층 1(아주 드문 일)에 맞으면 층 1 안에서만 고른다.
//  2. 나머지는 맞는 엔딩마다 점수를 매겨 가장 작은 것을 고른다. 점수 = -ln(u) / 무게, u는 엔딩 id와 기록에서 나온
//     0~1의 고정 값, 무게 = 층 배수 / √common. 무게가 클수록(삶의 모양일수록, 드물수록) 자주 이긴다.
// 순서표가 아니므로 뒤에 적은 엔딩도 굶지 않는다. 새 엔딩을 더해도 그 엔딩이 이긴 기록만 바뀐다.
import type { LegendSnapshot } from '@offside/contracts';
import type { Translation } from '@offside/contracts/i18n';
import { hashStr } from '../hash.js';
import type { GEndingsMsgs } from '../i18n/ko/gEndings.js';
import { tn } from '../i18n/names.js';
import { endingFacts, type EndingFacts } from './facts.js';
import { ENDINGS, type EndingCat, type EndingDef, type EndingId } from './table.js';

export type { EndingCat, EndingId } from './table.js';

export interface CareerEnding {
  /** 엔딩 id. 맞는 엔딩이 없어 기본 문장을 쓰면 null. */
  id: EndingId | null;
  cat: EndingCat | null;
  /** 이름. 기본 문장에는 이름이 없다. */
  name: string | null;
  line: string;
}
/** 한 언어의 엔딩 문구. 어느 언어를 넘겨도 고르는 엔딩은 같다(endings/load.ts가 지금 언어 것을 불러온다). */
export type EndingTexts = Translation<GEndingsMsgs>;

const LAYER_WEIGHT = { 1: 1, 2: 4, 3: 1 } as const;
/** 기록마다 고정된 글자. 이름 · 문구 · 언어 · 나중에 붙는 필드가 바뀌어도 그대로인 경기 숫자만 쓴다. */
const recordKey = (d: LegendSnapshot) =>
  d.career.map((r) => `${r.year}:${r.apps}:${r.goals}:${r.ovr}`).join();
/** 0 초과 1 이하. FNV는 끝 글자만 다르면 위쪽 비트가 비슷해 한 번 더 섞는다. */
function unit(text: string): number {
  let h = hashStr(text);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (((h ^ (h >>> 16)) >>> 0) + 1) / 2 ** 32;
}
/** Math.log의 끝자리는 기기마다 다를 수 있어 10자리로 줄인다(golden.test.ts와 같은 이유). */
const score = (e: EndingDef, key: string) =>
  Number(
    ((-Math.log(unit(`${e.id}|${key}`)) * Math.sqrt(e.common)) / LAYER_WEIGHT[e.layer]).toPrecision(
      10,
    ),
  );

const textOf = (T: EndingTexts, key: string) => (T as unknown as Record<string, string>)[key]!;
const lineOf = (T: EndingTexts, key: string, p: object) =>
  (T as unknown as Record<string, (p: object) => string>)[`${key}_l`]!(p);

/** 맞는 엔딩이 없을 때의 문장. 마지막 시즌에 소속팀이 우승했으면 그 우승을 말한다. */
function baseLine(f: EndingFacts, T: EndingTexts): string {
  const z = f.last;
  if (!f.main || !z) return lineOf(T, 'baseOld', { age: f.age, club: tn(f.d.lastClub) });
  const w = f.clubWins
    .filter((x) => x.year === z.year && f.d.career.at(-1)!.year === z.year)
    .at(-1);
  return w
    ? lineOf(T, 'baseWin', { t: w.T, n: f.n, apps: f.apps })
    : lineOf(T, 'base', { n: f.n, apps: f.apps, club: f.main.C, k: f.main.n });
}

/** 맞는 엔딩 모두, 먼저 뽑히는 순서로. */
export function matchEndings(d: LegendSnapshot, T: EndingTexts): CareerEnding[] {
  const f = endingFacts(d);
  const key = recordKey(d);
  return ENDINGS.flatMap((e) => {
    const p = e.match(f);
    return p ? [{ e, p, first: e.layer === 1 ? 0 : 1, score: score(e, key) }] : [];
  })
    .sort((a, b) => a.first - b.first || a.score - b.score)
    .map(({ e, p }) => ({ id: e.id, cat: e.cat, name: textOf(T, e.id), line: lineOf(T, e.id, p) }));
}

/**
 * 이 은퇴 기록의 엔딩 하나. 은퇴할 때 정한 엔딩(`d.ending`)이 있으면 그것이다 — 뒤에 엔딩을 더해도 이미 은퇴한 선수의
 * 엔딩이 바뀌지 않는다. 이 버전이 모르는 id거나 문장에 넣을 값이 없으면 다시 고른다.
 */
export function pickEnding(d: LegendSnapshot, T: EndingTexts): CareerEnding {
  const all = matchEndings(d, T);
  return (
    (d.ending ? all.find((e) => e.id === d.ending) : undefined) ??
    all[0] ?? { id: null, cat: null, name: null, line: baseLine(endingFacts(d), T) }
  );
}
