#!/usr/bin/env node
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * ADR-005 의존 방향 표. 표와 같은 순서로 적는다.
 * @type {Record<string, string[]>}
 */
export const ALLOWED_DEPENDENCIES = {
  // 운영 어드민도 별도 클라이언트다. API는 HTTP로만 호출하고 계약만 공유한다.
  '@offside/admin': ['@offside/contracts'],
  '@offside/web': ['@offside/contracts', '@offside/game', '@offside/app-core'],
  // T-11-004 Expo 네이티브 앱. 웹과 같은 엔진·계약을 쓴다.
  '@offside/mobile': ['@offside/contracts', '@offside/game', '@offside/app-core'],
  // T-11-865 ADR-014 덧붙임: 데일리 시드 챌린지 판의 재현 검증에만 엔진을 쓴다(서버가 커리어를 진행하지 않는다).
  '@offside/api': ['@offside/contracts', '@offside/game'],
  // T-11-277 ADR-015 슬랙 에이전트 Worker. 운영 API · 게임 코드와 나눈다.
  '@offside/agents': [],
  // T-11-001 게임 엔진(순수 TS). 웹·앱·fulltime-sim이 함께 쓴다.
  // T-11-002 클라이언트 공용 층(앱 상태·게임 진행 액션·시트 연출·업로드 큐). 프레임워크를 모른다.
  '@offside/app-core': ['@offside/contracts', '@offside/game'],
  '@offside/game': ['@offside/contracts'],
  '@offside/contracts': [],
};

const WORKSPACE_DIRS = ['apps', 'packages'];

/**
 * ADR-005 표 밖의 공용 개발 도구 패키지. 모든 워크스페이스가 devDependency로 쓸 수 있다.
 * @type {Set<string>}
 */
const TOOLING_PACKAGES = new Set(['@offside/tsconfig', '@offside/eslint-config']);

/**
 * @param {string} pkgName
 * @param {Record<string, string> | undefined} deps
 * @param {Set<string>} allowed
 * @returns {{ package: string; dependency: string; reason?: string }[]}
 */
function checkDeps(pkgName, deps, allowed) {
  const violations = [];
  for (const dependencyName of Object.keys(deps ?? {})) {
    if (!dependencyName.startsWith('@offside/') || TOOLING_PACKAGES.has(dependencyName)) continue;

    if (!allowed.has(dependencyName)) {
      violations.push({ package: pkgName, dependency: dependencyName });
    }
  }
  return violations;
}

/**
 * @param {string} repoRoot
 * @returns {{ package: string; dependency: string; reason?: string }[]}
 */
export function findDependencyViolations(repoRoot) {
  const violations = [];

  for (const workspaceDir of WORKSPACE_DIRS) {
    const dirPath = path.join(repoRoot, workspaceDir);
    let entries;
    try {
      entries = readdirSync(dirPath, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const pkgJsonPath = path.join(dirPath, entry.name, 'package.json');

      let pkg;
      try {
        pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
      } catch {
        continue;
      }

      if (typeof pkg.name !== 'string' || !pkg.name.startsWith('@offside/')) continue;
      // apps/packages의 새 워크스페이스는 빈 의존 목록이어도 정책을 먼저 등록해야 한다.
      // 이 표는 tooling 디렉터리의 개발 도구나 외부 이름의 임시 패키지를 다루지 않는다.
      if (!Object.hasOwn(ALLOWED_DEPENDENCIES, pkg.name)) {
        violations.push({
          package: pkg.name,
          dependency: '<workspace>',
          reason: 'unregistered workspace: add an explicit dependency policy',
        });
        continue;
      }

      const allowed = new Set(ALLOWED_DEPENDENCIES[pkg.name]);

      for (const field of [
        'dependencies',
        'devDependencies',
        'peerDependencies',
        'optionalDependencies',
      ]) {
        violations.push(...checkDeps(pkg.name, pkg[field], allowed));
      }
    }
  }

  return violations;
}

function main() {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(scriptDir, '..', '..');
  const violations = findDependencyViolations(repoRoot);

  if (violations.length > 0) {
    console.error('ADR-005 의존 방향 위반:');
    for (const violation of violations) {
      const suffix = violation.reason ? ` (${violation.reason})` : '';
      console.error(`  ${violation.package} -> ${violation.dependency}${suffix}`);
    }
    process.exit(1);
  }

  console.log('lint:deps OK');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
