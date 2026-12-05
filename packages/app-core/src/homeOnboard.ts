// T-11-864b 홈 '오늘 할 3가지' 카드 불러오기. 출석 블록 · 홈 순서가 부르는 것과 같은 메모 조회(fetchAttendance)라 새 요청이 없다.
// 웹은 첫 화면 번들 밖(HomeOnboarding 지연 청크)에서 부른다.
import { latestBalance } from '@offside/game/balance';
import { loadHOF } from '@offside/game/hof-store';
import { hasKey } from '@offside/game/storage';
import { fetchAttendance } from './api/attendance';
import { markOnboardOld, onboardView, readOnboardLocal, type OnboardView } from './onboarding';

export const onboardingOpen = (values = latestBalance().values): boolean =>
  values.onboardingOpen >= 1;

export async function loadHomeOnboard(): Promise<OnboardView | null> {
  if (!onboardingOpen()) return null;
  const att = await fetchAttendance();
  if (!att) return null;
  const retired = loadHOF().length > 0;
  // 기기 첫 방문 시각은 비로그인일 때만 적는다. 구단주인데 서버가 안내를 주지 않으면(가입 3일이 지남) 이 기기를 옛 기기로 적어
  // 나중에 로그아웃 · 세션 만료로 비로그인이 되어도 새 사용자 카드를 보이지 않는다.
  if (att.kind === 'owner' && !att.att.onboarding) markOnboardOld();
  const local =
    att.kind === 'guest' ? readOnboardLocal(retired || hasKey('ft_save')) : readOnboardLocal(true);
  if (local.closed) return null;
  return onboardView(att, local, retired, true);
}
