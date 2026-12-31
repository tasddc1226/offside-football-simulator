// ───────── 저장본 마이그레이션 (T-10-046) ─────────
// 예전 형식의 ft_save를 지금 게임 로직이 읽는 형식으로 고친다. 화면(ui/boot.ts loadGame)이 불러온 직후 한 번
// 부른다. 저장·업로드 같은 부수 효과는 부른 쪽이 맡는다 — 여기서는 저장본과 활성 RNG만 건드린다.
// 저장 형식을 바꾸면 이 함수에 변환을 더하고 save.test.ts에 옛 저장본 사례를 추가한다.
import { clubsIn, leagueOf } from './engine.js';
import { initSubs, legacyOvr } from './attributes.js';
import { natInit } from './national.js';
import { createRng, freshSeed, setActiveRng } from './rng.js';
import { ensureTitles } from './titles.js';
import { SAVE_VERSION } from './data.js';
import type { GameState } from './types.js';
import { WALL_OF_HONOR_TITLE_ID } from '@offside/contracts/hof-rules';

/** 불러온 저장본을 받을지 정하고 지금 형식으로 고친다. 버전이 다르면(또는 없으면) null — 새로 시작한다. */
export function loadSave(raw: GameState | null): { G: GameState; newCid: boolean } | null {
  if (!raw || raw.v !== SAVE_VERSION) return null;
  return { G: raw, ...migrateSave(raw) };
}

/** 저장본을 제자리에서 고치고 활성 RNG를 저장된 시드로 되돌린다. newCid: 커리어 ID를 이번에 새로 만들었는지
 * (부른 쪽이 바로 저장해야 한다 — 안 그러면 다음 부팅 때 또 다른 ID가 생겨 서버 기록과 어긋난다). */
export function migrateSave(G: GameState): { newCid: boolean } {
  // Old careers have no selections. Never discard the event behind a damaged scene.
  const moves = G.celebrations;
  const move = (n: number) => Number.isInteger(n) && n >= 0 && n < 23;
  if (
    moves !== undefined &&
    (!moves ||
      !Array.isArray(moves.counts) ||
      moves.counts.length > 23 ||
      !moves.counts.every((n) => Number.isSafeInteger(n) && n >= 0) ||
      !Array.isArray(moves.last) ||
      moves.last.length > 3 ||
      !moves.last.every(move))
  )
    delete G.celebrations;
  const p = G.pending;
  if (
    p?.type === 'celebration' &&
    (!Array.isArray(p.picks) ||
      p.picks.length !== 3 ||
      new Set(p.picks).size !== 3 ||
      !p.picks.every(move))
  )
    G.pending = p.next;
  // Legacy careers stay unenrolled. Validate individual choices when the game opens the trial.
  const path = G.wingerPath;
  if (
    path !== undefined &&
    (!path ||
      !Number.isInteger(path.next) ||
      path.next < 0 ||
      path.next > 4 ||
      (path.offers !== undefined && (!Array.isArray(path.offers) || path.offers.length !== 3)))
  )
    delete G.wingerPath;
  // Older marking reservations and pending choices use the timed path; never invent a past opponent.
  // A pending legacy rematch has no saved match result; keep it unknown. A legacy bench scene
  // similarly retains its original wording because its injury status cannot be recovered.
  // Position expansion is additive: preserve legacy FB/W and the original eight-role peakProfile.
  // New team slots read the corresponding base role; never guess a saved player's left/right side.
  // finalTable은 선택 필드다. 없는 이전 저장은 다음 결산에서 현재 표를 고정한다.
  // 이미 완료한 시즌은 상대 최종 승점 자료가 없으므로 표를 추정하거나 rec/pending.res를 다시 쓰지 않는다.
  // T-11-054: pending.m의 renew.extension은 선택 필드다. 없는 옛 재계약은 만료 뒤의 총기간 그대로,
  // 있는 조기 제안은 그때 제시한 추가기간·연도·구단을 그대로 복원한다. 시장 재생성이나 기간 추정은 하지 않는다.
  // 구버전 저장에는 RNG 상태가 없습니다 — 새 시드로 이어서 플레이합니다.
  if (G.rng && typeof G.rng.seed === 'number') setActiveRng(createRng(G.rng.seed));
  else {
    const seed = freshSeed();
    setActiveRng(createRng(seed));
    G.rng = { seed };
  }
  // scoringVersion is intentionally absent in legacy seasons. Do not invent a
  // mid-season leaderboard or recalculate old awards; newSeason opts in next year.
  natInit(G);
  // T-11-062: 기간이 없던 기존 특례는 복무 일수/편입일을 추정하거나 의무를 다시 부과하지 않는다.
  // 군필·진행 중 상무·메달·입대 취소 등 기존 상태를 그대로 보존한다.
  if (G.mil.exempt && !G.mil.sportsService)
    G.mil.sportsService = { monthsLeft: null, lastYear: G.year };
  // 세부 능력치 도입 이전 저장 데이터: 카드 능력치와 기존 OVR 을 기준으로 세부 능력치를 만듭니다
  // (활성 RNG를 쓰므로 RNG 복원 뒤에 한다).
  if (!G.sub) {
    const a = { ...G.attrs };
    initSubs(G, a, legacyOvr(G.pos, a));
    G.seasonStart = { ...G.attrs };
  }
  if (!G.seasonStartSub) G.seasonStartSub = { ...G.sub };
  // T-11-992 결말 기록 도입 전 저장: 지금 나이부터 센다. 이미 은퇴한 선수의 지난 일은 만들지 않는다.
  if (!G.retired) G.fin ??= { from: G.age, inj: [] };
  // 숨은 잠재력(bloom) 도입 전 저장: 스카우트 평가 = 실제 잠재력으로 시작
  if (G.bloom == null) G.bloom = 0;
  // 4구간 → 전반기/후반기 저장 데이터 변환
  if (!G.halves) {
    const tot = leagueOf(G.leagueId).matches;
    const S = G.season || ({ played: 0 } as GameState['season']);
    G.phase = G.phase >= 5 ? 3 : G.phase === 0 ? 0 : S.played < tot / 2 ? 1 : 2;
    (G.chains || []).forEach((c) => {
      c.at = Math.round((c.at * 3) / 5);
      c.until = Math.round((c.until * 3) / 5);
    });
    G.halves = 1;
  }
  // T-9-009: cid(커리어 고유 ID) 도입 이전 저장에는 cid가 없다 — 새로 만들어 채운다. RNG는
  // 절대 쓰지 않는다(crypto.randomUUID()).
  const newCid = !G.cid;
  if (newCid) G.cid = crypto.randomUUID();
  // T-10-026: 칭호 도입 전 저장 — 이미 채운 조건의 칭호를 조용히 채운다(RNG·인기 변화 없음).
  ensureTitles(G);
  G.titles = (G.titles ?? []).filter((t) => t.id !== WALL_OF_HONOR_TITLE_ID);
  if (G.titleSel === WALL_OF_HONOR_TITLE_ID) delete G.titleSel;
  // 구단 이름이 바뀌어도 기존 저장의 현재 소속은 최신 이름으로
  const gClubId = G.club.id;
  const c = clubsIn(G.leagueId, G)
    .concat(clubsIn('hs'))
    .find((x) => x.id === gClubId);
  if (c) G.club.name = c.name;
  return { newCid };
}
