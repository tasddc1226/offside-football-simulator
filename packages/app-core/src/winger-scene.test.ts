import fixture from '../../game/src/__fixtures__/save-fw26.json';
import type { GameState } from '@offside/game/types';
import { describe, expect, it } from 'vitest';
import { newGame } from '@offside/game/engine';
import { playPhase } from '@offside/game/turn';
import { createRng, setActiveRng, getActiveRng } from '@offside/game/rng';
import { loadSave } from '@offside/game/save';
import { drawOffers, eligibleWinger, wingerSceneDue, pathMove } from '@offside/game/winger-path';
import { createSheetController, initialSheetState } from './sheet-controller';
import { playWingerScene } from './winger-scene';

describe('winger trial', () => {
  it('keeps the football RNG untouched and offers unseen alternatives', () => {
    const seed = getActiveRng().getState();
    for (let i = 0; i < 100; i++) {
      const first = drawOffers(String(i), 'run');
      const fresh = drawOffers(String(i), 'run', first);
      expect(new Set([...first, ...fresh]).size).toBe(5);
      expect(drawOffers(String(i), 'run')).toEqual(first);
      expect([...first, ...fresh].some((id) => pathMove('run', id))).toBe(true);
    }
    expect(getActiveRng().getState()).toEqual(seed);
  });

  it('can skip all three scenes and finish with the same matches, attributes and RNG', async () => {
    const initial = newGame(
      {
        name: 'T',
        number: 7,
        pos: 'FW',
        dpos: 'RW',
        foot: '오른발',
        type: 'target',
        trait: 'early',
      },
      19,
    );
    const simulate = async (enabled: boolean) => {
      const s = structuredClone(initial);
      setActiveRng(createRng(19));
      const sheet = createSheetController(initialSheetState(), {
        tick: async () => {},
        painted: async () => {},
        motionOK: () => false,
      });
      if (enabled) s.wingerPath = { next: 0 };
      const phases = [];
      const seen: string[] = [];
      while (s.phase <= 2) {
        if (enabled) {
          const scene = playWingerScene(
            s,
            sheet,
            () => {},
            (a) => seen.push(a),
          );
          sheet.state.buttons.at(-1)!.fn();
          expect(await scene).toBe(true);
        }
        phases.push(playPhase(s));
      }
      // 건너뛰기 버튼은 닫기(dismiss)와 구분해 skip으로 남는다.
      if (enabled) expect(seen).toEqual(['skip', 'skip', 'skip']);
      return { phases, attrs: s.attrs, seed: getActiveRng().getState() };
    };
    expect(await simulate(true)).toEqual(await simulate(false));
  });

  it.each([
    [0, 'finish', 'sho'],
    [1, 'sprint', 'pac'],
    [2, 'keep', 'rest'],
  ] as const)(
    'turns trial decisions into real training once (%s)',
    async (index, drill, training) => {
      const s = structuredClone(fixture) as unknown as GameState;
      s.career = s.career.slice(0, 1);
      s.retired = false;
      s.phase = 0;
      s.dpos = 'RW';
      s.training = 'rest';
      s.wingerPath = {
        next: 3,
        direction: 'run',
        offers: ['passer', 'counter', 'support'],
        selected: 'passer',
        result: 'breakaway',
      };
      expect(wingerSceneDue(s)).toBe(true);
      const sheet = createSheetController(initialSheetState(), {
        tick: async () => {},
        painted: async () => {},
        motionOK: () => false,
      });
      let saved = '';
      const open = () =>
        playWingerScene(s, sheet, () => {
          saved = JSON.stringify(s);
        });
      const scene = open();
      sheet.state.buttons[index]!.fn();
      expect(await scene).toBe(true);
      const restored = loadSave(JSON.parse(saved))!.G;
      expect(restored.training).toBe(training);
      expect(restored.wingerPath?.drill).toBe(drill);
      expect(wingerSceneDue(restored)).toBe(false);
      const control = structuredClone(restored);
      delete control.wingerPath;
      setActiveRng(createRng(123));
      playPhase(restored);
      setActiveRng(createRng(123));
      playPhase(control);
      expect(restored.attrs).toEqual(control.attrs);
      expect(restored.cond).toBe(control.cond);
    },
  );

  it('recovers a partial redraw after dismissal and opens the selected move', async () => {
    let s = newGame(
      {
        name: 'T',
        number: 7,
        pos: 'FW',
        dpos: 'LW',
        foot: '오른발',
        type: 'target',
        trait: 'early',
      },
      7,
    );
    expect(eligibleWinger(s)).toBe(true);
    s.wingerPath = { next: 0 };
    const sheet = createSheetController(initialSheetState(), {
      tick: async () => {},
      painted: async () => {},
      motionOK: () => false,
    });
    let saved = '';
    const open = () =>
      playWingerScene(s, sheet, () => {
        saved = JSON.stringify(s);
      });
    const click = async (index: number) => {
      sheet.state.buttons[index]!.fn();
      await Promise.resolve();
    };
    let scene = open();
    await click(0);
    expect(await scene).toBe(true);
    s.phase = 1;
    scene = open();
    const first = [...s.wingerPath!.offers!];
    await click(3);
    const paired = first.findIndex((id) => pathMove('run', id));
    await click(Math.max(0, paired));
    const redraw = [...s.wingerPath!.offers!];
    const afterRedraw = saved;
    // T-11-889 닫으면 건너뛴 것으로 보고 진행한다(같은 장면에 갇히지 않는다).
    sheet.dismissSheet();
    expect(await scene).toBe(true);
    expect(s.wingerPath!.next).toBe(2);
    expect(s.wingerPath!.selected).toBeUndefined();
    s = loadSave(JSON.parse(afterRedraw))!.G;
    scene = open();
    expect(s.wingerPath!.offers).toEqual(redraw);
    expect(sheet.state.buttons).toHaveLength(4);
    const choice = redraw.findIndex((id) => pathMove('run', id));
    await click(choice);
    expect(await scene).toBe(true);
    s.phase = 2;
    scene = open();
    await click(0);
    expect(s.wingerPath!.result).toBe(pathMove('run', redraw[choice]));
    const beforeAcknowledging = saved;
    await click(0);
    expect(await scene).toBe(true);
    expect(s.wingerPath!.next).toBe(3);
    s = loadSave(JSON.parse(beforeAcknowledging))!.G;
    scene = open();
    expect(sheet.state.buttons).toHaveLength(1);
    await click(0);
    expect(await scene).toBe(true);
    expect(s.wingerPath!.next).toBe(3);
  });
  it('dismissing any scene skips it and lets the season advance (T-11-889)', async () => {
    const s = newGame(
      {
        name: 'T',
        number: 7,
        pos: 'FW',
        dpos: 'LW',
        foot: '오른발',
        type: 'target',
        trait: 'early',
      },
      11,
    );
    s.wingerPath = { next: 0 };
    s.training = 'rest';
    const sheet = createSheetController(initialSheetState(), {
      tick: async () => {},
      painted: async () => {},
      motionOK: () => false,
    });
    const skips: string[] = [];
    for (const phase of [0, 1, 2]) {
      s.phase = phase;
      expect(wingerSceneDue(s)).toBe(true);
      const scene = playWingerScene(
        s,
        sheet,
        () => {},
        (a) => skips.push(a),
      );
      sheet.dismissSheet();
      expect(await scene).toBe(true);
      expect(s.wingerPath!.next).toBe(phase + 1);
      expect(sheet.state.open).toBe(false);
    }
    // 실험 지표에는 건너뛰기 버튼과 구분해 닫기로 남는다.
    expect(skips).toEqual(['dismiss', 'dismiss', 'dismiss']);
    expect(s.wingerPath!.result).toBeUndefined();

    // 다음 시즌 훈련 고르기를 닫으면 지금 훈련을 그대로 둔다.
    s.wingerPath = { ...s.wingerPath!, next: 3, result: 'simple' };
    s.career = [s.career[0] ?? ({} as GameState['career'][number])];
    s.phase = 0;
    expect(wingerSceneDue(s)).toBe(true);
    const followup = playWingerScene(
      s,
      sheet,
      () => {},
      (a) => skips.push(a),
    );
    sheet.dismissSheet();
    expect(await followup).toBe(true);
    expect(skips.at(-1)).toBe('dismiss');
    expect(s.training).toBe('rest');
    expect(s.wingerPath!.drill).toBe('keep');
    expect(wingerSceneDue(s)).toBe(false);
  });

  it('closing the keep-one picker goes back to the offers without redrawing', async () => {
    const s = newGame(
      {
        name: 'T',
        number: 7,
        pos: 'FW',
        dpos: 'RW',
        foot: '오른발',
        type: 'target',
        trait: 'early',
      },
      5,
    );
    s.wingerPath = { next: 1 };
    s.phase = 1;
    const sheet = createSheetController(initialSheetState(), {
      tick: async () => {},
      painted: async () => {},
      motionOK: () => false,
    });
    const scene = playWingerScene(s, sheet, () => {});
    const offers = [...s.wingerPath!.offers!];
    sheet.state.buttons[3]!.fn(); // redraw
    await Promise.resolve();
    expect(sheet.state.buttons).toHaveLength(3);
    sheet.dismissSheet();
    await Promise.resolve();
    expect(s.wingerPath!.offers).toEqual(offers);
    expect(s.wingerPath!.kept).toBeUndefined();
    expect(sheet.state.buttons).toHaveLength(5);
    sheet.state.buttons[0]!.fn();
    expect(await scene).toBe(true);
    expect(s.wingerPath!.selected).toBe(offers[0]);
  });
});
