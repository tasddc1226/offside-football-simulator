import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '@offside/game/types';
import type { MyActiveCareerResponse } from '@offside/contracts';
import type { ApiResult } from './api/transport.js';
import { lostCareerId, lostSaveBody, noLocalCareer, showLostSaveNotice } from './lostSave.js';
import { lostSaveText as L } from './i18n/ko/lostSave.js';

const ID = '11111111-1111-4111-8111-111111111111';

function fakeStorage() {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
  return m;
}

const active = (careerId: string | null) => (): Promise<ApiResult<MyActiveCareerResponse>> =>
  Promise.resolve({
    ok: true,
    data: { active: careerId ? { careerId, updatedAt: '2026-12-08T00:00:00.000Z' } : null },
  } as ApiResult<MyActiveCareerResponse>);

function fakeSheet() {
  return { showSheet: vi.fn(), closeSheet: vi.fn() };
}

describe('T-11-889 lostSave', () => {
  beforeEach(() => void fakeStorage());
  afterEach(() => vi.unstubAllGlobals());

  it('진행 중 세이브가 있으면 서버에 묻지 않는다', async () => {
    const fetch = vi.fn(active(ID));
    const G = { cid: 'x', retired: false } as unknown as GameState;
    expect(noLocalCareer(G)).toBe(false);
    expect(await lostCareerId(G, fetch)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('세이브가 없고 서버에 진행 중 커리어가 있으면 그 커리어마다 한 번만 띄운다', async () => {
    const sheet = fakeSheet();
    const openBackup = vi.fn();
    expect(await showLostSaveNotice(null, sheet, openBackup, 'web', active(ID))).toBe(true);
    expect(sheet.showSheet).toHaveBeenCalledTimes(1);
    const [view, buttons] = sheet.showSheet.mock.calls[0] as [
      { kind: string; title: string },
      { fn: () => void }[],
    ];
    expect(view.kind).toBe('notice');
    expect(buttons).toHaveLength(2);
    buttons[0]!.fn();
    expect(sheet.closeSheet).toHaveBeenCalled();
    expect(openBackup).toHaveBeenCalledTimes(1);

    expect(await showLostSaveNotice(null, sheet, openBackup, 'web', active(ID))).toBe(false);
    expect(sheet.showSheet).toHaveBeenCalledTimes(1);
    // 다른 커리어면 다시 안내한다.
    const other = '22222222-2222-4222-8222-222222222222';
    expect(await showLostSaveNotice(null, sheet, openBackup, 'web', active(other))).toBe(true);
  });

  it('은퇴한 이 기기 선수 자신이거나 서버에 진행 중 커리어가 없으면 띄우지 않는다', async () => {
    const retired = { cid: ID, retired: true } as unknown as GameState;
    expect(await lostCareerId(retired, active(ID))).toBeNull();
    expect(await lostCareerId(null, active(null))).toBeNull();
  });

  it('조회가 실패하면 띄우지 않는다', async () => {
    const sheet = fakeSheet();
    const fail = () =>
      Promise.resolve({ ok: false, status: 503 } as unknown as ApiResult<MyActiveCareerResponse>);
    expect(await showLostSaveNotice(null, sheet, () => {}, 'app', fail)).toBe(false);
    expect(sheet.showSheet).not.toHaveBeenCalled();
  });

  it('웹 · 앱 문구를 나누고 다른 기기 · 이 기기 두 경우를 모두 담는다', () => {
    const web = lostSaveBody('web');
    const app = lostSaveBody('app');
    for (const body of [web, app]) {
      expect(body).toContain(L.other);
      expect(body).toContain(L.retired);
    }
    expect(web).toContain(L.lostWeb);
    expect(web).not.toContain(L.lostApp);
    expect(app).toContain(L.lostApp);
    expect(app).not.toContain(L.lostWeb);
  });
});
