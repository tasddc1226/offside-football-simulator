import { describe, expect, it } from 'vitest';
import {
  focusApply,
  focusCardNext,
  focusFreshRun,
  focusOdds,
} from '@offside/contracts/focus-training';
import { ownerText as ko } from './i18n/ko/owner';
import { owner as en } from './i18n/en/owner';
import { owner as ja } from './i18n/ja/owner';
import { owner as zh } from './i18n/zh/owner';

const LANGS = [
  { lang: 'ko', owner: ko, value: '정해진 기준 비용의 절반' },
  { lang: 'en', owner: en, value: 'half of a fixed reference cost' },
  { lang: 'ja', owner: ja, value: '決められた基準費用の半分' },
  { lang: 'zh', owner: zh, value: '固定基準費用的一半' },
];

describe('집중 훈련 공개 문구 (T-11-1001)', () => {
  it('강화 가치는 가이드 두 곳과 구단 가치 설명이 네 언어 모두 같은 말로 적는다', async () => {
    for (const { lang, owner, value } of LANGS) {
      const { default: guide } = await import(`./i18n/${lang}/publicGuide.mjs`);
      const { default: page } = await import(`./i18n/${lang}/publicGuidePage.mjs`);
      expect(JSON.stringify(page(guide).guide.sections).split(value), lang).toHaveLength(3);
      expect(owner.valueInfoExcluded).toContain(value);
    }
  });

  it('문구에 적은 예외가 판정과 같다', () => {
    const card = { focus: 3, zone: 2, miss: 0 };
    // 역전형 배율은 오르거나 새로 시작하면 처음 값이다.
    const run = { start: 2, level: 2, stack: 3, tries: 3 };
    expect(focusApply('comeback', run, card, 'up').run.stack).toBe(0);
    expect(focusFreshRun(2).stack).toBe(0);
    // 집중 상태에서 친 시도는 집중력을 채우지 않는다.
    expect(focusCardNext(card, 'keep', false)).toEqual({ focus: 3, zone: 1, miss: 1 });
    // 확정 성공은 남은 집중을 쓰지 않고 1.5배도 붙지 않는다.
    const full = { ...card, miss: 15 };
    expect(focusCardNext(full, 'up', true).zone).toBe(2);
    expect(focusOdds('burst', 'normal', focusFreshRun(2), full)).toEqual(
      focusOdds('burst', 'normal', focusFreshRun(2), { ...full, zone: 0 }),
    );
  });
});
