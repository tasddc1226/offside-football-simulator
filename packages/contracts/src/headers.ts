export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
export const IF_MATCH_HEADER = 'If-Match';
export const AUTHORIZATION_HEADER = 'Authorization';
export const REQUEST_ID_HEADER = 'X-Request-Id';
export const CONTENT_TYPE_HEADER = 'Content-Type';

/** 07 "공통 규칙": Access-Control-Allow-Headers에 포함해야 하는 커스텀 헤더. */
export const CORS_ALLOWED_HEADERS = [
  AUTHORIZATION_HEADER,
  IF_MATCH_HEADER,
  IDEMPOTENCY_KEY_HEADER,
  CONTENT_TYPE_HEADER,
  REQUEST_ID_HEADER,
  'X-Upload-Revision',
] as const;

/** Access-Control-Expose-Headers. 클라이언트가 응답에서 읽어야 하는 커스텀 헤더. */
export const CORS_EXPOSED_HEADERS = [REQUEST_ID_HEADER, 'Retry-After'] as const;

/** 07 "공통 규칙": 요청 본문 상한 1MB. */
export const REQUEST_BODY_MAX_BYTES = 1_048_576;
/** T-11-599 클럽 커스텀 동기화(PUT /v1/club-custom)만 엠블럼 이미지 합계(1.4MB)와 이름·색이 들어가게 더 받는다. */
export const CLUB_CUSTOM_BODY_MAX_BYTES = 1_600_000;
export const CLUB_CUSTOM_PATH = '/v1/club-custom';
/** T-11-684 대회 · 수상 이름과 리그 · 대회 로고 동기화. 로고 이미지가 실려 구단 꾸미기와 같은 본문 한도를 쓴다. */
export const COMP_CUSTOM_PATH = '/v1/comp-custom';
