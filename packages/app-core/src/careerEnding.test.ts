import { LegendSnapshotSchema, PutRetirementBodySchema } from '@offside/contracts';
import { setLocale } from '@offside/contracts/i18n';
import { en } from '@offside/game/i18n/en/index';
import { playCareer } from '@offside/game/__fixtures__/play-career';
import { loadHOF } from '@offside/game/hof-store';
import { retirementEntry } from '@offside/game/season';
import { loadKey, saveKey, setStorage } from '@offside/game/storage';
import { createRng, setActiveRng } from '@offside/game/rng';
import type { GameState, HofEntry } from '@offside/game/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countSeenEndings,
  endingOf,
  ENDINGS_SEEN_KEY,
  loadEndings,
  stampEnding,
} from './careerEnding.js';
import { createGameActions, type GameHost } from './game-actions.js';
import { createSheetController, initialSheetState } from './sheet-controller.js';
import { initialAppState } from './state.js';
import { retirementBody } from './upload.js';

beforeEach(() => {
  const mem = new Map<string, string>();
  setStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });
  setActiveRng(createRng(61006));
});
afterEach(() => setLocale('ko'));

const entryOf = (seed: number): HofEntry => retirementEntry(playCareer(seed));
const viewOf = (h: HofEntry) => ({ d: h.detail ?? null, own: h });

function harness() {
  const state = initialAppState();
  const sheet = createSheetController(initialSheetState(), {
    tick: async () => {},
    painted: async () => {},
    motionOK: () => false,
  });
  const host: GameHost = {
    state,
    sheet,
    save: vi.fn(),
    toast: vi.fn(),
    scrollTop: vi.fn(),
    uploadSeason: vi.fn(),
    uploadRetirement: vi.fn(),
    trackPage: vi.fn(),
    analytics: {
      replace: vi.fn(),
      start: vi.fn(),
      play: vi.fn(),
      firstSeason: vi.fn(),
      retire: vi.fn(),
    },
  };
  return { state, sheet, host, actions: createGameActions(host) };
}

// 이 파일에서 문구를 불러오기 전에 돌아야 한다(한 번 불러오면 계속 남는다).
describe('엔딩 문구를 아직 못 불러왔을 때', () => {
  it('은퇴는 그대로 되고 엔딩 칸만 비어 있다', () => {
    const { state, host, actions } = harness();
    state.G = playCareer(4);
    state.G.retired = false;
    actions.doRetire();
    expect(state.screen).toBe('retired');
    const h = loadHOF()[0]!;
    expect(h.detail).toBeDefined();
    expect(h.detail!.ending).toBeUndefined();
    expect(host.analytics.retire).toHaveBeenCalledWith(state.G, undefined);
    expect(endingOf(viewOf(h))).toBeNull();
    expect(countSeenEndings()).toBe(0);
  });
});

describe('엔딩 저장', () => {
  it('은퇴를 묻는 창에서 문구를 받아 두고, 은퇴하면 엔딩 id를 기록 · 업로드 · 분석에 남긴다', async () => {
    const { state, host, sheet, actions } = harness();
    state.G = playCareer(4);
    state.G.retired = false;
    actions.retireAsk();
    await vi.waitFor(async () => expect(await loadEndings()).not.toBeNull());
    await new Promise((r) => setTimeout(r, 0));
    sheet.state.buttons[1]!.fn();
    const h = loadHOF()[0]!;
    const id = h.detail!.ending;
    expect(id).toBeTruthy();
    expect(endingOf(viewOf(h))!.id).toBe(id);
    expect(vi.mocked(host.uploadRetirement).mock.calls[0]![1].detail!.ending).toBe(id);
    expect(host.analytics.retire).toHaveBeenCalledWith(state.G, id);
  });

  it('업로드 본문이 계약을 통과하고, 다시 보내도 같은 엔딩과 결말 기록이다', async () => {
    await loadEndings();
    for (let i = 0; i < 8; i++) {
      const entry = entryOf(i);
      stampEnding(entry);
      const first = PutRetirementBodySchema.parse(
        JSON.parse(JSON.stringify(retirementBody(entry))),
      );
      // 저장소를 다녀온 기록을 다시 보낸다.
      const again = JSON.parse(JSON.stringify(entry)) as HofEntry;
      stampEnding(again);
      const second = PutRetirementBodySchema.parse(retirementBody(again));
      expect(second.snapshot).toEqual(first.snapshot);
      expect(first.snapshot!.ending).toBe(entry.detail!.ending);
      expect(first.snapshot!.fin).toEqual(entry.detail!.fin);
    }
  });

  it('새 칸이 없는 옛 기록 · 옛 앱이 보낸 기록도 같은 엔딩이 나온다', async () => {
    await loadEndings();
    for (let i = 0; i < 8; i++) {
      const entry = entryOf(i);
      stampEnding(entry);
      const { ending, ...old } = entry.detail!;
      delete old.fin;
      const legacy = { ...entry, detail: LegendSnapshotSchema.parse(old) };
      expect(legacy.detail.ending).toBeUndefined();
      expect(endingOf(viewOf(legacy))!.id ?? undefined).toBe(ending);
      expect(PutRetirementBodySchema.safeParse(retirementBody(legacy)).success).toBe(true);
    }
  });

  it('시즌 기록이 없는 옛 기록에는 엔딩이 없다', async () => {
    await loadEndings();
    const bare = entryOf(1);
    delete bare.detail;
    expect(endingOf({ d: null, own: bare })).toBeNull();
    expect(stampEnding(bare)).toBeUndefined();
  });

  it('은퇴 직후(게임 상태)와 저장된 기록이 같은 엔딩을 보여 주고, 언어를 바꿔도 id는 같다', async () => {
    await loadEndings();
    const s: GameState = playCareer(6);
    const entry = retirementEntry(s);
    const ko = endingOf({ d: s, own: null })!;
    expect(endingOf(viewOf(entry))).toEqual(ko);
    setLocale('en', en);
    expect(endingOf(viewOf(entry))).toBeNull(); // 영어 문구는 아직 안 불러왔다.
    await loadEndings();
    const now = endingOf(viewOf(entry))!;
    expect(now.id).toBe(ko.id);
    expect(now.line).not.toBe(ko.line);
  });
});

describe('지금까지 본 엔딩 수', () => {
  it('기기의 은퇴 기록에서 모으고, 기록이 밀려나도 줄지 않는다', async () => {
    await loadEndings();
    const hof = Array.from({ length: 6 }, (_, i) => ({ ...entryOf(i), id: `c${i}` }));
    const ids = new Set(hof.map((h) => endingOf(viewOf(h))!.id).filter(Boolean));
    saveKey('ft_hof', hof);
    expect(countSeenEndings()).toBe(ids.size);
    expect(loadKey<string[]>(ENDINGS_SEEN_KEY)).toHaveLength(ids.size);
    saveKey('ft_hof', hof.slice(0, 1));
    expect(countSeenEndings()).toBe(ids.size);
    saveKey(ENDINGS_SEEN_KEY, 'broken');
    expect(countSeenEndings()).toBe(1);
  });
});
