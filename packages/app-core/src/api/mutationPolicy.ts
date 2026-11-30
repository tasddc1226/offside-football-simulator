/** Delivery/read bookkeeping affects its own namespace. Other mutations invalidate all reads. */
export function mutationCacheScope(path: string): string | null {
  const pathname = path.split('?')[0]!;
  if (pathname === '/v1/push/device') return '/v1/push';
  // T-11-865 오늘의 커리어 시작 · 결과는 그 화면 조회만 바꾼다.
  if (/^\/v1\/daily\/[^/]+\/(?:start|finish)$/.test(pathname)) return '/v1/daily';
  if (/^\/v1\/notifications\/(?:read-all|[^/]+\/(?:read|interaction))$/.test(pathname))
    return '/v1/notifications';
  return null;
}
