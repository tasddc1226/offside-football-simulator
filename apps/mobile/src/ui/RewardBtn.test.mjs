/* global vi, beforeEach, describe, it, expect */
// T-11-998 광고 버튼의 잠김 · 풀림. 렌더러 없이 컴포넌트 함수를 불러 Btn에 넘기는 값을 본다(실제 화면은 확인하지 않는다).
import { readFileSync, readdirSync } from 'node:fs';
const f = vi.hoisted(() => ({
  ad: { owned: false, member: false },
  pause: { left: 0, ready: {} },
  noteLocked: vi.fn(),
}));
vi.mock('react', () => ({ useEffect: (fn) => fn() }));
vi.mock('react/jsx-runtime', () => {
  const jsx = (type, props) => ({ type, props });
  return { jsx, jsxs: jsx, Fragment: 'Fragment' };
});
vi.mock('react/jsx-dev-runtime', () => ({
  jsxDEV: (type, props) => ({ type, props }),
  Fragment: 'Fragment',
}));
vi.mock('valtio', () => ({ useSnapshot: (s) => ({ ...s }) }));
vi.mock('../platform/adFree', () => ({ adFree: f.ad, adsOff: (s) => s.owned || s.member }));
vi.mock('../platform/rewarded', () => ({
  // 전성기 연장(prime)은 강화(boost)와 같은 단위를 쓴다.
  rewardUnit: (p) => (p === 'income' ? undefined : p === 'prime' ? 'boost' : p),
  rewardOffer: (p, owned) => (owned ? 'free' : p === 'income' ? null : 'ad'),
}));
vi.mock('../platform/rewardPause', () => ({ rewardPause: f.pause, noteLocked: f.noteLocked }));
vi.mock('./Btn', () => ({ Btn: 'Btn' }));
vi.mock('./Txt', () => ({ Txt: 'Txt' }));

import { RewardBtn } from './RewardBtn';

function render(props = {}) {
  const [btn, note] = RewardBtn({
    place: 'boost',
    kind: 'tonal',
    badge: '광고',
    children: '강화',
    ...props,
  }).props.children;
  return { btn: btn.props, note };
}
beforeEach(() => {
  Object.assign(f.ad, { owned: false, member: false });
  Object.assign(f.pause, { left: 0, ready: {} });
  f.noteLocked.mockClear();
});

describe('RewardBtn', () => {
  it('is a plain button when ads are not paused', () => {
    const { btn, note } = render();
    expect(btn).toMatchObject({ kind: 'tonal', badge: '광고', children: '강화' });
    expect(btn.disabled).toBeUndefined();
    expect(btn.accessibilityLabel).toBeUndefined();
    expect(note).toBeNull();
    expect(f.noteLocked).not.toHaveBeenCalled();
  });
  it('locks with the time left and says why to a screen reader without changing every second', () => {
    f.pause.left = 92;
    const a = render();
    expect(a.btn).toMatchObject({ disabled: true, badge: '1:32 남음' });
    expect(a.note).not.toBeNull();
    expect(a.btn.accessibilityLabel).toContain('강화. ');
    expect(a.btn.accessibilityLabel).toContain('2분 안에');
    f.pause.left = 91;
    const b = render();
    expect(b.btn.badge).toBe('1:31 남음');
    expect(b.btn.accessibilityLabel).toBe(a.btn.accessibilityLabel);
    f.pause.left = 5;
    expect(render().btn.badge).toBe('0:05 남음');
    expect(f.noteLocked).toHaveBeenCalledWith('boost');
  });
  it('uses the short text and a bare clock on a narrow button only while locked', () => {
    const narrow = { children: '광고 보고 다른 상대', lockedText: '다른 상대', note: false };
    expect(render(narrow).btn.children).toBe('광고 보고 다른 상대');
    f.pause.left = 92;
    const { btn, note } = render(narrow);
    expect(btn).toMatchObject({ disabled: true, badge: '1:32', children: '다른 상대' });
    expect(btn.accessibilityLabel).toContain('광고 보고 다른 상대. ');
    expect(note).toBeNull();
  });
  it('stays open while an ad of the same unit is ready', () => {
    f.pause.left = 92;
    f.pause.ready = { boost: true };
    expect(render().btn.disabled).toBeUndefined();
    expect(render({ place: 'prime' }).btn.disabled).toBeUndefined();
    expect(render({ place: 'peek' }).btn.disabled).toBe(true);
  });
  it('never locks ad-free owners, members, watched ads or places without an ad unit', () => {
    f.pause.left = 92;
    f.ad.owned = true;
    expect(render().btn.disabled).toBeUndefined();
    Object.assign(f.ad, { owned: false, member: true });
    expect(render().btn.disabled).toBeUndefined();
    f.ad.member = false;
    expect(render({ adDone: true }).btn.disabled).toBeUndefined();
    expect(render({ place: 'income' }).btn.disabled).toBeUndefined();
    expect(f.noteLocked).not.toHaveBeenCalled();
  });
  it('leaves a button that is already off as it is', () => {
    f.pause.left = 92;
    const { btn, note } = render({ disabled: true, badge: undefined });
    expect(btn.badge).toBeUndefined();
    expect(note).toBeNull();
    expect(f.noteLocked).not.toHaveBeenCalled();
  });
  it('is what every place with a rewarded ad uses', () => {
    const src = new URL('../', import.meta.url);
    const code = readdirSync(src, { recursive: true })
      .filter((p) => p.endsWith('.tsx'))
      .map((p) => readFileSync(new URL(p, src), 'utf8'))
      .join('\n');
    const used = [...code.matchAll(/<RewardBtn\s+place="(\w+)"/g)].map((m) => m[1]).sort();
    expect(used).toEqual(
      [
        'attendance',
        'auction',
        'boost',
        'candidates',
        'candidates',
        'income',
        'peek',
        'prime',
        'repick',
      ].sort(),
    );
    // 시즌 결산 보너스는 시트 버튼이라 뷰 모델의 표시(reward)로 고른다.
    expect(code).toContain('<RewardBtn key={i} place={b.reward}');
  });
});
