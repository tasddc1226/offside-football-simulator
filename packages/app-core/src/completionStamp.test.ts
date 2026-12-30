import { COMPLETION_STAMP, stampGroup } from '@offside/contracts/completion-stamp';
import { scoutPityAt, scoutPityOf } from '@offside/contracts/cup';
import { setLatestBalance } from '@offside/game/balance';
import { setStorage } from '@offside/game/storage';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  noteStampResult,
  stampCard,
  stampFairnessNote,
  stampNeedsAccount,
  stampSureNote,
} from './completionStamp';
// @ts-expect-error SEO 빌드 전용 평범한 ESM이라 타입 선언이 없다.
import { STAMP_GUIDE, STAMP_NUMBERS } from './i18n/publicStamp.mjs';
import { scoutItemsView, scoutUseFeedback } from './scoutItemsView';

const on = (share: number, need = 5) =>
  setLatestBalance({
    version: 9,
    values: { completionStampNeed: need, completionStampShare: share },
  });
const NOPITY = { used: 0, streak: 0, elites: 0 };

describe('완주 도장 화면 규칙', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    setStorage({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) });
  });
  afterEach(() => setLatestBalance(null));

  it('은퇴 응답에 결과가 있을 때만 그 커리어의 칸을 그린다', () => {
    on(1);
    noteStampResult('c1', undefined);
    noteStampResult('c1', { state: 'later', have: 1, need: 5 });
    expect(stampCard('c1')).toBeNull();
    noteStampResult('c1', { state: 'stamp', have: 3, need: 5 });
    expect(stampCard('c1')).toMatchObject({ have: 3, need: 5 });
    expect(stampCard('c1')!.text).toContain('2명');
    expect(stampCard('c2')).toBeNull();
    expect(stampCard('')).toBeNull();
    // 다음 커리어의 응답에 결과가 없어도 앞 커리어의 결과가 옮겨 붙지 않는다.
    noteStampResult('c2', undefined);
    expect(stampCard('c2')).toBeNull();
    for (const state of ['grant', 'capped', 'guest'] as const) {
      noteStampResult('c3', { state, have: 0, need: 5 });
      expect(stampCard('c3')!.text.length).toBeGreaterThan(5);
    }
    expect(stampCard('c3')!.state).toBe('guest');
    expect(stampCard('c3', true)).toBeNull();
    // 다른 선수를 다시 올려도 방금 은퇴한 선수의 칸이 남는다.
    expect(stampCard('c1', true)!.have).toBe(3);
    // 끄면 기기에 남은 결과가 있어도 칸이 없다(웹 · 앱 공통).
    on(1, 0);
    expect(stampCard('c3')).toBeNull();
  });

  it('후보 화면: 확정이 없으면 없음, 천장이 찬 장이면 천장이 먼저라고 알린다', () => {
    const { sure, elite } = scoutPityAt();
    expect(stampSureNote(0, 3, NOPITY)).toBeNull();
    const next = stampSureNote(1, 1, NOPITY);
    const pity = stampSureNote(1, 1, { used: sure - 1, streak: sure - 1, elites: 0 });
    const big = stampSureNote(1, 1, { used: elite - 1, streak: 0, elites: 0 });
    const none = stampSureNote(1, 0, NOPITY);
    expect(pity).toBe(big);
    expect(new Set([next, pity, none]).size).toBe(3);
    expect(scoutItemsView({ ok: true, data: { reroll: 0, stampSure: 2 } }).stampSure).toBe(2);
    expect(scoutUseFeedback({ scout: 0, scoutMode: 'sure', stampUsed: true })).not.toBe(
      scoutUseFeedback({ scout: 0, scoutMode: 'sure' }),
    );
  });

  it('확률과 공정성: 꺼짐이면 없음, 절반이면 열린 계정만, 모두에게 열면 모두에게', () => {
    const ids = Array.from({ length: 50 }, (_, i) => `prf_${i}`);
    const open = ids.find((id) => stampGroup(id) === 'treatment')!;
    const closed = ids.find((id) => stampGroup(id) === 'control')!;
    expect(stampFairnessNote(open)).toBeNull();
    expect(stampNeedsAccount()).toBe(false);
    on(0.5);
    expect(stampNeedsAccount()).toBe(true);
    expect(stampFairnessNote(open)).toContain('90 이상');
    expect(stampFairnessNote(closed)).toBeNull();
    expect(stampFairnessNote(null)).toBeNull();
    on(1);
    expect(stampNeedsAccount()).toBe(false);
    expect(stampFairnessNote(null)).toContain('도장 1개');
    on(1, 0);
    expect(stampFairnessNote(open)).toBeNull();
  });

  it('공개 가이드의 숫자는 규칙과 같다', () => {
    // 켤 때 한 줄만 바꾸는 스위치라 값은 고정하지 않는다. 도장 수와 주간 상한은 밸런스로 바꾼다.
    expect(typeof STAMP_GUIDE).toBe('boolean');
    expect(STAMP_NUMBERS).toMatchObject({
      age: COMPLETION_STAMP.minAge,
      season: COMPLETION_STAMP.fromSeason,
      s: COMPLETION_STAMP.sureFloor,
      pity: scoutPityOf(COMPLETION_STAMP.fromSeason).floor,
    });
  });
});
