import { setStorage } from '@offside/game/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Attendance } from '@offside/contracts';
import { funnelParams, ovrGroupBucket, signupDaysBucket, teamDoneContext } from './funnelEvents';
import { onboardLikely } from './onboardSlot.js';
import {
  closeOnboard,
  markOnboardOld,
  noteOnboardView,
  onboardBeforeTeam,
  onboardView,
  readOnboardLocal,
  retireProgress,
  ONBOARD_KEY,
  ONBOARD_RETIRE_AGE,
} from './onboarding';
import { claimHomePopup, homePopupDailyCap, resetHomePopup } from './homePopup';

const T0 = Date.parse('2026-12-01T00:00:00.000Z');
const H = 3_600_000;
const att = (onboarding?: Attendance['onboarding']) =>
  ({
    kind: 'owner',
    att: { today: '2026-12-01', checkedIn: false, stamps: 0, streak: 0, bestStreak: 0, onboarding },
  }) as const;
const until = new Date(T0 + 72 * H).toISOString();

describe('T-11-864b 첫 3일 안내 카드', () => {
  let m: Map<string, string>;
  beforeEach(() => {
    m = new Map();
    setStorage({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) });
  });

  it('가입 3일이 지난 구단주로 확인된 기기는 옛 기기로 적혀, 비로그인이 되어도 카드가 없다(닫기는 그대로)', () => {
    readOnboardLocal(false, new Date(T0).toISOString());
    closeOnboard();
    markOnboardOld();
    const local = readOnboardLocal(false, new Date(T0 + H).toISOString());
    expect(local).toEqual({ v: 1, seen: 'old', closed: true });
    expect(onboardView({ kind: 'guest' }, { v: 1, seen: 'old' }, false, true, T0 + H)).toBeNull();
  });

  it('구단주는 서버 단계를 따르고 다음 단계 · 남은 날을 정한다', () => {
    const v = onboardView(
      att({ until, retire: true, team: false, ranked: false }),
      null,
      false,
      true,
      T0,
    );
    expect(v).toEqual({
      steps: [
        { id: 'retire', done: true },
        { id: 'team', done: false },
        { id: 'ranked', done: false },
      ],
      next: 'team',
      doneN: 1,
      daysLeft: 3,
      until: Date.parse(until),
    });
    // 기기 은퇴 기록이 있으면 은퇴 단계는 끝난 것으로 본다(업로드가 늦어도).
    expect(
      onboardView(att({ until, retire: false, team: false, ranked: false }), null, true, true, T0)
        ?.next,
    ).toBe('team');
    const all = onboardView(
      att({ until, retire: true, team: true, ranked: true }),
      null,
      false,
      true,
      T0 + 71 * H,
    );
    expect(all).toMatchObject({ next: null, doneN: 3, daysLeft: 1 });
  });

  it('서버가 onboarding을 빼면(3일 지남 · 밸런스 끔) · 응답이 없으면 · 밸런스가 꺼지면 · 닫으면 보이지 않는다', () => {
    expect(onboardView(att(undefined), null, false, true, T0)).toBeNull();
    expect(onboardView(null, null, false, true, T0)).toBeNull();
    const ob = att({ until, retire: false, team: false, ranked: false });
    expect(onboardView(ob, null, false, false, T0)).toBeNull();
    expect(onboardView(ob, null, false, true, T0 + 72 * H)).toBeNull();
    expect(onboardView(ob, { v: 1, seen: 'old', closed: true }, false, true, T0)).toBeNull();
  });

  it('비로그인 기기는 처음 본 때부터 3일, 처음 볼 때 기록이 있던 기기는 보이지 않는다', () => {
    const seen = new Date(T0).toISOString();
    const local = readOnboardLocal(false, seen);
    expect(local).toEqual({ v: 1, seen });
    // 두 번째부터는 적힌 값을 그대로 읽는다.
    expect(readOnboardLocal(true)).toEqual(local);
    const g = { kind: 'guest' } as const;
    expect(onboardView(g, local, false, true, T0 + H)).toMatchObject({
      next: 'retire',
      doneN: 0,
      daysLeft: 3,
    });
    expect(onboardView(g, local, true, true, T0 + H)).toMatchObject({ next: 'team', doneN: 1 });
    expect(onboardView(g, local, false, true, T0 + 72 * H)).toBeNull();
    m.clear();
    expect(readOnboardLocal(true)).toEqual({ v: 1, seen: 'old' });
    expect(onboardView(g, { v: 1, seen: 'old' }, false, true, T0)).toBeNull();
  });

  it('닫으면 기기에 남는다', () => {
    readOnboardLocal(false, new Date(T0).toISOString());
    closeOnboard();
    expect(JSON.parse(m.get(ONBOARD_KEY)!)).toMatchObject({ closed: true });
    expect(readOnboardLocal(false).closed).toBe(true);
  });

  it('GA4: 안내 이벤트 · 팀 생성 가입 경과 · 랭크 경기 OVR 구간', () => {
    expect(funnelParams({ kind: 'onboard', action: 'view', doneN: 1 })).toEqual({
      name: 'onboard_view',
      params: { done_n: '1' },
      once: 'onboard_view',
    });
    expect(funnelParams({ kind: 'onboard', action: 'click', step: 'team' })).toEqual({
      name: 'onboard_click',
      params: { step: 'team' },
    });
    expect(funnelParams({ kind: 'onboard', action: 'click', step: 'x' as never })).toBeNull();
    expect(funnelParams({ kind: 'onboard', action: 'close', doneN: 9 })?.params).toEqual({
      done_n: '3',
    });
    expect(funnelParams({ kind: 'onboard', action: 'done' })).toMatchObject({
      name: 'onboard_done',
      once: 'onboard_done',
    });

    expect(teamDoneContext(null, '2026-11-25T00:00:00.000Z', T0)).toEqual({
      signupDays: 6,
      firstTeam: true,
    });
    expect(teamDoneContext('옛 팀', null, T0)).toEqual({ firstTeam: false });
    expect(teamDoneContext(undefined, undefined, T0)).toEqual({});
    expect(
      funnelParams({ kind: 'team_done', starters: 11, signupDays: 6, firstTeam: true }),
    ).toEqual({
      name: 'team_create_done',
      params: { starters: '11', signup_days: '4_7', first_team: '1' },
    });
    expect(funnelParams({ kind: 'team_done', starters: 11 })?.params).toEqual({ starters: '11' });
    expect([0, 1, 3, 7, 30, 31, -1].map(signupDaysBucket)).toEqual([
      '0',
      '1',
      '2_3',
      '4_7',
      '8_30',
      '31_plus',
      'other',
    ]);

    expect([70, 89, 90, 94, 95, 99, 100, 120].map(ovrGroupBucket)).toEqual([
      'ovr0',
      'ovr0',
      'ovr90',
      'ovr90',
      'ovr95',
      'ovr95',
      'ovr100',
      'ovr100',
    ]);
    expect(funnelParams({ kind: 'rank_match', ovr: 88 })).toEqual({
      name: 'rank_match_start',
      params: { ovr_group: 'ovr0' },
    });
  });
});

describe('T-11-900 지금 할 1가지 · 첫날 팝업 정리', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    setStorage({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) });
  });
  it('첫 은퇴까지 진행: 끝낸 시즌 / 25세까지의 시즌(엔진의 최소 은퇴 나이와 같다)', async () => {
    const { MIN_RETIRE_AGE } = await import('@offside/game/season');
    expect(ONBOARD_RETIRE_AGE).toBe(MIN_RETIRE_AGE);
    expect(retireProgress({ age: 18, career: [] })).toEqual({ n: 0, total: 7 });
    expect(retireProgress({ age: 21, career: [{}, {}, {}] })).toEqual({ n: 3, total: 7 });
    expect(retireProgress({ age: 27, career: Array(9).fill({}) })).toEqual({ n: 9, total: 9 });
    expect(retireProgress({ age: 30, retired: true, career: [] })).toBeNull();
    expect(retireProgress(null)).toBeNull();
  });

  it('안내 중이면 하루(KST) 홈 팝업 하나, 안내가 끝났으면 방문마다 하나', () => {
    const view = onboardView(
      att({ until, retire: true, team: false, ranked: false }),
      null,
      false,
      true,
      T0,
    );
    noteOnboardView(view);
    expect(onboardBeforeTeam()).toBe(true);
    resetHomePopup();
    expect(homePopupDailyCap(T0)).toBe(true);
    expect(claimHomePopup('attendance', T0)).toBe(true);
    // 같은 날 다음 방문(새로 연 앱)에는 띄우지 않는다.
    resetHomePopup();
    expect(claimHomePopup('partner', T0 + 3600_000)).toBe(false);
    // 다음 날은 다시 하나.
    resetHomePopup();
    expect(claimHomePopup('cup', T0 + 86_400_000)).toBe(true);
    // 안내가 끝나면(카드 없음) 원래 규칙.
    noteOnboardView(null);
    expect(onboardBeforeTeam()).toBe(false);
    resetHomePopup();
    expect(claimHomePopup('partner', T0 + 86_400_000 + 60_000)).toBe(true);
  });

  it('첫 팀을 만들었으면 제휴 팝업을 막지 않는다', () => {
    noteOnboardView(
      onboardView(att({ until, retire: true, team: true, ranked: false }), null, false, true, T0),
    );
    expect(onboardBeforeTeam()).toBe(false);
    noteOnboardView(null);
  });
});

describe('T-11-900 onboardLikely(홈 안내 카드 자리)', () => {
  const now = Date.parse('2026-12-10T00:00:00.000Z');
  const reader = (m: Record<string, string>) => ({ getItem: (k: string) => m[k] ?? null });
  it('지난 방문의 안내 끝 시각이 남았으면 true, 빈 값 · 지난 시각이면 false', () => {
    expect(onboardLikely(now, reader({ ft_onboard_until: String(now + 1000) }))).toBe(true);
    expect(onboardLikely(now, reader({ ft_onboard_until: '' }))).toBe(false);
    expect(onboardLikely(now, reader({ ft_onboard_until: String(now - 1) }))).toBe(false);
  });
  it('처음 온 기기는 세이브 · 명예의 전당이 없을 때만, 비로그인 기기는 3일 안 · 닫지 않았을 때만', () => {
    expect(onboardLikely(now, reader({}))).toBe(true);
    expect(onboardLikely(now, reader({ ft_save: '{}' }))).toBe(false);
    const seen = (d: string, closed = false) =>
      reader({ ft_onboard: JSON.stringify({ v: 1, seen: d, ...(closed ? { closed } : {}) }) });
    expect(onboardLikely(now, seen('2026-12-08T00:00:00.000Z'))).toBe(true);
    expect(onboardLikely(now, seen('2026-12-06T00:00:00.000Z'))).toBe(false);
    expect(onboardLikely(now, seen('2026-12-09T00:00:00.000Z', true))).toBe(false);
    expect(onboardLikely(now, seen('old'))).toBe(false);
    expect(onboardLikely(now, undefined)).toBe(false);
  });
});
