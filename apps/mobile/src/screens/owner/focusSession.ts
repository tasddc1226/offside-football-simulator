// T-11-1001 집중 훈련 진행(화면 없이 도는 부분). 판정은 서버 응답만 쓰고, 여기서는 순서 · 박자 · 다시 보내기만 맡는다.
// - 치기: 망치를 들고(기다림) → 응답 → 내려치기 → 결과. 응답이 늦으면 망치를 든 채로 기다린다.
// - 응답을 받지 못한 시도는 같은 내용 · 같은 멱등 키로 다시 보낸다. 서버가 이미 판정했으면 그 결과가 그대로 온다.
// - 창을 닫으면 다음 시도를 보내지 않는다. 이미 보낸 시도의 결과는 그 카드에 반영한다.
import type {
  EnhanceStateResponse,
  FocusStartBody,
  FocusState,
  FocusStopBody,
  FocusStopResponse,
  FocusTryBody,
  FocusTryResponse,
} from '@offside/contracts';
import type { FocusCoach, FocusKind } from '@offside/contracts/focus-training';
import { enhanceValue } from '@offside/contracts/card-enhance';
import {
  focusErrorText,
  focusNextOf,
  focusResultText,
  focusStartBody,
  focusTryBody,
} from '@offside/app-core/focusTraining';
import { enhanceTitleText } from '@offside/app-core/cardEnhance';
import { fmtValue } from '@offside/app-core/format';
import { focusTrainingText as L } from '@offside/app-core/i18n/ko/focusTraining';
import type { ForgeHandle } from '../../components/forge/ForgeScene';
import { DROP_MS } from '../../components/forge/motion';
import type { ForgeSfx } from '../../platform/sfx';

type Reply<T> =
  | { ok: true; data: T }
  | { ok: false; error: { reason?: string | undefined; message?: string; retryable?: boolean } };

/** 박자(ms). 드는 시간 · 결과 뒤 쉬는 시간 · 이어 칠 때 한 번의 길이. */
export const BEAT = {
  normal: { wind: 200, free: 330, gap: 1000 },
  zone: { wind: 170, free: 260, gap: 600 },
  fast: { wind: 130, free: 200, gap: 420 },
} as const;
const RETRY_MS = [700, 1800];
/** 훈련이 끝난 뒤 이만큼은 다음 치기를 받지 않는다(연타로 새 훈련이 시작되지 않게). */
const END_MS = 450;

export type Said = { kind: FocusKind | 'info'; text: string; gain: string };
export type FocusView = {
  focus: FocusState;
  balance: number;
  coach: FocusCoach;
  /** 치는 중이거나 멈추는 중. */
  busy: boolean;
  auto: boolean;
  autoStopping: boolean;
  said: Said;
  /** 바로 앞 훈련이 어떻게 끝났는지. */
  last: string;
  error: string | null;
};
export type FocusDeps = {
  start: (body: FocusStartBody, key: string) => Promise<Reply<FocusTryResponse>>;
  again: (body: FocusTryBody, key: string) => Promise<Reply<FocusTryResponse>>;
  stop: (body: FocusStopBody) => Promise<Reply<FocusStopResponse>>;
  fetch: () => Promise<Reply<EnhanceStateResponse>>;
  scene: () => ForgeHandle | null;
  newKey: () => string;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  sound: (id: ForgeSfx) => void;
  buzz: (kind: FocusKind) => void;
  /** 시도 계측(판정이 끝난 시도마다 한 번). miss는 치기 전 횟수. */
  track: (o: FocusTryResponse, miss: number, auto: boolean) => void;
  toast: (text: string) => void;
  onView: (v: FocusView) => void;
  /** 그 카드의 새 단계(창을 닫은 뒤에 와도 부른다). */
  onLevel: (level: number) => void;
  /** 다시 조회했더니 새 방식이 꺼져 있다. */
  onLeave: (info: EnhanceStateResponse) => void;
};

const gainText = (from: number, to: number) => {
  const d = enhanceValue(to) - enhanceValue(from);
  return d ? `${d > 0 ? '+' : '-'}${fmtValue(Math.abs(d))}` : '';
};
export const inZone = (f: FocusState) => f.card.zone > 0 && f.card.sureLeft !== null;

type Pending =
  | { step: 'start'; body: FocusStartBody; key: string }
  | { step: 'try'; body: FocusTryBody; key: string };

export type FocusSession = ReturnType<typeof createFocusSession>;
export function createFocusSession(
  first: { focus: FocusState; balance: number; coach: FocusCoach; blocked: boolean },
  d: FocusDeps,
) {
  let alive = true;
  let held = false;
  /** 치는 도중 누른 멈추기. 그 결과가 나온 뒤 멈춘다. */
  let stopAsked = false;
  let pending: Pending | null = null;
  const told = new Set<string>();
  let zoneSeq = 0;
  /** 치기 · 멈추기를 시작한 횟수. 그 전에 보낸 조회가 늦게 오면 버린다. */
  let moves = 0;
  let view: FocusView = {
    focus: first.focus,
    balance: first.balance,
    coach: first.focus.run?.coach ?? first.coach,
    busy: false,
    auto: false,
    autoStopping: false,
    said: { kind: 'info', text: first.focus.run ? L.resumed : L.tapCard, gain: '' },
    last: '',
    error: null,
  };
  const set = (p: Partial<FocusView>) => {
    view = { ...view, ...p };
    if (alive) d.onView(view);
  };
  /** 지금 칠 수 있는가(자금 · 최고 단계 · 쉬는 중 · 판매 등록). */
  const ready = () => {
    const next = focusNextOf(view.focus, view.coach);
    return !first.blocked && view.focus.open && !!next && view.balance >= next.cost;
  };
  /** 새 칭호 알림. 훈련이 끝난 시도와 멈추기 응답에 실려 온다. 같은 칭호는 한 번만 알린다. */
  const titles = (list: readonly string[] | undefined) => {
    const fresh = (list ?? []).filter((t) => !told.has(t));
    fresh.forEach((t) => told.add(t));
    const text = enhanceTitleText(fresh);
    if (text) d.toast(text);
  };
  const zoneTo = (on: boolean, delay: number) => {
    const seq = ++zoneSeq;
    const go = () => {
      if (alive && seq === zoneSeq) d.scene()?.zone(on);
    };
    if (delay) void d.sleep(delay).then(go);
    else go();
  };

  async function reload(): Promise<void> {
    const at = moves;
    const r = await d.fetch();
    if (!alive || !r.ok || at !== moves) return;
    pending = null;
    d.onLevel(r.data.card.level);
    const focus = r.data.focus;
    if (!focus) return d.onLeave(r.data);
    const resumed = !!focus.run && focus.run.id !== view.focus.run?.id;
    set({
      focus,
      balance: r.data.balance,
      coach: focus.run?.coach ?? view.coach,
      ...(resumed ? { said: { kind: 'info' as const, text: L.resumed, gain: '' } } : {}),
    });
    d.scene()?.level(focus.card.level);
    zoneTo(inZone(focus), 0);
  }

  /** 시도 하나를 보낸다. 응답이 끊기면 같은 키로 몇 번 더 보내고, 그래도 안 되면 다음 치기 때 그대로 다시 보낸다. */
  async function send(): Promise<Reply<FocusTryResponse> | null> {
    if (!pending) {
      const key = d.newKey();
      const again = focusTryBody(view.focus);
      const start = again ? null : focusStartBody(view.focus, view.coach);
      if (again) pending = { step: 'try', body: again, key };
      else if (start) pending = { step: 'start', body: start, key };
      else return null;
    }
    const p = pending;
    for (let i = 0; ; i++) {
      const r = await (p.step === 'try' ? d.again(p.body, p.key) : d.start(p.body, p.key));
      if (r.ok || !r.error.retryable) {
        pending = null;
        return r;
      }
      const wait = RETRY_MS[i];
      if (!alive || wait === undefined) return r;
      await d.sleep(wait);
    }
  }

  /** 한 번 치기. 이어 갈 수 있으면 응답을, 못 쳤거나 창이 닫혔으면 null을 돌려준다. */
  async function hit(fast: boolean) {
    const t0 = d.now();
    const before = view.focus.card;
    const wasZone = inZone(view.focus);
    const beat = fast ? BEAT.fast : wasZone ? BEAT.zone : BEAT.normal;
    d.scene()?.lift(beat.wind - DROP_MS);
    d.sound('forge-lift');
    const [r] = await Promise.all([send(), d.sleep(beat.wind - DROP_MS)]);
    if (r?.ok) {
      d.onLevel(r.data.focus.card.level);
      d.track(r.data, before.miss, view.auto);
    }
    if (!alive) return null;
    if (!r?.ok) {
      d.scene()?.lower();
      if (r) {
        const e = focusErrorText(r.error);
        set({ error: e.text });
        if (e.reload) await reload();
      }
      return null;
    }
    const o = r.data;
    d.scene()?.prepare(o.to);
    d.scene()?.drop();
    await d.sleep(DROP_MS);
    if (!alive) return null;
    set({
      focus: o.focus,
      balance: o.balance,
      error: null,
      said: { kind: o.kind, text: focusResultText(o), gain: gainText(o.from, o.to) },
      last:
        o.end === 'down'
          ? L.endDown
          : o.end === 'tries'
            ? L.endTries({ max: 10 })
            : o.end === 'max'
              ? L.endMax
              : '',
    });
    d.scene()?.impact({ kind: o.kind, from: o.from, to: o.to, over: !!o.end });
    d.sound(o.kind === 'down' ? (o.end ? 'forge-down' : 'forge-nick') : `forge-${o.kind}`);
    d.buzz(o.kind);
    const on = inZone(o.focus);
    if (on && !wasZone) d.sound('forge-zone');
    zoneTo(on, on || !wasZone ? 0 : 520);
    titles(o.titles);
    await d.sleep(beat.free);
    return alive ? { o, rest: Math.max(0, beat.gap - (d.now() - t0)) } : null;
  }

  async function stopRun(): Promise<void> {
    const run = view.focus.run;
    if (!run) return;
    let r = await d.stop({ runId: run.id });
    if (!r.ok && r.error.retryable) {
      await d.sleep(RETRY_MS[0]!);
      r = await d.stop({ runId: run.id });
    }
    if (r.ok) {
      // 응답을 못 받은 시도가 남아 있어도 훈련은 닫혔다. 멈춤 응답이 지금 상태다.
      pending = null;
      d.onLevel(r.data.focus.card.level);
    }
    if (!alive) return;
    if (!r.ok) {
      const e = focusErrorText(r.error);
      set({ error: r.error.retryable ? L.stopFail : e.text });
      if (e.reload) await reload();
      return;
    }
    // 그 사이 24시간이 지나 이미 닫힌 훈련이어도 서버가 준 지금 단계를 그대로 쓴다.
    const lv = r.data.focus.card.level;
    const up = lv > run.start;
    set({
      focus: r.data.focus,
      balance: r.data.balance,
      error: null,
      last: L.endStop,
      said: up
        ? { kind: 'up', text: L.fixedAt({ lv }), gain: gainText(run.start, lv) }
        : { kind: 'info', text: L.stopped, gain: '' },
    });
    titles(r.data.titles);
    d.scene()?.level(lv);
    zoneTo(inZone(r.data.focus), 0);
  }

  return {
    get view() {
      return view;
    },
    ready,
    reload: async () => {
      if (!view.busy) await reload();
    },
    /** 누르기 시작. 누르고 있는 동안 이어서 친다. */
    async press(hold = true): Promise<void> {
      held = hold;
      if (view.busy || !ready()) return;
      stopAsked = false;
      moves++;
      set({ busy: true, error: null });
      try {
        for (;;) {
          const h = await hit(false);
          if (!h) break;
          if (h.o.end) {
            await d.sleep(END_MS);
            break;
          }
          if (!held) break;
          await d.sleep(h.rest);
          if (!alive || !held || !ready()) break;
        }
        if (stopAsked && alive) await stopRun();
      } finally {
        held = false;
        set({ busy: false });
      }
    },
    release() {
      held = false;
    },
    async stop(): Promise<void> {
      if (view.auto) return set({ autoStopping: true });
      if (!view.focus.run) return;
      if (view.busy) {
        held = false;
        stopAsked = true;
        return;
      }
      moves++;
      set({ busy: true, error: null });
      try {
        await stopRun();
      } finally {
        set({ busy: false });
      }
    },
    /** 자동: 훈련 한 번을 이어서 친다. want만큼 오르면 멈춘다(null이면 끝날 때까지). */
    async autoRun(want: number | null, fast: boolean): Promise<void> {
      if (view.busy || !ready()) return;
      moves++;
      // 이어 치던 훈련이면 지금 단계부터 센다.
      const base = view.focus.card.level;
      set({ busy: true, auto: true, autoStopping: false, error: null });
      try {
        for (;;) {
          const h = await hit(fast);
          if (!h || h.o.end || view.autoStopping) break;
          const run = view.focus.run;
          if (!run) break;
          if (want !== null && run.level - base >= want) {
            await stopRun();
            break;
          }
          if (!ready()) break;
          await d.sleep(h.rest);
          if (!alive || view.autoStopping) break;
        }
      } finally {
        set({ busy: false, auto: false, autoStopping: false });
      }
    },
    async pick(coach: FocusCoach): Promise<void> {
      if (view.busy || view.focus.run) return;
      set({ coach });
      // 앞 시도의 응답을 못 받은 채 코치를 바꾸면, 그 시도가 이미 판정됐는지 먼저 확인한다.
      if (!pending) return;
      set({ busy: true });
      try {
        await reload();
      } finally {
        set({ busy: false });
      }
    },
    close() {
      alive = false;
      held = false;
    },
  };
}
