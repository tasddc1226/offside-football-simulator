// ───────── T-11-1004 완주 도장 ─────────
// 로그인한 구단주가 35세 이상까지 키우고 은퇴한 선수마다 도장 1개, need개를 모으면 S(90 이상) 확정이 붙은 프리미엄 스카우트권 1장을
// 받는다(월요일 0시 KST부터 한 주에 weekCap장). 밸런스 completionStampNeed가 0이면 꺼짐이다. 서버만 세고, 게임 엔진은 읽지 않는다.
// 이 파일은 import가 없다 — 측정 스크립트(tooling/scripts/completion-stamp-report.mjs)가 그대로 읽는다.

/** 실험 이름. 절반 나누기 해시에 섞어 다른 실험(retire_next_v1 등)의 군과 겹쳐 치우치지 않게 한다. */
export const STAMP_EXP_ID = 'completion_stamp_v1';

export const COMPLETION_STAMP = {
  /** 이 나이부터 완주다(시즌 게이지 · 시즌 패스와 같은 기준). */
  minAge: 35,
  /** 서버에 저장된 시즌이 이만큼 있어야 완주다(서로 다른 나이로 센다). 연속이 아니어도 되고 중간이 비어도 된다. */
  minSeasons: 14,
  /** 이 서비스 시즌부터 시작한 커리어만 센다. */
  fromSeason: 3,
  /** 도장으로 받은 확정 후보의 잠재력 하한(S 등급 전체). 천장 확정의 하한과 다르다. */
  sureFloor: 90,
  /** 나중에 연 절반에게 밀린 확정권을 한 번 줄 때의 상한. */
  releaseMax: 2,
} as const;

export type StampGroup = 'treatment' | 'control';
export type StampRules = {
  /** 필요한 도장 수. 0이면 꺼짐. */
  need: number;
  weekCap: number;
  /** 화면과 보상을 여는 비율(0.5 = 절반, 1 = 모두). */
  share: number;
};

/** 계정으로 고정한 0~9999 칸(FNV-1a 뒤 murmur3 fmix32). */
export function stampBucket(profileId: string): number {
  let h = 0x811c9dc5;
  for (const ch of `${STAMP_EXP_ID}:${profileId}`)
    h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) % 10_000;
}

/** 측정용 두 쪽. 여는 비율과 상관없이 고정이라 모두에게 연 뒤에도 같은 쪽으로 나눠 볼 수 있다. */
export const stampGroup = (profileId: string): StampGroup =>
  stampBucket(profileId) < 5_000 ? 'treatment' : 'control';

/** 이 계정에 화면과 보상을 여는가. 비율을 올리면 이미 열린 계정은 그대로 열려 있다. */
export const stampShown = (rules: StampRules, profileId: string): boolean =>
  rules.need > 0 && stampBucket(profileId) < Math.round(rules.share * 10_000);

/** 전체 밸런스 값에서 도장 규칙만. */
export const stampRules = (b: {
  completionStampNeed: number;
  completionStampWeekCap: number;
  completionStampShare: number;
}): StampRules => ({
  need: Math.round(b.completionStampNeed),
  weekCap: Math.round(b.completionStampWeekCap),
  share: b.completionStampShare,
});

/** 이 은퇴가 완주로 셀 수 있는 커리어인가(로그인 · 주간 상한 · 첫 은퇴는 서버 SQL이 본다). */
export const stampEligible = (c: {
  retireAge: number;
  serviceSeason: number | null;
  hidden: boolean;
  /** 서버에 저장된 시즌의 나이. */
  seasonAges: readonly number[];
}): boolean =>
  c.retireAge >= COMPLETION_STAMP.minAge &&
  c.serviceSeason !== null &&
  c.serviceSeason >= COMPLETION_STAMP.fromSeason &&
  !c.hidden &&
  new Set(c.seasonAges).size >= COMPLETION_STAMP.minSeasons;

/** 은퇴 응답에 싣는 결과. stamp = 1개 받음, grant = 다 모아 확정권 받음, capped = 이번 주에 이미 받음, guest = 로그인 전. */
export const STAMP_STATES = ['stamp', 'grant', 'capped', 'guest'] as const;
export type StampState = (typeof STAMP_STATES)[number];
export type StampResult = { state: StampState; have: number; need: number };
