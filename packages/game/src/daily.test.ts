import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { setLatestBalance } from './balance.js';
import { setLatestClubStrength } from './clubStrength.js';
import {
  armDailyFence,
  dailyCanonical,
  dailyStep,
  replayDaily,
  startDaily,
  type DailyJournal,
} from './daily.js';
import { ENGINE_REV } from './engine-rev.js';
import { legendScore } from './legend.js';
import { rivalName } from './rival-names.js';
import { getActiveRng, rnd, setRngFence, textPick } from './rng.js';
import { dailySpecOf, playDaily } from './__fixtures__/play-daily.js';

// 데일리 시드 챌린지 PR-0. 기기가 남긴 입력 저널만으로 서버가 같은 결과를 다시 만들 수 있는지 고정한다.
// 이 파일의 스냅샷은 데일리 판 결정성 골든이다 — 바뀌면 엔진 판(ENGINE_REV)을 올린다(engine-rev.ts).
// 대량 점검(1만 판)은 `pnpm --filter @offside/fulltime-sim daily-replay`.

const CAREERS = 24;
const digest = (x: string) => createHash('sha256').update(x).digest('hex').slice(0, 16);
const reset = () => {
  setLatestBalance(null);
  setLatestClubStrength(null);
  setRngFence(null);
};
afterEach(reset);

describe('데일리 판 기록 → 재현', () => {
  it(`고정 조건 ${CAREERS}판을 저널만으로 다시 돌리면 같은 상태가 나온다`, () => {
    const rows: string[] = [];
    for (let i = 0; i < CAREERS; i++) {
      const spec = dailySpecOf(i);
      const rec = playDaily(spec, 0x51ed + i * 31, { audit: true, reload: 0.05 });
      expect(rec.stray, rec.strayAt.join('\n')).toBe(0);
      expect(rec.mutated).toBe(0);
      const a = dailyCanonical(rec.run.s, rec.rng);
      const rep = replayDaily(spec, JSON.parse(JSON.stringify(rec.run.j)) as DailyJournal);
      expect(rep.ok).toBe(true);
      if (!rep.ok) continue;
      expect(dailyCanonical(rep.s, rep.rng)).toBe(a);
      const s = rep.s;
      rows.push(
        `${i} ${s.pos} age${s.age} seasons${s.career.length} ops${rec.run.j.ops.length} score${legendScore(s)} ${digest(a)}`,
      );
    }
    expect(rows).toMatchSnapshot();
  });

  it('기록 중 · 재현 때 서버의 최신 밸런스 · 구단 전력표가 바뀌어도 결과가 같다(고정 버전 모드)', () => {
    const spec = dailySpecOf(3);
    setLatestBalance({ version: 401, values: { potMean: 62 } });
    const rec = playDaily(spec, 77, {
      between: (r) => {
        if (r() < 0.05)
          setLatestBalance({ version: 402 + Math.floor(r() * 9), values: { potMean: 90 } });
      },
    });
    expect(rec.run.s.bal).toEqual(spec.bal);
    setLatestBalance({ version: 999, values: { potMean: 55, premiumSMult: 4 } });
    const rep = replayDaily(spec, rec.run.j);
    expect(rep.ok && dailyCanonical(rep.s, rep.rng)).toBe(dailyCanonical(rec.run.s, rec.rng));
  });

  it('같은 날 · 같은 입력이면 사람(커리어 ID · 이름)이 달라도 같은 결과다', () => {
    const spec = dailySpecOf(5);
    const rec = playDaily(spec, 91);
    const other: DailyJournal = {
      ...rec.run.j,
      cid: '11111111-2222-4333-8444-555555555555',
      number: rec.run.j.number,
    };
    const a = replayDaily(spec, rec.run.j);
    const b = replayDaily(spec, other);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(legendScore(b.s)).toBe(legendScore(a.s));
    expect({ ...b.s, cid: '' }.career).toEqual({ ...a.s, cid: '' }.career);
  });
});

describe('데일리 판 검증 실패', () => {
  it('엔진 판이 다르면 재현하지 않는다', () => {
    const spec = dailySpecOf(1);
    const rec = playDaily(spec, 5);
    expect(replayDaily(spec, { ...rec.run.j, rev: ENGINE_REV + 1 })).toMatchObject({
      ok: false,
      error: 'rev',
    });
    expect(() =>
      startDaily({ ...spec, rev: ENGINE_REV + 1 }, { name: 'X', number: 1, cid: rec.run.j.cid }),
    ).toThrow();
  });

  it('다른 날 조건이면 재현하지 않는다', () => {
    const rec = playDaily(dailySpecOf(1), 5);
    expect(replayDaily(dailySpecOf(2), rec.run.j)).toMatchObject({ ok: false, error: 'spec' });
  });

  it('저널을 고치면 그 자리에서 멈추거나 결과가 달라진다', () => {
    const spec = dailySpecOf(2);
    const rec = playDaily(spec, 9);
    const ops = rec.run.j.ops.slice();
    const at = ops.findIndex((o) => o.t === 'opt');
    ops[at] = { t: 'opt', i: 99, k: 'offer' };
    const bad = replayDaily(spec, { ...rec.run.j, ops });
    expect(bad).toMatchObject({ ok: false, at });

    const evAt = rec.run.j.ops.findIndex((o) => o.t === 'ev' && o.c > 0);
    if (evAt >= 0) {
      const ops2 = rec.run.j.ops.slice();
      ops2[evAt] = { ...(ops2[evAt] as { t: 'ev'; id: string; c: number }), c: 0 };
      const r = replayDaily(spec, { ...rec.run.j, ops: ops2 });
      expect(r.ok && dailyCanonical(r.s, r.rng)).not.toBe(dailyCanonical(rec.run.s, rec.rng));
    }
  });
});

describe('저널 밖 난수', () => {
  it('감시를 걸면 입력 밖의 게임 RNG 소비를 잡고, 입력 안은 잡지 않는다', () => {
    const run = startDaily(dailySpecOf(0), {
      name: 'F',
      number: 9,
      cid: '00000000-0000-4000-8000-000000000001',
    });
    let stray = 0;
    const disarm = armDailyFence(() => stray++);
    dailyStep(run, { t: 'phase', tr: 'rest' });
    expect(stray).toBe(0);
    rnd();
    expect(stray).toBe(1);
    disarm();
    rnd();
    expect(stray).toBe(1);
  });

  it('데일리 판의 화면 문구 고르기(라이벌 이름 · 전지훈련지)는 게임 RNG를 쓰지 않고 몇 번 그려도 같다', () => {
    const run = startDaily(dailySpecOf(0), {
      name: 'F',
      number: 9,
      cid: '00000000-0000-4000-8000-000000000002',
    });
    const s = run.s;
    const before = getActiveRng().getState().seed;
    const list = ['a', 'b', 'c', 'd'];
    const first = textPick(s, 'camp', list);
    expect(textPick(s, 'camp', list)).toBe(first);
    const name = rivalName(s);
    delete s.flags.rivalName;
    expect(rivalName(s)).toBe(name);
    expect(getActiveRng().getState().seed).toBe(before);
  });
});
