// 데일리 시드 챌린지 PR-0 엔진 판 검사. 데일리 판은 기기가 남긴 입력 저널을 서버가 지금 코드로 다시 돌려 검증하므로, 엔진 결과가 바뀌는
// 변경(결정성 스냅샷이 바뀌는 변경)은 ENGINE_REV(packages/game/src/engine-rev.ts)를 올려야 한다. 이 검사가 PR diff로 지킨다:
//
// 1. 결정성 스냅샷(golden · daily)이 바뀌었으면 ENGINE_REV가 base보다 커야 한다.
// 2. base에 있던 판의 지문(ENGINE_FINGERPRINTS)은 고치거나 지우지 않는다 — 덧붙이기만 한다.
//
// 지금 판의 지문이 실제 스냅샷과 같은지는 packages/game/src/engine-rev.test.ts가 본다.
import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readChangedPaths } from './ci-scope.mjs';

export const ENGINE_REV_FILE = 'packages/game/src/engine-rev.ts';
export const SNAPSHOTS = [
  'packages/game/src/__snapshots__/golden.test.ts.snap',
  'packages/game/src/__snapshots__/daily.test.ts.snap',
];

/** engine-rev.ts 소스에서 판 번호와 지문 표를 읽는다. 없으면 null. */
export function parseEngineRev(src) {
  if (!src) return null;
  const rev = /export const ENGINE_REV = (\d+);/.exec(src);
  const table = /ENGINE_FINGERPRINTS[^=]*=\s*\{([^}]*)\}/.exec(src);
  if (!rev || !table) return null;
  const fingerprints = {};
  for (const m of table[1].matchAll(/(\d+):\s*'([^']*)'/g)) fingerprints[m[1]] = m[2];
  return { rev: Number(rev[1]), fingerprints };
}

/** 오류 문장 목록(비면 통과). */
export function judge({ baseSrc, headSrc, snapshotChanged }) {
  const base = parseEngineRev(baseSrc);
  const head = parseEngineRev(headSrc);
  if (!head)
    return headSrc
      ? [`${ENGINE_REV_FILE}에서 ENGINE_REV · ENGINE_FINGERPRINTS를 읽지 못했어요.`]
      : [];
  // engine-rev.ts를 처음 들이는 PR은 비교할 base가 없다.
  if (!base) return [];
  const errors = [];
  if (snapshotChanged && head.rev <= base.rev)
    errors.push(
      `결정성 스냅샷이 바뀌었는데 ENGINE_REV가 ${base.rev} 그대로예요. 엔진 결과가 바뀌는 변경이면 ${base.rev + 1}로 올리고 새 지문을 더하세요(데일리 판 재현 기준).`,
    );
  if (head.rev < base.rev)
    errors.push(`ENGINE_REV를 ${base.rev}에서 ${head.rev}로 내릴 수 없어요.`);
  for (const [rev, fp] of Object.entries(base.fingerprints))
    if (head.fingerprints[rev] !== fp)
      errors.push(
        `이미 나간 엔진 판 ${rev}의 지문(${fp})을 바꾸거나 지울 수 없어요. 새 판을 더하세요.`,
      );
  return errors;
}

function show(exec, sha, path) {
  try {
    return exec('git', ['show', `${sha}:${path}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

export function main(env = process.env, exec = execFileSync, log = console) {
  const base = env.CI_BASE_SHA;
  const head = env.CI_HEAD_SHA;
  if (!base || !head) {
    log.log('engine-rev-guard: CI_BASE_SHA · CI_HEAD_SHA가 없어 건너뛰어요.');
    return 0;
  }
  const changed = new Set(readChangedPaths(base, head, exec));
  const snapshotChanged = SNAPSHOTS.some((p) => changed.has(p));
  if (!snapshotChanged && !changed.has(ENGINE_REV_FILE)) return 0;
  const errors = judge({
    baseSrc: show(exec, base, ENGINE_REV_FILE),
    headSrc: show(exec, head, ENGINE_REV_FILE),
    snapshotChanged,
  });
  if (!errors.length) {
    log.log('engine-rev-guard: 통과');
    return 0;
  }
  for (const e of errors) log.error(`::error::${e}`);
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(env.GITHUB_STEP_SUMMARY, `## Engine rev guard\n\n${errors.join('\n\n')}\n`);
  return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main();
