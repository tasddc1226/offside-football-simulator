import { describe, expect, it, vi } from 'vitest';
import * as g from '@offside/game/index';
import { createRng, getActiveRng, setActiveRng } from '@offside/game/rng';
import { loadSave } from '@offside/game/save';
import type { GameState } from '@offside/game/types';
import { createGameActions, type GameHost } from './game-actions.js';
import {
  canDismissSheet,
  canTapOutsideSheet,
  createSheetController,
  initialSheetState,
} from './sheet-controller.js';
import { initialAppState } from './state.js';

function harness(saved?: GameState) {
  const state = initialAppState();
  setActiveRng(createRng(saved?.rng?.seed ?? 3));
  const s =
    saved ??
    g.newGame(
      {
        name: 'T',
        number: 9,
        pos: 'FW',
        foot: '오른발',
        type: 'poacher',
        trait: 'late',
        retireAt: 45,
      },
      3,
    );
  if (!saved) {
    s.age = 31;
    s.leagueId = 'k3';
    s.club = { ...g.CLUBS.find((c) => c.leagueId === 'k3')!, str: g.ovr(s) };
    s.contract = { years: 1, salary: 1000 };
    s.trust = 2;
    s.mil.served = true;
    s.fame = 300;
    s.pending = { type: 'market', res: null, m: null };
  }
  state.G = s;
  const sheet = createSheetController(initialSheetState(), {
    tick: async () => {},
    painted: async () => {},
    motionOK: () => false,
  });
  const save = vi.fn(() => {
    s.rng = getActiveRng().getState();
  });
  const scrollTop = vi.fn();
  const host: GameHost = {
    state,
    sheet,
    save,
    toast: vi.fn(),
    scrollTop,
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
  return { s, state, sheet, save, scrollTop, actions: createGameActions(host) };
}

describe('웹·앱 공용 조기 연장 진행', () => {
  it('시장을 닫고 다시 열거나 저장 복원해도 제안·RNG는 같고 시즌 진행은 막힌다', async () => {
    const h = harness();
    h.actions.nextPending();
    expect(canDismissSheet(h.sheet.state, h.s.pending)).toBe(true);
    // 진행 중 이적 제안은 배경 누르기 · 끌어 내리기로는 닫히지 않는다(T-11-895c).
    expect(canTapOutsideSheet(h.sheet.state, h.s.pending)).toBe(false);
    expect(canTapOutsideSheet(h.sheet.state, undefined)).toBe(true);
    const saved = JSON.stringify(h.s);
    const rng = getActiveRng().getState();
    const offers = h.s.pending?.type === 'market' ? h.s.pending.m : null;
    h.sheet.dismissSheet();
    expect(h.sheet.state.open).toBe(false);
    await h.actions.advance();
    expect(JSON.stringify(h.s)).toBe(saved);
    h.actions.nextPending();
    expect(h.sheet.state.view?.kind).toBe('market');
    expect(h.s.pending?.type === 'market' && h.s.pending.m).toBe(offers);
    expect(getActiveRng().getState()).toEqual(rng);
    const restored = harness(loadSave(JSON.parse(saved))!.G);
    restored.actions.nextPending();
    expect(JSON.stringify(restored.s)).toBe(saved);
    expect(restored.save).not.toHaveBeenCalled();
    const index = offers!.options.findIndex((o) => o.kind === 'renew');
    restored.actions.pickOption(index);
    expect(restored.sheet.state.view?.kind).toBe('contract');
    expect(canDismissSheet(restored.sheet.state, restored.s.pending)).toBe(false);
    h.sheet.state.busy = true;
    expect(canDismissSheet(h.sheet.state, h.s.pending)).toBe(false);
    h.sheet.state.busy = false;
    h.s.pending = { type: 'event', id: 'x' } as never;
    expect(canDismissSheet(h.sheet.state, h.s.pending)).toBe(false);
  });

  it('이벤트를 잠시 닫고 다시 열거나 저장 복원해도 이벤트·RNG·다음 진행 대기가 유지된다', async () => {
    const h = harness();
    h.s.pending = { type: 'event', id: 'wc-road-1', then: 'seasonEnd' };
    h.actions.nextPending();
    const saved = JSON.stringify(h.s);
    const rng = getActiveRng().getState();
    expect(canDismissSheet(h.sheet.state, h.s.pending)).toBe(true);
    expect(canTapOutsideSheet(h.sheet.state, h.s.pending)).toBe(false);
    expect(h.sheet.state.buttons).toHaveLength(1);
    h.sheet.state.buttons[0]!.fn();
    expect(h.sheet.state.open).toBe(false);
    expect(JSON.stringify(h.s)).toBe(saved);
    await h.actions.advance();
    expect(h.sheet.state.open).toBe(false);
    h.actions.nextPending();
    expect(h.sheet.state.view?.kind).toBe('event');
    expect(JSON.stringify(h.s)).toBe(saved);
    expect(getActiveRng().getState()).toEqual(rng);
    const restored = harness(loadSave(JSON.parse(saved))!.G);
    restored.actions.nextPending();
    expect(restored.s.pending).toEqual(h.s.pending);
    expect(restored.sheet.state.view).toEqual(h.sheet.state.view);
    restored.sheet.state.busy = true;
    expect(canDismissSheet(restored.sheet.state, restored.s.pending)).toBe(false);
  });

  it('시장·계약서 반복 열기와 저장복원은 제안·RNG를 보존하고 사인은 한 번만 처리한다', () => {
    const h = harness();
    h.actions.nextPending();
    const p = h.s.pending!;
    if (p.type !== 'market') throw new Error('market');
    const m = p.m!;
    const index = m.options.findIndex((o) => o.kind === 'renew');
    expect(index).toBeGreaterThanOrEqual(0);
    const saved = JSON.stringify(h.s);
    const rng = getActiveRng().getState();
    h.actions.nextPending();
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(getActiveRng().getState()).toEqual(rng);
    const marketView = h.sheet.state.view;
    if (marketView?.kind !== 'market') throw new Error('market view');
    expect(marketView.options[index]!.sub).toContain('1년 남음 · 1년 연장 · 총 2년');
    expect(marketView.options[index]!.sub).toContain('이번 시즌부터');
    h.actions.pickOption(index);
    const contract = h.sheet.state.view;
    if (contract?.kind !== 'contract') throw new Error('contract');
    expect(contract.terms).toContainEqual({ label: '추가 연장', value: '1년' });
    expect(contract.terms).toContainEqual({ label: '총 계약 기간', value: '2년' });
    contract.onClose();
    expect(JSON.stringify(h.s)).toBe(saved);
    expect(p.m).toBe(m);

    const restored = loadSave(JSON.parse(saved))!.G;
    const r = harness(restored);
    r.actions.nextPending();
    expect(r.save).not.toHaveBeenCalled();
    expect(JSON.stringify(r.s)).toBe(saved);
    r.actions.pickOption(index);
    const cv = r.sheet.state.view;
    if (cv?.kind !== 'contract') throw new Error('contract');
    expect(r.scrollTop).not.toHaveBeenCalled();
    cv.onSign();
    // T-11-090 이적시장이 끝나면 훈련을 마친 뒤처럼 시즌 탭 맨 위에서 시작한다.
    expect(r.scrollTop).toHaveBeenCalledWith(true);
    expect(r.state.tab).toBe('season');
    expect(r.s.contract!.years).toBe(2);
    expect(r.s.trust).toBe(3);
    expect(r.s.pending).toBeNull();
    const after = JSON.stringify(r.s);
    cv.onSign();
    r.actions.pickOption(index);
    expect(JSON.stringify(r.s)).toBe(after);
    expect(r.save).toHaveBeenCalledTimes(1);
    const loadedAfter = loadSave(JSON.parse(after))!.G;
    const a = harness(loadedAfter);
    a.actions.nextPending();
    a.actions.pickOption(index);
    expect(JSON.stringify(a.s)).toBe(after);
  });

  it('연장 계약서를 닫고 기존 조건으로 잔류하거나 다른 구단에 사인할 수 있다', () => {
    for (const kind of ['stay', 'offer']) {
      const h = harness();
      h.actions.nextPending();
      const p = h.s.pending!;
      if (p.type !== 'market') throw new Error('market');
      const options = p.m!.options;
      h.actions.pickOption(options.findIndex((o) => o.kind === 'renew'));
      const contract = h.sheet.state.view;
      if (contract?.kind !== 'contract') throw new Error('contract');
      contract.onClose();
      const i = options.findIndex((o) => o.kind === kind);
      expect(i).toBeGreaterThanOrEqual(0);
      h.actions.pickOption(i);
      if (kind === 'offer') {
        const transfer = h.sheet.state.view;
        if (transfer?.kind !== 'contract') throw new Error('transfer');
        transfer.onSign();
        const o = options[i]!;
        if (o.kind !== 'offer') throw new Error('offer');
        expect(h.s.club.id).toBe(o.clubId);
      } else expect(h.s.contract).toEqual({ years: 1, salary: 1000 });
      expect(h.s.pending).toBeNull();
      const after = JSON.stringify(h.s);
      contract.onSign(); // 선택이 끝난 뒤 오래된 연장 계약서 콜백.
      expect(JSON.stringify(h.s)).toBe(after);
    }
  });
  it('T-11-1020 잔류 · 재계약 카드에 그 구단 몇 년차인지 나온다(임대 · 군 복무는 건너뛴다)', () => {
    const h = harness();
    const club = h.s.club;
    const host = g.CLUBS.find((c) => c.leagueId === 'k3' && c.id !== club.id)!;
    const rec = (c: g.Club, more = {}) =>
      ({ club: c.name, clubId: c.id, league: 'K3', year: 1, age: 20, rating: 7, ...more }) as never;
    h.s.career = [rec(club), rec(host), rec(club), rec(host, { loan: true }), rec(club)];
    h.actions.nextPending();
    const subs = () => {
      const v = h.sheet.state.view;
      if (v?.kind !== 'market') throw new Error('market');
      return v.options.filter((o) => o.clubId === club.id).map((o) => o.sub);
    };
    expect(subs()).toHaveLength(2);
    for (const sub of subs()) expect(sub).toMatch(/^이 구단 2년차 · /);

    // 임대를 마친 시장에서는 임대 구단이 아니라 돌아갈 원소속 구단이 기준이다.
    h.s.loan = { club, leagueId: 'k3', year: 1 };
    h.s.club = { ...host };
    h.s.career = [rec(club), rec(club), rec(club), rec(host, { loan: true })];
    h.s.contract = { years: 2, salary: 1000 };
    h.s.pending = { type: 'market', res: null, m: null };
    h.actions.nextPending();
    expect(subs()).toHaveLength(1);
    expect(subs()[0]).toMatch(/^이 구단 3년차 · /);

    // 첫 시즌 기록이 없으면 붙이지 않는다.
    h.s.career = [];
    h.s.pending = { type: 'market', res: null, m: null };
    h.actions.nextPending();
    expect(subs()[0]).not.toMatch(/년차/);
  });

  it('T-11-090 이벤트 결과를 확인하면 시즌 탭 맨 위로 돌아간다', () => {
    const h = harness();
    h.s.pending = null; // 결과 시트의 '확인'은 남은 일이 없을 때 nextPending으로 시트를 닫는다.
    h.state.tab = 'player';
    h.actions.nextPending();
    expect(h.scrollTop).toHaveBeenCalledWith(true);
    expect(h.state.tab).toBe('season');
  });

  it('T-11-090 결과 시트를 바깥 탭·끌어내리기로 닫아도 버튼과 같은 곳으로 돌아간다', () => {
    const h = harness();
    const back = vi.fn();
    h.sheet.showSheet({ kind: 'notice', eyebrow: '결과' }, [], back);
    h.sheet.dismissSheet();
    expect(back).toHaveBeenCalledOnce();
    expect(h.sheet.state.open).toBe(false);
    // 버튼으로 닫거나 다른 시트로 넘어가면 쓰지 않는다.
    h.sheet.showSheet({ kind: 'notice', eyebrow: '결과' }, [], back);
    h.sheet.closeSheet();
    h.sheet.dismissSheet();
    h.sheet.showSheet({ kind: 'notice', eyebrow: '결과' }, [], back);
    h.sheet.showSheet({ kind: 'notice', eyebrow: '다음' });
    h.sheet.dismissSheet();
    expect(back).toHaveBeenCalledOnce();
  });
});
