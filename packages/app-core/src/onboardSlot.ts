// T-11-900 홈 안내 카드 자리 판정. 웹 첫 화면 번들(Home.svelte)이 부르므로 아무것도 import하지 않는다(onboarding.ts는 지연 청크).
export const ONBOARD_KEY = 'ft_onboard';
export const ONBOARD_UNTIL_KEY = 'ft_onboard_until';
export const ONBOARD_DAYS = 3;
const DAY = 86_400_000;

type Reader = Pick<Storage, 'getItem'>;
const browserStorage = (): Reader | undefined =>
  typeof localStorage === 'undefined' ? undefined : localStorage;

/**
 * 홈이 안내 카드 자리를 미리 비워 둘지(카드가 지연 청크 · 출석 조회 뒤에 들어와 아래를 밀지 않게). 기기 저장값만 본다.
 * 지난 방문의 안내 끝 시각(ft_onboard_until)이 남았거나, 처음 온 기기(세이브 · 명예의 전당 없음)거나, 비로그인 안내 3일 안이면 true.
 * 틀려도 자리가 접힐 뿐이다(서버가 안내를 주지 않는 구단주 · onboardingOpen 0). 저장소가 없으면(서버 렌더) false.
 */
export function onboardLikely(
  now: number = Date.now(),
  s: Reader | undefined = browserStorage(),
): boolean {
  if (!s) return false;
  try {
    const until = s.getItem(ONBOARD_UNTIL_KEY);
    if (until !== null) return Number(until) > now;
    const raw = s.getItem(ONBOARD_KEY);
    if (!raw) return s.getItem('ft_save') === null && s.getItem('ft_hof') === null;
    const cur = JSON.parse(raw) as { seen?: unknown; closed?: boolean };
    if (cur.closed || typeof cur.seen !== 'string' || cur.seen === 'old') return false;
    return Date.parse(cur.seen) + ONBOARD_DAYS * DAY > now;
  } catch {
    return false;
  }
}
