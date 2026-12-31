import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClubAchievementsResponse } from '@offside/contracts';
import {
  achCheckable,
  holdAchCheck,
  isAchDirty,
  markAchDirty,
  onAchDirty,
  touchesAchievements,
} from './achDirty.js';
import { absorbAch, achieveView, createAchNudge, type AchSeen } from './achNudge.js';
import { initialAppState } from './state.js';

function fakeStorage() {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
  return m;
}

/** 업적 응답 — pts: 업적 id별 지금 점수. */
function resp(pts: Record<string, number>, season = 1): ClubAchievementsResponse {
  const items = Object.entries(pts).map(([id, points]) => ({
    id,
    label: `${id} 업적`,
    done: points > 0,
    points,
    worth: 10,
  }));
  return {
    season,
    seasons: [],
    players: 1,
    groups: [{ id: 'g', category: 'player', stage: '0단계', title: 'g', items }],
    score: Object.values(pts).reduce((s, p) => s + p, 0),
    rank: null,
    ranked: 0,
  };
}
const seen = (pts: Record<string, number>, season = 1, unseen: string[] = []): AchSeen => ({
  season,
  pts,
  score: Object.values(pts).reduce((s, p) => s + p, 0),
  unseen,
});

describe('absorbAch', () => {
  it('같은 시즌이면 점수가 오른 업적만 새 업적이다(단계 업적은 오른 만큼)', () => {
    const { seen: s, nudge } = absorbAch(seen({ a: 10, b: 20 }), resp({ a: 10, b: 60, c: 10 }));
    expect(nudge?.fresh).toEqual([
      { id: 'b', label: 'b 업적', gained: 40 },
      { id: 'c', label: 'c 업적', gained: 10 },
    ]);
    expect(s.unseen).toEqual(['b', 'c']);
    expect(nudge?.from).toBeNull();
  });

  it('등급 경계를 넘으면 이전 등급을 함께 준다', () => {
    const { nudge } = absorbAch(seen({ a: 190 }), resp({ a: 190, b: 20 }));
    expect(nudge?.from?.id).toBe('rookie');
    expect(nudge?.grade.id).toBe('bronze');
    expect(nudge?.next?.id).toBe('silver');
  });

  it('바뀐 게 없으면 알리지 않고 보지 않은 업적은 남는다', () => {
    const { seen: s, nudge } = absorbAch(seen({ a: 10 }, 1, ['a']), resp({ a: 10 }));
    expect(nudge).toBeNull();
    expect(s.unseen).toEqual(['a']);
  });

  it('새 시즌은 처음부터 — 점수가 있는 업적이 모두 새 업적이다', () => {
    const { seen: s, nudge } = absorbAch(seen({ a: 500 }, 0, ['a']), resp({ a: 10 }, 1));
    expect(nudge?.fresh.map((f) => f.id)).toEqual(['a']);
    expect(s).toMatchObject({ season: 1, unseen: ['a'] });
  });

  it('본 기록이 없을 때 많이 쌓여 있으면 기준만 잡는다', () => {
    expect(absorbAch(null, resp({ a: 10, b: 10, c: 10, d: 10 })).nudge).toBeNull();
    expect(absorbAch(null, resp({ a: 10 })).nudge?.fresh).toHaveLength(1);
  });
});

describe('achieveView', () => {
  it('등급이 오르면 승급 제목, 아니면 개수 — 4개 넘으면 외 N개', () => {
    const up = absorbAch(seen({ a: 190 }), resp({ a: 190, b: 20 })).nudge!;
    expect(achieveView(up)).toMatchObject({
      title: '브론즈 등급이 됐어요',
      from: { id: 'rookie' },
      gained: 20,
      score: 210,
      next: '실버까지 290점',
    });
    const many = absorbAch(seen({}), resp({ a: 10, b: 10, c: 10, d: 10, e: 10 })).nudge!;
    const v = achieveView(many);
    expect(v.title).toBe('업적 5개를 달성했어요');
    expect(v.items).toHaveLength(4);
    expect(v.more).toBe(1);
    expect(v.reward).toBeNull();
  });

  it('T-11-357 새 업적이 이번에 더 받은 보상만 한 줄로 싣는다', () => {
    const withGot = (pts: Record<string, number>, got: Record<string, [number, number]>) => {
      const r = resp(pts);
      for (const i of r.groups[0]!.items) {
        const g = got[i.id];
        if (g) i.got = { boost: g[0], scout: g[1] };
      }
      return r;
    };
    // 골 업적은 3단계(강화권 1장)를 이미 봤고 이번에 4단계(강화권 1장 더)에 닿았다. 전설 업적은 스카우트권 1장.
    const first = absorbAch(seen({ goals: 30 }), withGot({ goals: 70 }, { goals: [1, 0] }));
    expect(first.nudge?.reward).toEqual({ boost: 1, scout: 0 });
    const next = absorbAch(
      first.seen,
      withGot({ goals: 150, legend: 150 }, { goals: [2, 0], legend: [0, 1] }),
    ).nudge!;
    expect(next.reward).toEqual({ boost: 1, scout: 1 });
    expect(achieveView(next).reward).toBe(
      '보상으로 잠재력 강화권 1장 · 프리미엄 스카우트권 1장을 받았어요',
    );
    // 보상 없는 업적만 오르면 보상 줄이 없다.
    expect(
      absorbAch(first.seen, withGot({ goals: 70, a: 10 }, { goals: [1, 0] })).nudge?.reward,
    ).toBeNull();
  });
});

describe('touchesAchievements', () => {
  it('업적이 바뀔 수 있는 쓰기만', () => {
    expect(touchesAchievements('/v1/owner-team')).toBe(true);
    expect(touchesAchievements('/v1/cards/abc/enhance')).toBe(true);
    // T-11-1001 집중 훈련(카드 강화의 새 방식)
    expect(touchesAchievements('/v1/cards/abc/focus/try')).toBe(true);
    expect(touchesAchievements('/v1/owner-team/matches')).toBe(true);
    expect(touchesAchievements('/v1/teams/abc/like')).toBe(true);
    expect(touchesAchievements('/v1/profile/nickname')).toBe(true);
    expect(touchesAchievements('/v1/teams/abc/views')).toBe(false);
    expect(touchesAchievements('/v1/board/posts')).toBe(false);
  });
});

describe('createAchNudge', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = fakeStorage();
  });
  afterEach(() => vi.unstubAllGlobals());

  function setup(r: ClubAchievementsResponse | 'forbidden', open = false) {
    const state = initialAppState();
    const shown: unknown[] = [];
    const fetch = vi.fn(async () =>
      r === 'forbidden'
        ? ({ ok: false, error: { code: 'FORBIDDEN', message: '', retryable: false } } as const)
        : ({ ok: true, data: r } as const),
    );
    const nudge = createAchNudge({
      state,
      fetch,
      sheetOpen: () => open,
      showSheet: (v) => void shown.push(v),
      closeSheet: () => {},
      openAchievements: () => {},
    });
    return { state, shown, fetch, nudge };
  }

  it('쓰기가 없었으면 묻지 않는다', async () => {
    const { fetch, nudge } = setup(resp({ a: 10 }));
    await nudge.check();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('쓰기 뒤 새 업적을 시트로 알리고 점을 단다 — 업적 탭을 열면 NEW를 주고 점을 지운다', async () => {
    store.set('ft_ach_seen', JSON.stringify(seen({ a: 10 })));
    const { state, shown, nudge } = setup(resp({ a: 10, b: 10 }));
    markAchDirty();
    await nudge.check();
    expect(shown).toHaveLength(1);
    expect(state.achNew).toBe(1);
    expect(isAchDirty()).toBe(false);
    expect([...nudge.viewed(resp({ a: 10, b: 10 }))]).toEqual(['b']);
    expect(state.achNew).toBe(0);
  });

  it('T-11-900 새 사용자 안내 중에는 시트 대신 토스트 한 줄로 알린다', async () => {
    store.set('ft_ach_seen', JSON.stringify(seen({ a: 10 })));
    store.set('ft_onboard_until', String(Date.now() + 86_400_000));
    const toasts: string[] = [];
    const state = initialAppState();
    const shown: unknown[] = [];
    const nudge = createAchNudge({
      state,
      fetch: async () => ({ ok: true, data: resp({ a: 10, b: 10 }) }) as const,
      sheetOpen: () => false,
      showSheet: (v) => void shown.push(v),
      closeSheet: () => {},
      openAchievements: () => {},
      toast: (t) => void toasts.push(t),
    });
    markAchDirty();
    await nudge.check();
    expect(shown).toHaveLength(0);
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toContain('업적 1개를 달성했어요');
    // 점(NEW)은 그대로 단다.
    expect(state.achNew).toBe(1);
  });

  it('은퇴가 아직 올라가지 않았거나 시트가 떠 있으면 미룬다', async () => {
    markAchDirty();
    store.set('ft_outbox', JSON.stringify([{ kind: 'retirement', careerId: 'x' }]));
    const a = setup(resp({ a: 10 }));
    await a.nudge.check();
    expect(a.fetch).not.toHaveBeenCalled();
    store.delete('ft_outbox');
    const b = setup(resp({ a: 10 }), true);
    await b.nudge.check();
    expect(b.fetch).not.toHaveBeenCalled();
    expect(isAchDirty()).toBe(true);
  });

  it('창이 열린 동안에는 확인을 미루고, 닫으면 한 번 다시 본다', async () => {
    store.set('ft_ach_seen', JSON.stringify(seen({ a: 10 })));
    const { shown, fetch, nudge } = setup(resp({ a: 10, b: 10 }));
    const notified = vi.fn();
    const off = onAchDirty(notified);
    const release = holdAchCheck();
    expect(achCheckable('team', 'lineup', false)).toBe(false);
    markAchDirty();
    markAchDirty();
    notified.mockClear();
    await nudge.check();
    expect(fetch).not.toHaveBeenCalled();
    expect(shown).toHaveLength(0);
    expect(isAchDirty()).toBe(true);

    release();
    release();
    off();
    expect(notified).toHaveBeenCalledTimes(1);
    expect(achCheckable('team', 'lineup', false)).toBe(true);
    await nudge.check();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(shown).toHaveLength(1);
    expect(isAchDirty()).toBe(false);
  });

  it('두 창이 겹치면 마지막 창이 닫힐 때 다시 본다', () => {
    const notified = vi.fn();
    const off = onAchDirty(notified);
    const a = holdAchCheck();
    const b = holdAchCheck();
    a();
    expect(notified).not.toHaveBeenCalled();
    b();
    off();
    expect(notified).toHaveBeenCalledTimes(1);
  });

  it('업적을 받는 사이 창이 열리면 표시를 남기고 창이 닫힌 뒤 알린다', async () => {
    store.set('ft_ach_seen', JSON.stringify(seen({ a: 10 })));
    let answer!: (v: { ok: true; data: ClubAchievementsResponse }) => void;
    const state = initialAppState();
    const shown: unknown[] = [];
    const nudge = createAchNudge({
      state,
      fetch: () => new Promise((resolve) => (answer = resolve)),
      sheetOpen: () => false,
      showSheet: (v) => void shown.push(v),
      closeSheet: () => {},
      openAchievements: () => {},
    });
    markAchDirty();
    const first = nudge.check();
    const release = holdAchCheck();
    answer({ ok: true, data: resp({ a: 10, b: 10 }) });
    await first;
    expect(shown).toHaveLength(0);
    expect(isAchDirty()).toBe(true);
    release();
    const second = nudge.check();
    answer({ ok: true, data: resp({ a: 10, b: 10 }) });
    await second;
    expect(shown).toHaveLength(1);
  });

  it('구단주가 아니면(403) 표시만 지운다', async () => {
    markAchDirty();
    const { shown, nudge } = setup('forbidden');
    await nudge.check();
    expect(shown).toHaveLength(0);
    expect(isAchDirty()).toBe(false);
  });

  it('지난 시즌 화면은 본 기록을 건드리지 않는다', () => {
    store.set('ft_ach_seen', JSON.stringify(seen({ a: 10 }, 1, ['a'])));
    const { state, nudge } = setup(resp({}));
    nudge.restore();
    expect(state.achNew).toBe(1);
    expect(nudge.viewed(resp({ z: 90 }, 0)).size).toBe(0);
    expect(state.achNew).toBe(1);
  });
});
