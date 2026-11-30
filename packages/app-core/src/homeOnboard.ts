// T-11-864b 홈 '오늘 할 3가지' 카드 불러오기. 출석 블록 · 홈 순서가 부르는 것과 같은 메모 조회(fetchAttendance)라 새 요청이 없다.
// 웹은 첫 화면 번들 밖(HomeOnboarding 지연 청크)에서 부른다.
import { latestBalance } from '@offside/game/balance';
import { loadHOF } from '@offside/game/hof-store';
import { hasKey } from '@offside/game/storage';
import { fetchAttendance } from './api/attendance';
import { onboardView, readOnboardLocal, type OnboardView } from './onboarding';

export const onboardingOpen = (values = latestBalance().values): boolean =>
  values.onboardingOpen >= 1;

export async function loadHomeOnboard(): Promise<OnboardView | null> {
  if (!onboardingOpen()) return null;
  const retired = loadHOF().length > 0;
  const local = readOnboardLocal(retired || hasKey('ft_save'));
  if (local.closed) return null;
  return onboardView(await fetchAttendance(), local, retired, true);
}
