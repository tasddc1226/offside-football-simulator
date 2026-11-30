// ───────── T-11-856 은퇴 화면 '다음 판'(기본 꺼짐, 웹·앱 공용) ─────────
// 실험군은 화면 아래 고정 줄에 '다음 선수' 버튼을 보고, 누르면 방금 은퇴한 선수의 조건(포지션 · 세부 포지션 · 주력)으로
// 후보 카드 단계를 바로 연다('다른 포지션으로'는 지금 만들기 단계). 대조군 · 실험 밖은 지금 화면 그대로다.
// 설계: docs/tracking/retire-next-run-and-daily-seed-design.md ①.
import {
  ATTR_KEYS,
  FOCUS_PICK,
  POS,
  type AttrKey,
  type DetailPos,
  type Pos,
} from '@offside/game/data';
import { expArm, type RetireArm } from './retireExperiment.js';

/** 실험 이름(배정 해시 · 계측 exp_id). 다음 실험은 이름을 바꿔 배정을 새로 섞는다. */
export const NEXT_RUN_EXP_ID = 'retire_next_v1';
/** 서버 밸런스 키(@offside/contracts/balance). 실험군 비율이자 대조군 비율(0이면 꺼짐, 최대 0.5). */
export const NEXT_RUN_EXP_KEY = 'nextRunExpShare';

/** 프로필 ID로 고정 배정한다(retireArm과 같은 규칙, 실험 이름만 다르다). ID가 없거나 비율이 0이면 실험 밖(null). */
export const nextRunArm = (
  profileId: string | null | undefined,
  share: number | null | undefined,
): RetireArm | null => expArm(NEXT_RUN_EXP_ID, profileId, share);

/** 서버 최신 밸런스의 실험 비율(못 받았으면 0 = 꺼짐). 커리어에 저장된 BAL이 아니라 latest를 읽는다. */
export const nextRunExpShare = (latest: { values: Record<string, unknown> }): number => {
  const v = latest.values[NEXT_RUN_EXP_KEY];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};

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
export type NextView = { arm: RetireArm; cid: string; order: 'first' | 'repeat' };

/**
 * retire_next_view(바닥 줄을 그림 · 대조군은 그렸을 자리, 커리어마다 한 번) · retire_next_click(실험군 버튼).
 * 노출이 나가기 전의 클릭은 보내지 않는다. 이름 · 선수명 · 커리어 ID는 보내지 않는다.
 */
export function createRetireNextMetrics(io: IO) {
  const seen = new Set<string>();
  let pending: NextView | null = null;
  let shown: RetireArm | null = null;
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
    shown = v.arm;
    if (seen.has(v.cid)) return;
    seen.add(v.cid);
    io.send('retire_next_view', {
      exp_id: NEXT_RUN_EXP_ID,
      arm: v.arm,
      goal_kind: 'none',
      retire_order: v.order,
    });
  }
  return {
    view(v: NextView) {
      safe(() => {
        pending = v;
        shown = null;
        clicked = new Set();
        flush();
      });
    },
    ready() {
      safe(flush);
    },
    click(arm: RetireArm, cta: NextCta) {
      safe(() => {
        if (shown !== arm || clicked.has(cta) || !io.allowed()) return;
        clicked.add(cta);
        io.send('retire_next_click', { exp_id: NEXT_RUN_EXP_ID, arm, cta });
      });
    },
    /** 은퇴 화면을 떠남. 보내지 못한 노출은 버린다. */
    end() {
      pending = null;
    },
  };
}
