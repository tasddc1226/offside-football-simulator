import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { judge, parseEngineRev } from './engine-rev-guard.mjs';

const src = (rev, table) =>
  `export const ENGINE_REV = ${rev};\nexport const ENGINE_FINGERPRINTS: Readonly<Record<number, string>> = {\n${Object.entries(
    table,
  )
    .map(([k, v]) => `  ${k}: '${v}',`)
    .join('\n')}\n};\n`;

test('지금 engine-rev.ts를 읽는다', () => {
  const r = parseEngineRev(
    readFileSync(new URL('../../packages/game/src/engine-rev.ts', import.meta.url), 'utf8'),
  );
  assert.ok(r && r.rev >= 1 && r.fingerprints[r.rev]);
});

test('스냅샷이 바뀌었는데 판을 올리지 않으면 실패한다', () => {
  const s = src(1, { 1: 'a' });
  assert.equal(judge({ baseSrc: s, headSrc: src(1, { 1: 'b' }), snapshotChanged: true }).length, 2);
  assert.equal(judge({ baseSrc: s, headSrc: s, snapshotChanged: true }).length, 1);
});

test('판을 올리고 지문을 덧붙이면 통과한다', () => {
  assert.deepEqual(
    judge({
      baseSrc: src(1, { 1: 'a' }),
      headSrc: src(2, { 1: 'a', 2: 'b' }),
      snapshotChanged: true,
    }),
    [],
  );
});

test('옛 판 지문을 고치거나 지우면 실패한다', () => {
  assert.equal(
    judge({
      baseSrc: src(2, { 1: 'a', 2: 'b' }),
      headSrc: src(3, { 2: 'b', 3: 'c' }),
      snapshotChanged: true,
    }).length,
    1,
  );
});

test('engine-rev.ts를 처음 들이는 PR은 통과한다', () => {
  assert.deepEqual(
    judge({ baseSrc: null, headSrc: src(1, { 1: 'a' }), snapshotChanged: true }),
    [],
  );
});
