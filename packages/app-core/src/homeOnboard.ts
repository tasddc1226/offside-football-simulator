// T-11-864b 홈 '오늘 할 3가지' 카드 불러오기. 출석 블록 · 홈 순서가 부르는 것과 같은 메모 조회(fetchAttendance)라 새 요청이 없다.
// 웹은 첫 화면 번들 밖(HomeOnboarding 지연 청크)에서 부른다.
import { latestBalance } from '@offside/game/balance';
import { loadHOF } from '@offside/game/hof-store';
import { hasKey } from '@offside/game/storage';
import { fetchAttendance } from './api/attendance';
import {
  markOnboardOld,
  noteOnboardView,
  onboardBeforeTeam,
  onboardView,
  readOnboardLocal,
  type OnboardView,
} from './onboarding';

export const onboardingOpen = (values = latestBalance().values): boolean =>
  values.onboardingOpen >= 1;

export async function loadHomeOnboard(): Promise<OnboardView | null> {
  const v = await readHomeOnboard();
  // T-11-900 첫날 팝업 정리(제휴 팝업 · 하루 팝업 1개 · 업적 토스트)가 이 값을 본다.
  noteOnboardView(v);
  return v;
}

/**
 * T-11-900 제휴 팝업을 띄워도 되는가. 새 사용자 안내가 떠 있고 아직 첫 팀을 만들기 전이면(비로그인 기기는 안내 3일 동안) 띄우지 않는다.
 * 홈 안내와 같은 메모 조회(출석)라 새 요청이 없다. onboardingOpen 0이면 안내가 없어 원래대로 띄운다.
 */
export async function partnerAllowed(): Promise<boolean> {
  try {
    await loadHomeOnboard();
  } catch {
    return true;
  }
  return !onboardBeforeTeam();
}

async function readHomeOnboard(): Promise<OnboardView | null> {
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
