import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { avatarImagePlan, bustBox, IMAGE_HAIRS, IMAGE_SHEETS } from './avatar-image.js';
import { avatarSpec, primeAvatarSpec, retiredAvatarSpec, type AvatarSpec } from './avatar.js';
import { newGame } from './engine.js';
import { createRng, setActiveRng, getActiveRng } from './rng.js';

const base = () => primeAvatarSpec({ id: 'image-contract', lastClub: '' });
const sources = (p: ReturnType<typeof avatarImagePlan>) => p.layers.map((l) => l.source);
const names = (p: ReturnType<typeof avatarImagePlan>) => [...new Set(p.layers.map((l) => l.layer))];
describe('paper-doll avatar layer contract', () => {
  it('ships one standing atlas as an RGBA PNG with every part inside it', () => {
    // T-11-270 모션 자세는 지웠다. 선수는 서 있는 자세 한 장으로만 그린다.
    expect(Object.keys(IMAGE_SHEETS)).toEqual(['stand']);
    const sheet = IMAGE_SHEETS.stand!;
    const bytes = readFileSync(new URL('../assets/avatar-layers/stand.png', import.meta.url));
    expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    expect(bytes.readUInt32BE(16)).toBe(sheet.width);
    expect(bytes.readUInt32BE(20)).toBe(sheet.height);
    expect(bytes[25]).toBe(6); // IHDR RGBA colour type
  });
  it('draws the same base body under every hairstyle, inside the frame', () => {
    // 완전 민머리는 맨몸 머리 그대로라 머리카락 층이 없고 헤어밴드만 있다.
    for (const hairStyle of IMAGE_HAIRS)
      for (const portrait of [false, true]) {
        const plan = avatarImagePlan({ ...base(), hairStyle, band: 2 }, portrait);
        // 어깨 뒤 머리카락만 맨몸보다 먼저 그린다.
        expect(names(plan).filter((n) => !n.endsWith('-back'))[0]).toBe('base');
        if (hairStyle !== 'bald') expect(names(plan)).toContain(`hair-${hairStyle}`);
        expect(names(plan)).toContain(`band-${hairStyle}`);
        expect(names(plan)).toContain('kit');
        expect(new Set(sources(plan))).toEqual(new Set(['stand']));
        for (const l of plan.layers) {
          const sheet = IMAGE_SHEETS[l.source]!;
          expect(l.crop[0] + l.crop[2]).toBeLessThanOrEqual(sheet.width);
          expect(l.crop[1] + l.crop[3]).toBeLessThanOrEqual(sheet.height);
          expect(l.scale).toBeGreaterThan(0);
          expect(l.x).toBeGreaterThanOrEqual(-0.001);
          expect(l.y).toBeGreaterThanOrEqual(-0.001);
          expect(l.x + l.crop[2] * l.scale).toBeLessThanOrEqual(24.001);
          expect(l.y + l.crop[3] * l.scale).toBeLessThanOrEqual(32.001);
        }
      }
  });
  it('keeps the head the same size across hairstyles', () => {
    const scales = IMAGE_HAIRS.map(
      (hairStyle) => avatarImagePlan({ ...base(), hairStyle }).layers[0]!.scale,
    );
    expect(Math.max(...scales) / Math.min(...scales)).toBeLessThan(1.15);
  });
  it('layers expression, beard, colours and accessories without touching appearance data or RNG', () => {
    const sp: AvatarSpec = {
      ...base(),
      hairStyle: 'long',
      beard: 'full',
      expr: 'pain',
      gray: 0.8,
      band: 3,
      glasses: 2,
      wrist: 1,
      boots: 8,
      socks: 4,
    };
    setActiveRng(createRng(123));
    const rng = getActiveRng().getState(),
      before = JSON.stringify(sp);
    const p = avatarImagePlan(sp);
    const order = [
      'hair-long-back',
      'base',
      'kit',
      'expr-pain',
      'beard-full',
      'hair-long',
      'band-long',
      'goggles',
      'wrist',
    ];
    expect(names(p)).toEqual(order);
    expect(p.layers.filter((l) => l.filters.length).length).toBeGreaterThan(5);
    expect(JSON.stringify(sp)).toBe(before);
    expect(getActiveRng().getState()).toEqual(rng);
  });
  it('dresses goalkeepers, but not soldiers or the retirement suit', () => {
    const keeper: AvatarSpec = { ...base(), keeperKit: 2, gloves: 4, kneePads: 1 };
    const s = names(avatarImagePlan(keeper));
    expect(s).toContain('keeper');
    expect(s).not.toContain('kit');
    expect(s.indexOf('kneepads')).toBeGreaterThan(s.indexOf('keeper'));
    expect(s.indexOf('gloves')).toBeGreaterThan(s.indexOf(`hair-${keeper.hairStyle}`));
    // 0은 구단 유니폼 · 맨손이다.
    expect(names(avatarImagePlan({ ...base(), keeperKit: 0, gloves: 0 }))).toContain('kit');
    const retired = { ...retiredAvatarSpec('retired-keeper', 40), keeperKit: 2, gloves: 4 };
    expect(names(avatarImagePlan(retired))).not.toContain('gloves');
    expect(names(avatarImagePlan(retired))).toContain('suit');
  });
  it('keeps injury/retirement props and dresses soldiers', () => {
    const injured: AvatarSpec = { ...base(), acc: ['bandage', 'crutch'] };
    expect(names(avatarImagePlan(injured))).toContain('crutch');
    expect(names(avatarImagePlan(retiredAvatarSpec('retired-image', 42)))).toContain('bouquet');
    const g = newGame(
      { name: 'a', number: 9, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      7,
    );
    g.mil.serving = true;
    g.mil.type = 'army';
    const s = names(avatarImagePlan(avatarSpec(g)));
    expect(s).toContain('army');
    expect(s).not.toContain('kit');
  });
  it('retains the kit pattern and portrait viewport', () => {
    expect(avatarImagePlan(base()).layers.some((l) => l.pattern?.rects.length)).toBe(true);
    expect(avatarImagePlan(base(), true).height).toBe(21);
  });
  it('bust(T-11-870): no hairstyle, band or goggles is cut, faces stay close in size and share a chin line', () => {
    const club = primeAvatarSpec({ id: 'image-contract', lastClub: 'x', lastClubId: 'pl-1' });
    const scales = new Map<string, number>();
    const tops: number[] = [];
    for (const hairStyle of IMAGE_HAIRS)
      for (const extra of [{}, { band: 2 }, { glasses: 2 }, { band: 8, glasses: 6 }]) {
        const spec = { ...club, hairStyle, ...extra };
        const half = avatarImagePlan(spec, true);
        const bust = avatarImagePlan(spec, 'bust');
        expect([bust.width, bust.height]).toEqual([24, 24]);
        expect(names(bust)).toEqual(names(half));
        // 모든 층이 같은 배율로 커진다(앱 합성은 한 배율을 가정한다).
        const k = bust.layers[0]!.scale / half.layers[0]!.scale;
        expect(k).toBeGreaterThan(1.05);
        for (const [i, l] of bust.layers.entries())
          expect(l.scale / half.layers[i]!.scale).toBeCloseTo(k, 6);
        // 머리카락(앞 · 뒤) · 헤어밴드 · 고글 조각은 칸 안(위 · 왼 · 오른)에 다 들어온다.
        for (const l of bust.layers.filter((l) => /^(hair-|band-)|^goggles$/.test(l.layer))) {
          expect(l.x).toBeGreaterThanOrEqual(0.5);
          if (!l.layer.endsWith('-back')) expect(l.y).toBeGreaterThanOrEqual(0.5);
          expect(l.x + l.crop[2] * l.scale).toBeLessThanOrEqual(23.5);
        }
        if (bust.crest) expect(bust.crest.y + bust.crest.size).toBeLessThanOrEqual(24);
        // 같은 머리 모양은 밴드 · 고글을 써도 얼굴 크기가 같다.
        const base = bust.layers.find((l) => l.layer === 'base')!;
        expect(scales.get(hairStyle) ?? base.scale).toBeCloseTo(base.scale, 6);
        scales.set(hairStyle, base.scale);
        const kit = bust.layers.find((l) => l.layer === 'kit')!;
        tops.push(kit.y);
      }
    // 얼굴 크기 차이는 16% 안쪽이고, 대부분의 머리 모양은 가장 큰 크기 그대로다.
    const all = [...scales.values()],
      max = Math.max(...all);
    expect(Math.min(...all) / max).toBeGreaterThan(0.84);
    expect(all.filter((v) => v > max * 0.999).length).toBeGreaterThanOrEqual(11);
    // 턱(상의 윗단) 높이가 같다.
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(0.2);
    expect(bustBox('afro')[1]).toBeLessThan(0);
  });
  it('rim(T-11-870) only adds the outline colour to the plan', () => {
    const { rim, ...rest } = avatarImagePlan(base(), 'bust', '#fff3cf');
    expect(rim?.color).toBe('#fff3cf');
    expect(rest).toEqual(avatarImagePlan(base(), 'bust'));
  });
});
