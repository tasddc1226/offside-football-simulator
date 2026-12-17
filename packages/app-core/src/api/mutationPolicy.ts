/** Delivery/read bookkeeping affects its own namespace. Other mutations invalidate all reads. */
export function mutationCacheScope(path: string): string | null {
  const pathname = path.split('?')[0]!;
  if (pathname === '/v1/push/device') return '/v1/push';
  // T-11-865 오늘의 커리어 시작 · 결과는 그 화면 조회만 바꾼다.
  if (/^\/v1\/daily\/[^/]+\/(?:start|finish)$/.test(pathname)) return '/v1/daily';
  // T-11-970 시즌 진행 알림은 화면이 읽는 조회를 바꾸지 않는다(자기 주소만 비운다).
  if (/^\/v1\/daily\/[^/]+\/progress$/.test(pathname)) return pathname;
  if (/^\/v1\/notifications\/(?:read-all|[^/]+\/(?:read|interaction))$/.test(pathname))
    return '/v1/notifications';
  return null;
}
