// T-11-869 웹은 PNG와 픽셀이 같은 무손실 WebP를 받는다(약 40% 작다). 앱은 PNG만 읽는다.
// 크롬은 반투명 픽셀(삭발 머리 0.65)만 미리 곱한 알파로 풀어 색이 1~2 차이 난다. 눈으로는 같다.
const sources = import.meta.glob('../../../../packages/game/assets/avatar-layers/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const warned = new Set<string>();
/** 그림 주소. 없는 그림이면 undefined — 화면 전체를 멈추지 않고 그 선수 자리만 비운다. */
export function avatarImageUrl(source: string): string | undefined {
  const url = sources[`../../../../packages/game/assets/avatar-layers/${source}.webp`];
  if (!url && !warned.has(source)) {
    warned.add(source);
    console.warn(`avatar image missing: ${source}`);
  }
  return url;
}
