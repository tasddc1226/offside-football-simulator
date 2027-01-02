// ───────── 세부 능력치 체계 (FIFA / EA SPORTS FC 방식) ─────────
import { BODY_DEFAULT, bmiOf } from '@offside/contracts/body';
import { LEGACY_DETAIL_POSITIONS, type PeakProfile } from '@offside/contracts/positions';
import { ATTR_KEYS, DPOS, POS, type AttrKey, type Pos } from './data.js';
import { clamp, ri } from './rng.js';
import { BAL } from './balance.js';
import type { GameState } from './types.js';
import { gSubsText } from './i18n/ko/gSubs.js';
import { gRoleNameText } from './i18n/ko/gRoleName.js';

/** 세부 능력치 이름 — 키가 세부 능력치 키인 네임스페이스 객체라 읽을 때 지금 언어로 나온다. */
export const SUBS: Record<string, string> = gSubsText;
export const SUB_KEYS = Object.keys(SUBS);
export const GK_SUBS = ['div', 'han', 'kic', 'gkp', 'ref'];

type Face = Partial<Record<AttrKey, Partial<Record<string, number>>>>;
export const FACE: Record<AttrKey, Record<string, number>> = {
  pac: { acc: 0.45, spr: 0.55 },
  sho: { pos: 0.05, fin: 0.45, pow: 0.2, lng: 0.2, vol: 0.05, pen: 0.05 },
  pas: { vis: 0.2, cro: 0.2, fk: 0.05, spa: 0.35, lpa: 0.15, cur: 0.05 },
  dri: { agi: 0.1, bal: 0.05, rea: 0.05, bc: 0.3, drb: 0.45, com: 0.05 },
  def: { int: 0.2, hea: 0.1, awa: 0.3, stt: 0.3, sli: 0.1 },
  phy: { jmp: 0.05, stm: 0.25, str: 0.5, agg: 0.2 },
};
export const GK_FACE: Record<AttrKey, Record<string, number>> = {
  def: { div: 1 },
  pac: { ref: 0.8, rea: 0.2 },
  phy: { han: 0.7, jmp: 0.15, str: 0.15 },
  pas: { kic: 0.6, lpa: 0.2, spa: 0.2 },
  dri: { gkp: 0.8, com: 0.2 },
  sho: { acc: 0.45, spr: 0.55 },
};
export const faceOf = (s: GameState) => (s.pos === 'GK' ? GK_FACE : FACE);
export const RADAR_ORDER: { field: AttrKey[]; GK: AttrKey[] } = {
  field: ['pac', 'sho', 'pas', 'dri', 'def', 'phy'],
  GK: ['def', 'phy', 'pas', 'pac', 'sho', 'dri'],
};
export const radarOrder = (pos: Pos): AttrKey[] =>
  pos === 'GK' ? RADAR_ORDER.GK : RADAR_ORDER.field;
export const FACE_ABBR: Record<AttrKey, string> = {
  pac: 'PAC',
  sho: 'SHO',
  pas: 'PAS',
  dri: 'DRI',
  def: 'DEF',
  phy: 'PHY',
};
export const GK_ABBR: Record<AttrKey, string> = {
  def: 'DIV',
  phy: 'HAN',
  pas: 'KIC',
  pac: 'REF',
  sho: 'SPD',
  dri: 'POS',
};

const ROLE_RAW: Record<string, Record<string, number>> = {
  ST: {
    fin: 18,
    pos: 13,
    hea: 10,
    pow: 10,
    rea: 8,
    drb: 7,
    bc: 10,
    vol: 2,
    lng: 3,
    acc: 4,
    spr: 5,
    str: 5,
    com: 5,
  },
  // T-11-229 타겟맨: 같은 스트라이커라도 드리블 대신 헤딩·몸싸움·점프로 OVR이 오른다.
  TM: {
    fin: 15,
    pos: 11,
    hea: 16,
    pow: 9,
    vol: 1,
    rea: 6,
    bc: 7,
    drb: 3,
    com: 4,
    acc: 2,
    spr: 3,
    str: 12,
    jmp: 8,
    agg: 3,
  },
  CF: {
    fin: 11,
    pos: 13,
    hea: 2,
    pow: 5,
    rea: 9,
    drb: 14,
    bc: 15,
    lng: 4,
    acc: 5,
    spr: 5,
    spa: 9,
    vis: 8,
  },
  RW: {
    fin: 10,
    pos: 9,
    rea: 7,
    drb: 16,
    bc: 14,
    lng: 4,
    acc: 7,
    spr: 6,
    agi: 3,
    cro: 9,
    spa: 9,
    vis: 6,
  },
  CAM: {
    fin: 7,
    pos: 9,
    rea: 7,
    drb: 13,
    bc: 15,
    lng: 5,
    acc: 4,
    agi: 3,
    spa: 16,
    vis: 14,
    lpa: 4,
    com: 3,
  },
  CM: {
    rea: 8,
    drb: 7,
    bc: 14,
    lng: 4,
    spa: 17,
    lpa: 13,
    vis: 13,
    int: 5,
    stt: 5,
    stm: 6,
    pos: 6,
    com: 2,
  },
  CDM: {
    rea: 7,
    bc: 10,
    spa: 14,
    lpa: 10,
    vis: 4,
    int: 14,
    awa: 14,
    stt: 12,
    sli: 5,
    stm: 6,
    str: 4,
    agg: 5,
  },
  RB: {
    acc: 5,
    spr: 7,
    stm: 8,
    rea: 8,
    bc: 7,
    cro: 9,
    hea: 4,
    spa: 7,
    int: 12,
    awa: 8,
    stt: 11,
    sli: 14,
  },
  CB: {
    spr: 2,
    rea: 5,
    bc: 4,
    hea: 10,
    spa: 5,
    int: 13,
    awa: 14,
    stt: 17,
    sli: 14,
    str: 10,
    agg: 7,
    jmp: 3,
  },
  GK: { div: 21, han: 21, kic: 5, ref: 21, rea: 11, gkp: 21 },
};
export const ROLES: Record<string, Record<string, number>> = Object.fromEntries(
  Object.entries(ROLE_RAW).map(([r, w]) => {
    const t = Object.values(w).reduce((a, b) => a + b, 0);
    return [r, Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v / t]))];
  }),
);
export const ROLE_NAME: Record<string, string> = gRoleNameText;
const TYPE_ROLE: Record<string, string> = {
  poacher: 'ST',
  speed: 'ST',
  target: 'ST',
  maker: 'CAM',
  b2b: 'CM',
  winger: 'RW',
  stopper: 'CB',
  fullback: 'RB',
  libero: 'CB',
  shot: 'GK',
  sweeper: 'GK',
  wall: 'GK',
};
export const POS_ROLES: Record<Pos, string[]> = {
  FW: ['ST', 'CF', 'RW'],
  MF: ['CAM', 'CM', 'CDM', 'RW'],
  DF: ['CB', 'RB', 'CDM'],
  GK: ['GK'],
};
/**
 * T-11-229 타겟맨 유형 스트라이커는 스트라이커·타겟맨 역할 중 OVR이 높은 쪽으로 평가한다. 몸싸움·헤딩으로 키워도 OVR이
 * 오르고, 스트라이커처럼 키운 선수도 OVR이 내려가지 않는다. 같거나 세부 능력치가 없으면(생성 화면·첫 분배) 스트라이커라
 * 새 선수는 예전과 똑같이 시작한다.
 */
export function mainRole(
  s: Pick<GameState, 'pos' | 'type' | 'dpos'> & { sub?: GameState['sub'] },
): string {
  const [base, alt] = roleChoices(s);
  return alt ? better(s, base!, alt) : base!;
}
/**
 * OVR을 잴 후보 역할(기본 역할 먼저). 보통은 하나고, 두 역할 중 높은 쪽으로 재는 선수만 둘이다.
 * T-11-399 화면 · 특훈이 지금 역할만 보면 다른 역할로 키우는 길(타깃맨의 피지컬 등)이 안 보여 함께 쓴다.
 */
export function roleChoices(s: Pick<GameState, 'pos' | 'type' | 'dpos'>): string[] {
  const role = s.dpos ? DPOS[s.dpos].role : (TYPE_ROLE[s.type] ?? POS_ROLES[s.pos][0]!);
  if (role === 'ST' && s.type === 'target' && BAL.targetManRole) return ['ST', 'TM'];
  // T-11-236 좌·우 미드필더는 중앙 미드필더 역할로 재 스피드가 OVR에 들어가지 않았다. 윙어 유형은 미드필더에만 있어
  // 윙어 시너지를 노리면 스피드를 키울수록 손해였다 — 타겟맨처럼 중앙 미드필더·윙어 역할 중 높은 쪽으로 잰다.
  if ((s.dpos === 'LM' || s.dpos === 'RM') && s.type === 'winger' && BAL.wingerRole)
    return [role, 'RW'];
  return [role];
}
/** 기본 역할과 대안 역할 중 OVR이 높은 쪽. 같거나 세부 능력치가 없으면(생성 화면·첫 분배) 기본 역할. */
function better(s: { sub?: GameState['sub'] }, base: string, alt: string): string {
  return s.sub && ovrRole({ sub: s.sub }, alt) > ovrRole({ sub: s.sub }, base) ? alt : base;
}

function groupOfSub(face: Face, k: string): AttrKey | null {
  for (const g in face)
    if ((face as Record<string, Record<string, number>>)[g]?.[k] !== undefined) return g as AttrKey;
  return null;
}
export const GROUP_W: Record<string, Record<AttrKey, number>> = Object.fromEntries(
  Object.keys(ROLES).map((r) => {
    const face = r === 'GK' ? GK_FACE : FACE;
    const w = Object.fromEntries(ATTR_KEYS.map((g) => [g, 0])) as Record<AttrKey, number>;
    for (const [k, v] of Object.entries(ROLES[r]!)) {
      const g = groupOfSub(face, k);
      if (g) w[g] += v;
    }
    return [r, w];
  }),
);
export const wOf = (s: GameState): Record<AttrKey, number> => GROUP_W[mainRole(s)]!;

export function ovrRole(s: Pick<GameState, 'sub'>, role: string): number {
  let t = 0;
  for (const [k, v] of Object.entries(ROLES[role]!)) t += (s.sub[k] ?? 0) * v;
  return t;
}
export function ovr(s: GameState): number {
  return Math.round(ovrRole(s, mainRole(s)));
}
/**
 * T-10-092 지금 능력치로 만든 최고 시점 능력치 — 대표 능력치 6개와 세부 포지션 8자리 각각의 실력(그 자리 역할의
 * 세부 능력치 가중합). shift는 전성기가 지난 옛 저장본을 은퇴 때 최고 OVR 높이로 끌어올리는 보정이다.
 */
export function peakProfileOf(s: GameState, shift = 0): PeakProfile {
  const r = (v: number) => clamp(Math.round(v + shift), 0, 99);
  return {
    attrs: Object.fromEntries(ATTR_KEYS.map((k) => [k, r(s.attrs[k])])) as PeakProfile['attrs'],
    roles: Object.fromEntries(
      LEGACY_DETAIL_POSITIONS.map((d) => [d, r(ovrRole(s, DPOS[d].role))]),
    ) as PeakProfile['roles'],
  };
}
/**
 * T-11-630 시즌 말에 최고 시점 능력치를 남긴다. 최고 OVR을 넘으면 바꾸고, 같은 OVR을 다시 찍으면 대표 능력치 합이 오를 때만
 * 바꾼다. 노쇠로 깎인 뒤 이벤트로 같은 OVR에 돌아온 시즌이 전성기 능력치를 덮지 않게 한다.
 */
export function notePeakProfile(s: GameState, o: number) {
  if (o < s.peak) return;
  const next = peakProfileOf(s);
  const total = (p: PeakProfile) => ATTR_KEYS.reduce((t, k) => t + p.attrs[k], 0);
  if (o > s.peak || !s.peakProfile || total(next) > total(s.peakProfile)) s.peakProfile = next;
}
/** 세부 능력치를 비중대로 더한 대표 능력치(소수 첫째 자리). */
function faceValue(face: Record<string, number>, sub: Record<string, number>): number {
  let t = 0;
  for (const [k, v] of Object.entries(face)) t += (sub[k] ?? 0) * v;
  return Math.round(t * 10) / 10;
}
export function syncFace(s: GameState) {
  const F = faceOf(s);
  for (const g of ATTR_KEYS) s.attrs[g] = faceValue(F[g]!, s.sub);
}

/** 능력치 성장을 세부 능력치에 나누는 몫(spreadAttr) — 포지션 가중치가 큰 세부 능력치일수록 많이 받는다. */
function spreadShares(s: GameState, k: AttrKey, up: boolean) {
  const F = faceOf(s)[k]!;
  const W = ROLES[mainRole(s)]!;
  const sh: Record<string, number> = {};
  let norm = 0;
  for (const [i, f] of Object.entries(F)) {
    sh[i] = 0.5 + (W[i] ?? 0) * (up ? 1.5 : 6);
    norm += f * sh[i]!;
  }
  return { F, sh, norm };
}

/** T-11-183 오를 성장 중 최고치(99)에 닿은 세부 능력치 몫으로 버려지는 비율(0~1). 1이면 이 능력치는 더 오르지 않는다. */
export function maxedShare(s: GameState, k: AttrKey): number {
  const { F, sh, norm } = spreadShares(s, k, true);
  let lost = 0;
  for (const [i, f] of Object.entries(F)) if ((s.sub[i] ?? 0) >= 99) lost += f * sh[i]!;
  return norm ? lost / norm : 0;
}

/** 성장 v를 나눠 받은 뒤의 세부 능력치(0.1 단위로 반올림). */
function spreadSubs(s: GameState, k: AttrKey, v: number): Record<string, number> {
  const { F, sh, norm } = spreadShares(s, k, v > 0);
  const out: Record<string, number> = {};
  for (const i in F) out[i] = clamp(Math.round((s.sub[i]! + (v * sh[i]!) / norm) * 10) / 10, 1, 99);
  return out;
}
export function spreadAttr(s: GameState, k: AttrKey, v: number) {
  Object.assign(s.sub, spreadSubs(s, k, v));
  syncFace(s);
}
/** T-11-1022 성장 v를 더하면 무엇이 오르는지(상태를 바꾸지 않는다). 너무 작으면 0.1 단위 반올림에서 모두 사라진다.
 * any: 세부 능력치가 하나라도 오름, face: 대표 능력치까지 0.1 이상 오름. */
export function spreadPreview(
  s: GameState,
  k: AttrKey,
  v: number,
): { any: boolean; face: boolean } {
  const next = spreadSubs(s, k, v);
  return {
    any: Object.keys(next).some((i) => next[i]! > s.sub[i]!),
    face: faceValue(faceOf(s)[k]!, next) > faceValue(faceOf(s)[k]!, s.sub),
  };
}

/**
 * T-10-096 키·몸무게가 세부 능력치에 주는 약한 보정 — [키 10cm당, BMI 1당]. 포지션 기본 체격(BODY_DEFAULT)과의
 * 차이로 계산하고, 한 능력치에 ±3을 넘지 않는다. 큰 키는 헤딩·점프·힘·다이빙에, 작은 키는 가속·민첩·질주에 유리하다.
 * initSubs가 이 보정을 넣은 뒤 역할 OVR을 목표값으로 다시 맞추므로 시작 OVR은 체격과 무관하다 — 분포만 바뀐다.
 */
const BODY_MOD: Record<string, [number, number]> = {
  hea: [1.5, 0],
  jmp: [1, -0.2],
  str: [1, 0.6],
  agg: [0, 0.2],
  spr: [-0.8, -0.4],
  acc: [-1, -0.4],
  agi: [-1.2, -0.3],
  bal: [-0.8, 0.3],
  stm: [0, -0.5],
  div: [1.2, -0.2],
  han: [0.6, 0],
  ref: [-0.6, -0.2],
  rea: [-0.4, 0],
};
const BODY_MOD_MAX = 3;
/** 체격 보정(세부 능력치 키 → 보정값, 0.1 단위). 체격이 없으면 빈 객체. */
export function bodyMods(s: Pick<GameState, 'pos' | 'body'>): Record<string, number> {
  if (!s.body) return {};
  const d = BODY_DEFAULT[s.pos];
  const dh = (s.body.h - d.h) / 10,
    db = bmiOf(s.body) - bmiOf(d);
  const out: Record<string, number> = {};
  for (const [k, [ph, pb]] of Object.entries(BODY_MOD)) {
    const v = clamp(Math.round((ph * dh + pb * db) * 10) / 10, -BODY_MOD_MAX, BODY_MOD_MAX);
    if (v) out[k] = v;
  }
  return out;
}

export function initSubs(s: GameState, base: Record<AttrKey, number>, targetOvr?: number) {
  const role = mainRole(s);
  const W = ROLES[role]!;
  const F = faceOf(s);
  const GW = GROUP_W[role]!;
  const core = ATTR_KEYS.reduce((t, g) => t + base[g] * GW[g], 0);
  s.sub = {};
  for (const k of SUB_KEYS) {
    const g = groupOfSub(F, k);
    if (!g) {
      s.sub[k] = clamp((s.pos === 'GK' ? 28 : GK_SUBS.includes(k) ? 12 : 30) + ri(-5, 5), 5, 60);
      continue;
    }
    const gv = base[g];
    const w = W[k] ?? 0;
    const a = Math.min(0.6, w * 4);
    const v =
      Math.max(gv, gv + a * (core - gv)) + (w ? Math.round((w * 100 - 5) * 0.25) : -1) + ri(-4, 4);
    s.sub[k] = clamp(v, 10, 80);
  }
  for (const [k, v] of Object.entries(bodyMods(s))) s.sub[k] = clamp(s.sub[k]! + v, 5, 99);
  if (targetOvr !== undefined) {
    const d = targetOvr - ovrRole(s, role);
    for (const k in W) s.sub[k] = clamp(Math.round((s.sub[k]! + d) * 10) / 10, 5, 99);
  }
  syncFace(s);
}
export function legacyOvr(pos: Pos, a: Record<AttrKey, number>): number {
  const w = POS[pos].w;
  return ATTR_KEYS.reduce((t, k) => t + a[k] * (w[k] ?? 0), 0);
}
