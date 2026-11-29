// T-11-850 홈 스타터팩 카드(제3기 리그 개막 주말). 밸런스 starterHomeCard와 기간(contracts STARTER_HOME_FROM ~ UNTIL)이 열렸고
// 로그인한 구단주일 때만 서버에 자격을 묻는다. 기간 밖에서는 요청하지 않고, 산 계정 · 살 수 없는 계정은 카드가 스스로 숨는다.
import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useSnapshot } from 'valtio';
import { isMember } from '@offside/app-core/account';
import {
  STARTER_HOME_FROM,
  STARTER_HOME_UNTIL,
  starterHomeOpen,
} from '@offside/contracts/starter-pack';
import { latestBalance, subscribeLatestBalance } from '@offside/game/balance';
import { syncStarterPack } from '../../platform/starterPack';
import { accountCache } from '../../store';
import { useOnPull } from '../../ui/refresh';
import { StarterPackCard } from '../owner/StarterPackCard';

/** 닫은 계정. 앱을 다시 열 때까지 그 계정의 홈에 다시 두지 않는다(다른 계정으로 바꾸면 다시 보인다). */
let closedFor: string | null = null;
const homeMode = () => latestBalance().values.starterHomeCard;
/** setTimeout 상한(약 24.8일)보다 길게 잡지 않는다. */
const MAX_WAIT = 2 ** 31 - 1;

export function HomeStarter() {
  const { value: profile } = useSnapshot(accountCache);
  const mode = useSyncExternalStore(subscribeLatestBalance, homeMode);
  const [tick, redraw] = useReducer((n: number) => n + 1, 0);
  // 홈은 계속 붙어 있으므로 기간이 열리고 닫히는 순간과 앱으로 돌아올 때 다시 그린다.
  useEffect(() => {
    const now = Date.now();
    const next = [STARTER_HOME_FROM, STARTER_HOME_UNTIL]
      .map((at) => Date.parse(at))
      .find((at) => at > now);
    const timer =
      next === undefined ? null : setTimeout(redraw, Math.min(next - now + 1000, MAX_WAIT));
    const sub = AppState.addEventListener('change', (s) => s === 'active' && redraw());
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [tick]);
  const member = !!profile && profile !== 'error' && isMember(profile);
  const open =
    member && closedFor !== profile.id && starterHomeOpen(new Date().toISOString(), mode);
  // 홈을 당겨 새로고침하면 자격을 다시 묻는다(살 수 없다는 답을 받은 지 하루가 안 됐으면 묻지 않는다).
  useOnPull(() => (open ? syncStarterPack() : undefined));
  if (!open) return null;
  const id = profile.id;
  return (
    <StarterPackCard
      place="home"
      onClose={() => {
        closedFor = id;
        redraw();
      }}
    />
  );
}
