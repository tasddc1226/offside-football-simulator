import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENGINE_FINGERPRINTS, ENGINE_REV } from './engine-rev.js';

// 데일리 시드 챌린지 PR-0: 엔진 결과가 바뀌는 변경(결정성 스냅샷이 바뀌는 변경)은 ENGINE_REV를 함께 올려야 한다.
// 옛 판의 지문을 고치지 못하게 하는 것은 PR 검사의 .github/scripts/engine-rev-guard.mjs가 맡는다.

/** 일반 커리어 골든 + 데일리 판 골든 스냅샷 파일의 지문. */
function snapshotFingerprint(): string {
  const read = (f: string) =>
    readFileSync(new URL(`./__snapshots__/${f}`, import.meta.url), 'utf8');
  return createHash('sha256')
    .update(read('golden.test.ts.snap'))
    .update('\n')
    .update(read('daily.test.ts.snap'))
    .digest('hex')
    .slice(0, 16);
}

describe('엔진 판 (ENGINE_REV)', () => {
  it('결정성 스냅샷 지문이 지금 판의 지문과 같다', () => {
    const now = snapshotFingerprint();
    expect(
      ENGINE_FINGERPRINTS[ENGINE_REV],
      `결정성 스냅샷이 바뀌었다(지문 ${now}). 엔진 결과가 바뀌는 변경이면 engine-rev.ts의 ENGINE_REV를 ${ENGINE_REV + 1}로 올리고 ENGINE_FINGERPRINTS에 ${ENGINE_REV + 1}: '${now}'를 더한다.`,
    ).toBe(now);
  });

  it('판 번호는 1부터 빈칸 없이 이어지고 지문이 겹치지 않는다', () => {
    const revs = Object.keys(ENGINE_FINGERPRINTS).map(Number);
    expect(revs).toEqual(Array.from({ length: ENGINE_REV }, (_, i) => i + 1));
    expect(new Set(Object.values(ENGINE_FINGERPRINTS)).size).toBe(revs.length);
  });
});
