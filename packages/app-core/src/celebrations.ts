import type { GameState, GoalScene } from '@offside/game/types';
import type { BlockResult } from '@offside/game/match';
import { clubById } from '@offside/game/clubs';
import { gTurnText } from '@offside/game/i18n/ko/gTurn';
import { addHats, addMove, goalLine, scoredLine } from '@offside/game/goal-lines';
import { tn } from '@offside/game/i18n/names';
import { careerMomentText as CM } from './i18n/ko/careerMoment';
import { gameActionsText as A } from './i18n/ko/gameActions';
import { playerStyleText as P } from './i18n/ko/playerStyle';
import { frequency, signature, moveName } from './playerStyle';
import type { SheetController } from './sheet-controller';
import type { SheetButton } from './sheets';

// IDs 0–14 regular, 15–19 context only, 20–22 member. Never consume match RNG.
export function options(s: GameState, special: number, member: boolean, random = Math.random) {
  const last = s.celebrations?.last ?? [];
  const pool = Array.from({ length: 15 }, (_, i) => i);
  if (member) pool.push(20, 21, 22);
  const sig = signature(s.celebrations?.counts);
  const out = special >= 0 ? [special] : [];
  if (pool.includes(sig)) out.push(sig);
  while (out.length < 3) {
    const choices = pool.filter((i) => !out.includes(i) && !last.includes(i));
    out.push(choices[Math.floor(random() * choices.length)]!);
  }
  return out;
}
/** 동작 18 '손가락 세 개 펼치기' — 해트트릭의 기본 동작. */
const HAT_MOVE = 18;
/** T-11-990 장면으로 열지 않는 해트트릭은 결과 창 한 줄로 알린다. planGoal 뒤에 부른다. */
export const hatLines = (s: GameState, b: BlockResult): string[] =>
  b.games
    .filter(
      (m) =>
        (m.g ?? 0) >= 3 &&
        !(s.pending?.type === 'celebration' && s.pending.reason === 'hat' && s.pending.rd === m.rd),
    )
    .map((m) => gTurnText.hlHat({ rd: m.rd, g: m.g!, rating: m.rating! }));
export function planGoal(s: GameState, b: BlockResult, member: boolean) {
  const prev = s.pending;
  if (s.daily || !b.goals || prev?.type === 'market' || prev?.type === 'celebration') return;
  const mode = frequency();
  // T-11-990 해트트릭은 커리어 첫 번째만 장면으로 연다('자주 보기'를 고른 유저는 전처럼 매번). 나머지는 결과 창 한 줄이다.
  // 이 표시가 없던 저장본은 '손가락 세 개' 줄이 있으면 본 것으로 친다.
  const hatScene =
    mode === 'often' ||
    !(s.celebrations?.hat || s.miles?.some((m) => goalLine(m, s.career)?.kind === 'hat'));
  const visit = prev?.type === 'formerAway' ? prev : null;
  let hats = 0;
  const before = s.season.goals - b.goals;
  let total = s.career.reduce((sum, r) => sum + (r.lgGoals ?? r.goals), before);
  const start = total;
  const last = s.career.at(-1);
  const transfer = last?.clubId && last.clubId !== s.club.id && before === 0;
  let best: GoalScene | undefined;
  let priority = -1;
  let special = -1;
  for (const game of b.games) {
    if (!game.g) continue;
    const n = total;
    total += game.g;
    if (game.g >= 3) hats++;
    // 첫 골과 100골 단위는 어떤 장면을 여는지와 상관없이 넘긴 순간에 남긴다. 고른 동작은 finish가 붙인다.
    const century = Math.floor(total / 100) * 100;
    if (n === 0 || n < century)
      s.miles = [...(s.miles ?? []), scoredLine(s.year, n === 0 ? 0 : century)];
    if (visit && visit.result !== 'goal') continue;
    if (visit && game.rd !== visit.rd) continue;
    const record = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000].some(
      (v) => n < v && total >= v,
    );
    const rank = visit
      ? 5
      : n === 0
        ? 4
        : record
          ? 3
          : game.g >= 3 && hatScene
            ? 2
            : transfer && n === start
              ? 1
              : 0;
    if (rank <= priority) continue;
    priority = rank;
    special = [-1, 17, 18, 19, 16, 15][rank]!;
    best = {
      type: 'celebration',
      rd: game.rd,
      gf: game.gf,
      ga: game.ga,
      opp: game.opp ?? '',
      total,
      picks: [],
      reason: (['goal', 'newClub', 'hat', 'record', 'first', 'return'] as const)[rank]!,
      ...(visit ? { reply: visit.reply } : {}),
      next: prev?.type === 'formerAway' ? prev.next : prev,
    };
  }
  // 해트트릭은 시즌마다 한 줄로 센다(은퇴 여정의 '리그 해트트릭 N번'). 해트트릭 장면으로 여는 경기는 고를 때 센다.
  if (best?.reason === 'hat') hats--;
  if (hats) s.miles = addHats(s.miles ?? [], s.year, hats);
  if (!best || (!priority && mode === 'major')) return;
  best.picks = options(s, special, member);
  s.pending = best;
  if (mode === 'auto') finish(s, best, automatic(s, best), false);
}
function automatic(s: GameState, p: GoalScene) {
  const sig = signature(s.celebrations?.counts);
  return !p.reply && p.picks.includes(sig) ? sig : p.picks[0]!;
}
function finish(s: GameState, p: GoalScene, id: number, manual: boolean) {
  const counts = Array.from({ length: 23 }, (_, i) => s.celebrations?.counts[i] ?? 0);
  if (manual) counts[id]!++;
  s.celebrations = { ...s.celebrations, counts, last: p.picks };
  const hat = p.reason === 'hat';
  if (hat) s.miles = addHats(s.miles ?? [], s.year, 1);
  // Log what the player actually picked, including a quiet return to midfield.
  // 해트트릭은 위에서 셌으니 대표 세리머니가 됐을 때만 줄을 더한다.
  const scored =
    p.reason === 'first' ? 0 : p.reason === 'record' ? Math.floor(p.total / 100) * 100 : null;
  const moved =
    scored !== null &&
    (scored || p.reason === 'first') &&
    addMove(s.miles ?? [], s.year, scored, moveName(id));
  if (moved) s.miles = moved;
  else if ((p.reason !== 'goal' && !hat) || (manual && counts[id] === 5 && id !== HAT_MOVE)) {
    const label = p.reply ? tn(clubById(p.opp)?.name ?? p.opp) : P.goal;
    s.miles = [
      ...(s.miles ?? []),
      { year: s.year, t: [label, moveName(id), P.record + ' ' + p.total].join(' · ') },
    ];
  }
  s.pending = p.next;
  return manual && counts[id] === 5;
}
/** 팬 반응을 읽을 시간. 이어질 장면이 없을 때만 이만큼 뒤에 창을 닫는다. */
export const FANS_MS = 2400;
/** next: 다음 장면을 여는 버튼들. 이어질 장면이 없으면 빈 배열. */
export function showGoal(
  sheet: SheetController,
  s: GameState,
  p: GoalScene,
  member: () => boolean,
  save: () => void,
  close: () => void,
  next: () => SheetButton[] = () => [],
) {
  const club = tn(clubById(p.opp)?.name ?? p.opp);
  if (!member() && p.picks.some((i) => i >= 20)) {
    const used = new Set(p.picks);
    p.picks = p.picks.map((i) => {
      if (i < 20) return i;
      let x = 0;
      while (used.has(x)) x++;
      used.add(x);
      return x;
    });
    save();
  }
  const title = p.reply
    ? CM.visitGoal({ club })
    : p.reason === 'record'
      ? P.record + ' · ' + p.total
      : P[p.reason === 'return' ? 'goal' : p.reason];
  const scorer = {
    cid: s.cid,
    name: s.name,
    score: tn(s.club.name) + '  ' + p.gf + ' – ' + p.ga + '  ' + club,
  };
  function pick(i: number, manual: boolean) {
    if (s.pending !== p) return;
    if (i >= 20 && !member()) return showGoal(sheet, s, p, member, save, close, next);
    const unlocked = finish(s, p, i, manual);
    if (p.reason === 'hat' && s.celebrations) s.celebrations.hat = true;
    save();
    if (!manual) return close();
    const quote =
      p.reply === 'respect' && i !== 15 && i !== 14 ? P.broken : P.replies.split('/')[i];
    // T-11-990 고른 창에서 바로 팬 반응을 보여 준다. 이어질 장면이 있으면 그 버튼을, 없으면 잠시 뒤 저절로 닫는다.
    const more = next();
    sheet.hold();
    const v = sheet.showSheet(
      {
        kind: 'notice',
        eyebrow: P.fans,
        scorer,
        title: moveName(i),
        text: '“' + quote + '”' + (unlocked ? ' · ' + P.earned : ''),
      },
      more.length ? more : [{ label: A.ok, fn: close }],
      close,
    );
    if (!more.length && !unlocked && sheet.motionOK())
      setTimeout(() => {
        if (sheet.state.view === v) close();
      }, FANS_MS);
  }
  sheet.showSheet(
    {
      kind: 'notice',
      eyebrow: P.goal,
      scorer,
      title,
      text: p.reply ? CM.visitRecall({ rd: p.rd, reply: p.reply }) : P.choose,
    },
    [
      ...p.picks.map((i) => ({
        label: (i >= 20 ? '★ ' : '') + moveName(i),
        fn: () => pick(i, true),
      })),
      { label: P.auto, fn: () => pick(automatic(s, p), false) },
    ],
  );
}
