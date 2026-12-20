#!/usr/bin/env node
// 운영 배포(deploy-production.yml)와 같은 모양의 공개 설정으로 빌드한 뒤 첫 화면 예산을 잰다(PR CI·전체 검증용).
// 분석·픽셀 설정이 없는 e2e용 빌드는 운영보다 ~0.1KB 작게 재져, PR은 통과하고 운영 배포의 번들 검사에서 멈춘 적이 있다(#618).
// 분석·픽셀 ID는 production 환경 변수라 PR CI에서 못 읽는다 — 번들 크기는 값이 아니라 설정 유무로 갈리므로 길이가 같은
// 가짜 값을 쓴다(실제 값과 0.01KB 이내). 운영에 새 VITE_ 설정을 더하면 여기도 함께 더한다.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PRODUCTION_SHAPE = {
  VITE_PORTRAITS: '1',
  VITE_WINGER_PLAYTEST: 'sample',
  VITE_PUBLIC_SITE_URL: 'https://offside-lab.com',
  VITE_ENABLE_SEARCH_INDEXING: 'true',
  VITE_API_BASE_URL: 'https://api.offside-lab.com',
  VITE_GA4_MEASUREMENT_ID: 'G-BUNDLE0000',
  VITE_GA4_HOSTNAME: 'offside-lab.com',
  VITE_META_PIXEL_ID: '000000000000000',
  // Synthetic values exercise the optional acquisition path without production traffic.
  VITE_ACQUISITION_ENABLED: 'true',
  VITE_APPLE_PROVIDER_TOKEN: '123456',
  // 사업자 정보(VITE_ 아님)는 푸터 지연 청크에만 들어간다. 모양만 맞춘 가짜 값으로 그 사실을 같이 잰다.
  BUSINESS_INFO: JSON.stringify({
    name: 'Offside Lab',
    owner: 'Hong Gildong',
    regNo: '000-00-00000',
    mailOrderNo: '2026-Gyeonggi-Gwangmyeong-0000',
    address: '00 Offside-ro, Gwangmyeong-si, Gyeonggi-do',
    phone: '010-0000-0000',
  }),
};
const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// T-11-967 가짜 설정 빌드는 운영보다 ~0.02KB 작게 재진다(#1408: PR 150.00KB 통과 → 운영 150.02KB 실패). 0.1KB 여유를 요구한다.
const env = {
  ...process.env,
  ...PRODUCTION_SHAPE,
  BUNDLE_MARGIN_KB: process.env.BUNDLE_MARGIN_KB ?? '0.1',
};
execFileSync('pnpm', ['run', 'build'], { cwd, env, stdio: 'inherit' });
execFileSync('node', ['scripts/check-bundle.mjs'], { cwd, env, stdio: 'inherit' });
