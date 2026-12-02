import { expect, it } from 'vitest';
import { positionGuide, teamNameIssues } from './careerGuide.js';
import { createRng, getActiveRng, setActiveRng } from '@offside/game/rng';
import { DUOS, MANAGER_NAME_MAX, TEAM_NAME_MAX } from '@offside/contracts/owner-team';
import { ATTR_KEYS, TYPES, attrLabels, typeForFocus } from '@offside/game/data';
it('reading every position guide does not consume career RNG and uses goalkeeper-specific names', () => {
  setActiveRng(createRng(71));
  const before = getActiveRng().getState();
  for (const pos of ['FW', 'MF', 'DF', 'GK'] as const) {
    const guide = positionGuide(pos);
    expect(guide.length).toBeGreaterThan(0);
    expect(guide.every((x) => x.focus && x.desc)).toBe(true);
  }
  const sweeper = positionGuide('GK').find((x) => x.id === 'sweeper');
  expect(sweeper).toBeDefined();
  expect(sweeper!.focus).not.toContain('패스');
  expect(getActiveRng().getState()).toEqual(before);
});
it('type guide derives every focus pair from the creation rule and lists the duo synergies of each type', () => {
  setActiveRng(createRng(72));
  const before = getActiveRng().getState();
  for (const pos of ['FW', 'MF', 'DF', 'GK'] as const) {
    const guide = positionGuide(pos);
    // 6개 중 2개 조합 15가지가 세부 포지션 전용이 아닌 유형에 정확히 한 번씩 들어간다(선수 생성의 typeForFocus와 같은 결과).
    // T-11-844 세부 포지션 전용 유형(공격수 윙어)은 그 자리로 만들 때의 조합을 따로 보여 준다.
    const only = (id: string) => TYPES[pos].find((t) => t.id === id)?.only?.[0];
    expect(guide.filter((e) => !only(e.id)).reduce((n, e) => n + e.combos.length, 0)).toBe(15);
    const labels = attrLabels(pos);
    for (const e of guide) {
      for (const a of ATTR_KEYS)
        for (const b of ATTR_KEYS) {
          if (ATTR_KEYS.indexOf(b) <= ATTR_KEYS.indexOf(a)) continue;
          const listed = e.combos.includes(`${labels[a]} · ${labels[b]}`);
          expect(listed).toBe(typeForFocus(pos, [a, b], only(e.id)) === e.id);
        }
      for (const s of e.synergies) {
        const duo = DUOS.find((d) => d.id === s.id)!;
        expect(duo.needs.some((n) => n.types.includes(e.id))).toBe(true);
        expect(s.slots.length).toBeGreaterThan(0);
      }
    }
  }
  // T-11-844 LW · RW 공격수 윙어는 스피드 · 드리블, 스피드 · 피지컬, 패스 · 드리블로 된다.
  const fwWinger = positionGuide('FW').find((e) => e.id === 'winger')!;
  expect(fwWinger.combos).toHaveLength(3);
  expect(fwWinger.synergies.map((s) => s.id)).toContain('wings');
  const speed = positionGuide('FW').find((e) => e.id === 'speed')!;
  expect(speed.synergies.map((s) => s.id)).toEqual(['trident', 'counter']);
  // 스피드스터 조합 중 LW · RW로 만들면 윙어가 되는 셋을 스피드스터 쪽에도 알린다.
  expect(speed.exceptions).toEqual([
    { id: 'winger', type: fwWinger.name, slots: 'LW·RW', combos: fwWinger.combos },
  ]);
  expect(fwWinger.exceptions).toEqual([]);
  expect(positionGuide('MF').every((e) => e.exceptions.length === 0)).toBe(true);
  expect(speed.synergies[1]!.slots.split('·')).toEqual(['ST', 'CF', 'SS', 'LW', 'RW']);
  const stopper = positionGuide('DF').find((e) => e.id === 'stopper')!;
  expect(stopper.synergies.map((s) => s.id)).toEqual([
    'back_three',
    'wall',
    'cb_pair',
    'guardian',
    'anchor',
  ]);
  expect(stopper.synergies[1]!.slots).toBe('CB·SW');
  // T-11-542 한 유형이 두 조건에 드는 트리오도 한 번만 보인다.
  const libero = positionGuide('DF').find((e) => e.id === 'libero')!;
  expect(libero.synergies.filter((s) => s.id === 'back_three')).toHaveLength(1);
  expect(getActiveRng().getState()).toEqual(before);
});
it('save explanation uses the existing trimmed name boundaries', () => {
  expect(teamNameIssues('  ', '감독').name).toBeTruthy();
  expect(teamNameIssues('구단', ' ').manager).toBeTruthy();
  expect(teamNameIssues('가'.repeat(TEAM_NAME_MAX + 1), '감독').name).toBeTruthy();
  expect(teamNameIssues('구단', '가'.repeat(MANAGER_NAME_MAX + 1)).manager).toBeTruthy();
  expect(teamNameIssues('  구단  ', ' 감독 ')).toEqual({ name: '', manager: '' });
});
