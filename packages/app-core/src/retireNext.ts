// ───────── T-11-856 은퇴 화면 '다음 판'(웹·앱 공용) ─────────
// 두 번 이상 은퇴한 사람(계측 retire_order=repeat)은 화면 아래 고정 줄에 '다음 선수' 버튼을 보고, 누르면 방금 은퇴한
// 선수의 조건(포지션 · 세부 포지션 · 주력)으로 후보 카드 단계를 바로 연다('다른 포지션으로'는 지금 만들기 단계).
// 첫 은퇴 화면은 버튼이 없다. 실험(retire_next_v1, 50:50)은 T-11-996에서 끝냈다.
// 설계: docs/tracking/retire-next-run-and-daily-seed-design.md ①.
import {
  ATTR_KEYS,
  FOCUS_PICK,
  POS,
  type AttrKey,
  type DetailPos,
  type Pos,
} from '@offside/game/data';

/** 계측 exp_id. 실험 때의 retire_next_v1과 섞이지 않게 이름을 바꿨다. */
export const NEXT_RUN_EXP_ID = 'retire_next_repeat';
/** 계측 arm. 실험 때의 treatment · control 대신 하나만 보낸다(GA4에서는 이 값으로 가른다). */
export const NEXT_RUN_ARM = 'rollout';
/** 서버 밸런스 키(@offside/contracts/balance). 끄는 스위치로만 쓴다: 0이면 끔, 0보다 크면 켬. */
export const NEXT_RUN_EXP_KEY = 'nextRunExpShare';

/** 서버 최신 밸런스가 켜져 있는지(못 받았으면 꺼짐). 커리어에 저장된 BAL이 아니라 latest를 읽는다. */
export const nextRunOn = (latest: { values: Record<string, unknown> }): boolean => {
  const v = latest.values[NEXT_RUN_EXP_KEY];
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
};

export type RetireOrder = 'first' | 'repeat';
/** 이 기기 은퇴 기록 수(방금 은퇴한 선수 포함)로 첫 은퇴인지 가른다. 은퇴 화면 계측의 retire_order다. */
export const retireOrder = (retires: number): RetireOrder => (retires <= 1 ? 'first' : 'repeat');

/** '다음 선수' 버튼을 받는 사람: 켜져 있고 두 번째 은퇴부터. 팀 카드가 먼저인 화면에서는 고정 줄 대신 카드 안 버튼이다. */
export const nextRunEligible = (
  latest: { values: Record<string, unknown> },
  retires: number,
): boolean => nextRunOn(latest) && retireOrder(retires) === 'repeat';

export type SameDraft = { pos: Pos; dpos: DetailPos | null; focus: AttrKey[] };

/**
 * 방금 은퇴한 선수의 만들기 조건. 주력을 남기지 않은 옛 커리어거나 값이 깨졌으면 null(같은 조건 시작 없이 '다른 포지션으로'만).
 * 세부 포지션은 그대로 넘기고, 지금 고를 수 없는 시기면 만들기 규칙(draftCareerRules)이 거른다.
 */
export function sameDraftOf(g: {
  pos?: unknown;
  dpos?: unknown;
  focus?: unknown;
}): SameDraft | null {
  if (typeof g.pos !== 'string' || !Object.hasOwn(POS, g.pos)) return null;
  const f = g.focus;
  if (!Array.isArray(f) || f.length !== FOCUS_PICK) return null;
  if (
    !f.every((k) => (ATTR_KEYS as readonly unknown[]).includes(k)) ||
    new Set(f).size !== f.length
  )
    return null;
  return {
    pos: g.pos as Pos,
    dpos: typeof g.dpos === 'string' ? (g.dpos as DetailPos) : null,
    focus: [...(f as AttrKey[])],
  };
}

// ───────── 계측(웹 GA4 · 앱 Firebase 같은 이름) ─────────
export type NextCta = 'next' | 'same' | 'other_pos';
type IO = {
  /** 지금 보낼 수 있는지(동의 · 태그 · SDK 준비). 못 보낼 때의 노출은 들고 있다가 ready()에서 보낸다. */
  allowed: () => boolean;
  send: (name: string, params: Record<string, string>) => unknown;
};
export type NextView = { cid: string; order: RetireOrder };

/**
 * retire_next_view(바닥 줄을 그림 · 첫 은퇴는 그렸을 자리, 커리어마다 한 번) · retire_next_click(버튼).
 * 노출이 나가기 전의 클릭은 보내지 않는다. 이름 · 선수명 · 커리어 ID는 보내지 않는다.
 */
export function createRetireNextMetrics(io: IO) {
  const seen = new Set<string>();
  let pending: NextView | null = null;
  let shown = false;
  // 같은 노출에서 같은 버튼은 한 번만 센다(빠른 두 번 누름 · 시트를 다시 연 경우).
  let clicked = new Set<NextCta>();
  const safe = (fn: () => void) => {
    try {
      fn();
    } catch {
      /* optional */
    }
  };
  function flush() {
    const v = pending;
    if (!v || !io.allowed()) return;
    pending = null;
    shown = true;
    if (seen.has(v.cid)) return;
    seen.add(v.cid);
    io.send('retire_next_view', {
      exp_id: NEXT_RUN_EXP_ID,
      arm: NEXT_RUN_ARM,
      goal_kind: 'none',
      retire_order: v.order,
    });
  }
  return {
    view(v: NextView) {
      safe(() => {
        pending = v;
        shown = false;
        clicked = new Set();
        flush();
      });
    },
    ready() {
      safe(flush);
    },
    click(cta: NextCta) {
      safe(() => {
        if (!shown || clicked.has(cta) || !io.allowed()) return;
        clicked.add(cta);
        io.send('retire_next_click', { exp_id: NEXT_RUN_EXP_ID, arm: NEXT_RUN_ARM, cta });
      });
    },
    /** 은퇴 화면을 떠남. 보내지 못한 노출은 버린다. */
    end() {
      pending = null;
    },
  };
}
