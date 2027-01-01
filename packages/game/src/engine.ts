// ───────── 핵심 시뮬레이션 엔진 (engine.js 포트): 새 커리어 생성 + 역할별 모듈 다시 내보내기 ─────────
// T-10-046: 역할별 모듈로 나눴다 — 조회·파생 값(player), 상태 변경(stats), 훈련(training), 경기 구간(match),
// 순위(table), 스토리/체인(story), 이벤트 헬퍼·추첨·해결(event-runner). 이 모듈은 새 커리어 생성만 남기고
// 나머지를 그대로 다시 내보내 기존 import 경로(`./engine.js`)를 유지한다.
import {
  POS,
  TYPES,
  ATTR_KEYS,
  SAVE_VERSION,
  focusMod,
  focusOfType,
  posLabel,
  DPOS,
  type DetailPos,
  typeForFocus,
  type AttrKey,
  JP_SCHOOLS,
  type Pos,
} from './data.js';
import { ovr, initSubs, legacyOvr, peakProfileOf } from './attributes.js';
import { clamp, ri, pick, gauss } from './rng.js';
import { rivalClubs, seasonRivals } from './table.js';
import {
  adoptLatestBalance,
  applyBalance,
  applyLatestBalance,
  BAL,
  type CareerBalance,
} from './balance.js';
import { adoptClubStrength, applyClubStrength, type CareerClubStrength } from './clubStrength.js';
import { latestClubStrength } from './clubStrength.js';
import type { GameState, Season, LogEntry } from './types.js';
import { leagueOf, clubsIn } from './player.js';
import { log } from './stats.js';
import { gTurnText as M } from './i18n/ko/gTurn.js';
// 진행 중에 만드는 문장은 세이브에 남으므로 유저가 바꾼 이름 없이 원래 이름으로(T-11-647).
import { tnBase as tn } from './i18n/names.js';
import { nationOf } from './nation.js';
import { createLookState, defaultLookV2, type CreateLook } from './create-look.js';
import { DEFAULT_NATION } from '@offside/contracts/nations';
import type { Body } from '@offside/contracts/body';
import { PRESEASON_RETIRE_AT } from '@offside/contracts/service-seasons';
import { PRESEASON_POT } from '@offside/contracts/balance';

export * from './player.js';
export * from './stats.js';
export * from './training.js';
export * from './boost.js';
export * from './match.js';
export * from './table.js';
export * from './story.js';
export * from './event-runner.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ───────── 새 커리어 ─────────
// T-10-002: presetAttrs가 주어지면(선수 생성 후보 카드에서 고른 분포) ri(-4,4) 루프를 건너뛰고
// 그 값을 그대로 쓴다 — presetAttrs를 넘기지 않는 기존 호출(특히 tooling/fulltime-sim이 직접
// 부르는 경로)은 RNG 소비 순서가 한 글자도 바뀌지 않는다(결정성/패리티 보존).
// T-10-008: 화면은 focus(주력 능력치)를 넘기고 type은 그 조합에서 파생한다. type만 넘기는 기존
// 호출(시뮬레이터·테스트)은 유형 mod·RNG 소비가 그대로이고, focus는 유형에서 거꾸로 구한다.
export function newGame(
  o: {
    name: string;
    number: number;
    pos: Pos;
    /** T-10-091 세부 포지션(시즌 1부터). 없으면 옛 방식 그대로 — RNG 소비 순서도 같다. */
    dpos?: DetailPos | undefined;
    /** T-10-096 국적·체격. 없으면(또는 대한민국이면) 예전과 같은 선수 — RNG 소비 순서도 같다. */
    nation?: string | undefined;
    body?: Body | undefined;
    /** T-11-045 은퇴 나이(서비스 시즌 retireAt). 없거나 프리시즌 값이면 예전과 같은 선수 — RNG도 쓰지 않는다. */
    retireAt?: number | undefined;
    foot: GameState['foot'];
    trait: string;
    /** T-11-545 만들기 화면이 미리보기에 쓴 커리어 ID(UUID). 없거나 모양이 틀리면 새로 만든다 — RNG는 쓰지 않는다. */
    cid?: string | undefined;
    /** T-11-545 만들기에서 무료로 고른 외형. 없으면 커리어 ID로 정하는 기본 모습. */
    look?: CreateLook | undefined;
    /**
     * 데일리 시드 챌린지(daily.ts): 그날 고정한 밸런스 · 구단 전력표로 만든다. 없으면 지금처럼 최신 설정을 쓴다 — RNG 소비 순서도 같다.
     */
    daily?: { day: string; seed: number; bal: CareerBalance; cs: CareerClubStrength } | undefined;
  } & ({ type: string; focus?: undefined } | { type?: undefined; focus: AttrKey[] }),
  seed: number,
  presetAttrs?: Record<AttrKey, number>,
  presetPotential?: { value: number; scouted: number },
): GameState {
  const attrs = {} as Record<AttrKey, number>;
  const typeId = o.focus ? typeForFocus(o.pos, o.focus, o.dpos) : o.type;
  const focus = o.focus ? [...o.focus] : focusOfType(o.pos, typeId);
  const mod = o.focus ? focusMod(o.pos, o.focus) : TYPES[o.pos].find((t) => t.id === typeId)!.mod;
  const dmod = o.dpos ? DPOS[o.dpos].mod : {};
  if (presetAttrs) {
    for (const k of ATTR_KEYS) attrs[k] = clamp(presetAttrs[k], 20, 70);
  } else {
    for (const k of ATTR_KEYS)
      attrs[k] = clamp(POS[o.pos].base[k] + (mod[k] ?? 0) + (dmod[k] ?? 0) + ri(-4, 4), 20, 70);
  }
  // 데일리 판은 고정 값을 먼저 끼운다(난수는 쓰지 않는다). 일반 커리어는 이 줄이 없던 때와 같다.
  if (o.daily) {
    applyBalance(o.daily.bal.values);
    applyClubStrength(o.daily.cs.values);
  }
  // T-11-1018 일본 국적은 일본 고교에서 시작한다(학교 수 · 전력이 같아 난수 순서 · 결과는 그대로다). 데일리 판은 서버가 옛 저널을
  // 다시 돌리므로 예전 그대로다.
  const jp = o.nation === 'JP' && !o.daily;
  const club = pick(jp ? JP_SCHOOLS.filter((c) => c.leagueId === 'hs') : clubsIn('hs'));
  // 잠재력 추첨은 첫 시즌(newSeason) 전이라 최신 서버 밸런스를 먼저 맞춘다 — RNG는 쓰지 않는다.
  if (!o.daily) applyLatestBalance();
  // T-11-093 시즌에 만든 선수만 서버 설정(기본 75·6)으로 뽑는다. 프리시즌 선수는 예전 값 그대로.
  const retireAt = o.retireAt !== PRESEASON_RETIRE_AT ? o.retireAt : undefined;
  const potDraw = retireAt ? { mean: BAL.potMean, sd: BAL.potSd } : PRESEASON_POT;
  const drawnPot = clamp(Math.round(potDraw.mean + gauss() * potDraw.sd), 55, 96);
  const drawnScout = clamp(Math.round(drawnPot + gauss() * BAL.potScoutSd), 55, 96);
  // cid는 crypto.randomUUID()로 만든다 — 시드 RNG(rnd/ri/gauss 등)를 절대 소모하지 않는다.
  const cid = o.cid && UUID.test(o.cid) ? o.cid : crypto.randomUUID();
  // T-11-867 기본 외형 v2를 커리어 ID 해시로 뽑아 굳힌다(RNG 미사용). 만들기에서 고른 항목이 이긴다.
  const look = createLookState(o.look, defaultLookV2(cid));
  const pot = presetPotential ? clamp(Math.round(presetPotential.value), 55, 96) : drawnPot;
  const scouted = presetPotential ? clamp(Math.round(presetPotential.scouted), 55, 96) : drawnScout;
  // sub/season/seasonStartSub은 initSubs()/newSeason() 호출로만 실제 값이 정해진다(둘 다 RNG를
  // 소모하므로, 그 호출 순서를 바꾸지 않기 위해 이 시점엔 아직 실행하지 않는다). 여기서는 타입을
  // 만족하는 빈 기본값을 채워 두고, 아래에서 원래 순서 그대로 덮어쓴다 — 캐스팅(타입 우회) 없이도
  // 리터럴이 GameState를 완전히 만족한다.
  const s: GameState = {
    v: SAVE_VERSION,
    cid,
    ...(look && { look }),
    ...(o.daily && {
      daily: { day: o.daily.day, seed: o.daily.seed },
      bal: { v: o.daily.bal.v, values: { ...o.daily.bal.values } },
      cs: { v: o.daily.cs.v, values: { ...o.daily.cs.values } },
    }),
    halves: 1,
    name: o.name,
    number: o.number,
    pos: o.pos,
    ...(o.dpos && { dpos: o.dpos }),
    ...(o.nation && o.nation !== DEFAULT_NATION && { nation: o.nation }),
    ...(o.body && { body: { ...o.body } }),
    ...(retireAt && { retireAt }),
    foot: o.foot,
    type: typeId,
    focus,
    trait: o.trait,
    // T-11-428 새로 만든 선수는 다듬은 성장 특성 커브(2)로 간다.
    gcv: 2,
    age: 18,
    year: 2026,
    attrs,
    sub: {},
    pot: scouted,
    bloom: pot - scouted,
    // T-11-141 은퇴 리포트에서만 공개하는 시작 시드와 시작 실제 잠재력(옛 세이브엔 없다).
    origin: { seed, pot },
    cond: 90,
    morale: 70,
    fame: 3,
    trust: 0,
    money: 300,
    leagueId: 'hs',
    club: { ...club },
    contract: null,
    phase: 0,
    uniYears: 0,
    season: {
      apps: 0,
      starts: 0,
      goals: 0,
      assists: 0,
      ratingSum: 0,
      cs: 0,
      mins: 0,
      played: 0,
      pts: 0,
      w: 0,
      d: 0,
      l: 0,
      rivals: [],
      honors: [],
    },
    seasonStart: { ...attrs },
    seasonStartSub: {},
    career: [],
    trophies: [],
    awards: [],
    titles: [],
    nat: {
      caps: 0,
      goals: 0,
      assists: 0,
      tours: [],
      // 2026 월드컵 본선 — 외국 국적은 전력으로 정한다(시드 RNG를 쓰지 않는다).
      qual: { 2026: nationOf(o).str >= 70 },
      captain: false,
      debutYear: null,
    },
    mil: { exempt: null, served: false, serving: false, left: 0, type: null, prevClub: null },
    injury: 0,
    log: [] as LogEntry[],
    pending: null,
    flags: {},
    peak: 0,
    training: 'rest',
    retired: false,
    chains: [],
    story: {},
    storyLog: [],
    rng: { seed },
  };
  initSubs(s, attrs, legacyOvr(o.pos, attrs));
  s.seasonStart = { ...s.attrs };
  s.seasonStartSub = { ...s.sub };
  s.peak = ovr(s);
  s.peakProfile = peakProfileOf(s);
  s.season = newSeason(s);
  log(
    s,
    M.gameStart({
      // 일본 고교에서 시작한 선수는 유학생이 아니다.
      nation: s.nation && !jp ? tn(nationOf(s).ko) : '',
      club: tn(club.name),
      pos: posLabel(s),
      name: s.name,
      number: s.number,
    }),
    'big',
  );
  return s;
}

export function newSeason(s: GameState): Season {
  // T-10-016 서버의 새 밸런스 버전은 시즌이 바뀔 때만 커리어에 들어온다.
  if (adoptLatestBalance(s) && s.career.length) log(s, M.balancePatch({ v: s.bal!.v }));
  // T-11-135 현실 순위표로 갱신한 구단 전력표도 시즌이 바뀔 때만 들어온다(clubStrength.ts).
  if (adoptClubStrength(s) && s.career.length)
    log(s, M.clubStrengthPatch({ v: latestClubStrength().v, asOf: latestClubStrength().asOf }));
  const L = leagueOf(s.leagueId);
  // T-11-134 상대 전력은 리그의 실제 상대 구단 전력에서 나온다(table.ts seasonRivals).
  const opps = rivalClubs(s);
  const rivals = seasonRivals(L, opps);
  return {
    apps: 0,
    starts: 0,
    goals: 0,
    assists: 0,
    ratingSum: 0,
    cs: 0,
    mins: 0,
    played: 0,
    pts: 0,
    w: 0,
    d: 0,
    l: 0,
    rivals,
    opp: opps.map((c) => c.id),
    scoringVersion: 2,
    honors: [],
  };
}
