import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { setLatestBalance } from './balance.js';
import { setLatestClubStrength } from './clubStrength.js';
import { applyBalance, BAL } from './balance.js';
import { applyClubNames } from './clubs.js';
import { CLUBS } from './data.js';
import { CLUB_STRENGTH } from './club-strength-data.js';
import { dailyPlayerOf, dailySpecFor } from './daily-player.js';
import { dailyPosOf } from './daily-pos.js';
import { eventById } from './events-data.js';
import {
  armDailyFence,
  DailyError,
  dailyCanonical,
  dailyStep,
  replayDaily,
  startDaily,
  type DailyJournal,
  type DailyOp,
} from './daily.js';
import { ENGINE_REV } from './engine-rev.js';
import { legendScore } from './legend.js';
import { rivalName } from './rival-names.js';
import { createRng, getActiveRng, rnd, setActiveRng, setRngFence, textPick } from './rng.js';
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

  it('시즌 3 커리어 규칙(큰 무대 장면 · 차출 협상 보장 · 노장 재계약)을 켠 날도 저널만으로 같은 상태가 나온다', () => {
    const rows = Array.from({ length: 8 }, (_, i) => {
      const spec = {
        ...dailySpecOf(i),
        bal: { v: 1, values: { bigMoments: 1, releaseTalk: 1, veteranRenewAge: 38 } },
      };
      const rec = playDaily(spec, 0x51ed + i * 31, { audit: true, reload: 0.05 });
      expect(rec.stray, rec.strayAt.join('\n')).toBe(0);
      const a = dailyCanonical(rec.run.s, rec.rng);
      const rep = replayDaily(spec, JSON.parse(JSON.stringify(rec.run.j)) as DailyJournal);
      expect(rep.ok && dailyCanonical(rep.s, rep.rng)).toBe(a);
      return `${i} ${rec.run.s.pos} score${legendScore(rec.run.s)} ${digest(a)}`;
    });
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

describe('화면이 낼 수 없는 입력 거절', () => {
  const who = (n: number) => ({
    name: 'V',
    number: 7,
    cid: `00000000-0000-4000-8000-00000000010${n}`,
  });
  const drawn = (spec = dailySpecOf(4)) => {
    const run = startDaily(spec, who(0));
    for (let k = 0; k < 40; k++) {
      const r = dailyStep(run, { t: 'phase', tr: 'rest' });
      if (r.t === 'phase' && r.r.ev) return { run, ev: r.r.ev };
      if (run.s.phase > 2) {
        dailyStep(run, { t: 'end' });
        dailyStep(run, { t: 'mkt' });
        dailyStep(run, { t: 'opt', i: 0, k: run.m!.options[0]!.kind, club: optClub(run) });
      }
    }
    throw new Error('no event');
  };
  const optClub = (run: ReturnType<typeof startDaily>) => {
    const o = run.m!.options[0]!;
    return o.kind === 'offer' ? o.clubId : undefined;
  };

  it('추첨되지 않은 이벤트를 고르거나, 고를 이벤트를 건너뛰면 거절하고 저널에 남기지 않는다', () => {
    const { run, ev } = drawn();
    const n = run.j.ops.length;
    const other = ev === 'injury' ? 'rival' : 'injury';
    expect(() => dailyStep(run, { t: 'ev', id: other, c: 0 })).toThrow(DailyError);
    expect(() => dailyStep(run, { t: 'phase', tr: 'rest' })).toThrow(DailyError);
    expect(() => dailyStep(run, { t: 'end' })).toThrow(DailyError);
    expect(run.j.ops.length).toBe(n);
    dailyStep(run, { t: 'ev', id: ev, c: 0 });
    expect(() => dailyStep(run, { t: 'ev', id: ev, c: 0 })).toThrow(DailyError);
  });

  it('판정값은 저널에서 받지 않는다: 탭 오차만 받고, 미니게임이 아닌 선택지의 오차는 거절한다', () => {
    const spec = dailySpecOf(2);
    const rec = playDaily(spec, 9);
    const at = rec.run.j.ops.findIndex((o) => o.t === 'ev');
    const ops = rec.run.j.ops.map((o, i) => (i === at ? { ...o, roll: 0 } : o));
    const r = replayDaily(spec, { ...rec.run.j, ops });
    expect(r.ok && dailyCanonical(r.s, r.rng)).toBe(dailyCanonical(rec.run.s, rec.rng));

    const { run, ev } = drawn();
    const def = eventById(ev)!;
    const plain = def.choices.findIndex((c) => !c.mg);
    if (plain >= 0)
      expect(() => dailyStep(run, { t: 'ev', id: ev, c: plain, d: 0 })).toThrow(DailyError);
  });

  it('시즌 중 결산 · 시장 다시 열기 · 25세 전 은퇴 · 모르는 입력은 거절한다', () => {
    const run = startDaily(dailySpecOf(6), who(1));
    expect(() => dailyStep(run, { t: 'end' })).toThrow(DailyError);
    expect(() => dailyStep(run, { t: 'mkt' })).toThrow(DailyError);
    expect(() => dailyStep(run, { t: 'retire' })).toThrow(DailyError);
    expect(() => dailyStep(run, { t: 'phase', tr: 'nope' })).toThrow(DailyError);
    expect(() => dailyStep(run, { t: 'warp' } as unknown as DailyOp)).toThrow(DailyError);
    expect(run.j.ops).toEqual([]);
  });

  it('은퇴로 끝나지 않은 저널 · UUID가 아닌 커리어 ID는 재현하지 않는다', () => {
    const spec = dailySpecOf(1);
    const rec = playDaily(spec, 5);
    expect(replayDaily(spec, { ...rec.run.j, ops: rec.run.j.ops.slice(0, -1) })).toMatchObject({
      ok: false,
      error: 'not retired',
    });
    expect(replayDaily(spec, { ...rec.run.j, cid: 'x' })).toMatchObject({
      ok: false,
      error: 'journal',
    });
  });

  it('재현은 구단명 · 밸런스 · 구단 전력 · RNG 같은 전역 상태를 되돌려 놓는다', () => {
    const spec = dailySpecOf(1);
    const rec = playDaily(spec, 5);
    applyClubNames({ [CLUBS[0]!.id]: { name: '내 구단' } } as Parameters<typeof applyClubNames>[0]);
    applyBalance({ potMean: 80 });
    setActiveRng(createRng(1234));
    const str = CLUBS.map((c) => c.str);
    expect(replayDaily(spec, rec.run.j).ok).toBe(true);
    expect(CLUBS[0]!.name).toBe('내 구단');
    expect(BAL.potMean).toBe(80);
    expect(CLUBS.map((c) => c.str)).toEqual(str);
    expect(getActiveRng().getState().seed).toBe(createRng(1234).getState().seed);
    applyClubNames({});
    applyBalance();
  });
});

describe('그날의 선수 (dailyPlayerOf)', () => {
  it('날짜 · 시드만으로 같은 선수가 나오고, 전역 밸런스 · RNG를 건드리지 않으며, 그 선수로 기록 → 재현이 된다', () => {
    const bal = { v: 11, values: { potMean: 77, premiumSMult: 3 } };
    const cs = { v: CLUB_STRENGTH.v, values: { ...CLUB_STRENGTH.values } };
    const rows: string[] = [];
    for (let d = 1; d <= 7; d++) {
      const day = `2026-12-0${d}`;
      const seed = (0x5eed + d * 7919) >>> 0;
      const before = { pot: BAL.potMean, rng: getActiveRng().getState().seed };
      const a = dailyPlayerOf(day, seed, bal.values);
      expect(dailyPlayerOf(day, seed, bal.values)).toEqual(a);
      expect({ pot: BAL.potMean, rng: getActiveRng().getState().seed }).toEqual(before);
      rows.push(`${day} ${digest(JSON.stringify(a))} ${a.pos} ${a.dpos} ${a.type} ${a.nation}`);
      const spec = dailySpecFor({ day, seed, bal, cs });
      const rec = playDaily(spec, d);
      const rep = replayDaily(spec, rec.run.j);
      expect(rep.ok && dailyCanonical(rep.s, rep.rng)).toBe(dailyCanonical(rec.run.s, rec.rng));
    }
    expect(new Set(rows.map((r) => r.split(' ')[2])).size).toBe(4);
    expect(rows).toMatchSnapshot();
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

describe('홈 칸이 쓰는 오늘 선수 포지션 (T-11-970)', () => {
  it('선수 전체를 만들지 않고 뽑은 포지션이 그날 선수와 같다', () => {
    for (let i = 0; i < 400; i++) {
      const day = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
      const seed = (i * 2654435761) >>> 0;
      const p = dailyPlayerOf(day, seed);
      expect(dailyPosOf(day, seed)).toEqual({ pos: p.pos, dpos: p.dpos });
    }
  });
});
