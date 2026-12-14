import { LOAN_NAME, YOUTH_NAME } from '@offside/contracts/owner-team';
import { describe, expect, it } from 'vitest';
import { anonText } from './anon.js';

describe('anonText', () => {
  it('T-11-901 임대 선수 표기를 요청 언어로 옮긴다', () => {
    expect(anonText(LOAN_NAME, 'ko')).toBe(LOAN_NAME);
    expect(anonText(LOAN_NAME, 'en')).toBe('Loan player');
    expect(anonText(LOAN_NAME, 'ja')).toBe('期限付き選手');
    expect(anonText(LOAN_NAME, 'zh')).toBe('租借球員');
    expect(anonText(YOUTH_NAME, 'en')).toBe('Youth player');
  });
});
