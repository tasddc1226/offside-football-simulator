// T-11-850 홈 스타터팩 카드(제3기 리그 개막 주말). 밸런스 starterHomeCard와 기간(contracts STARTER_HOME_FROM ~ UNTIL)이 열렸고
// 로그인한 구단주일 때만 서버에 자격을 묻는다. 기간 밖에서는 요청하지 않고, 산 계정 · 살 수 없는 계정은 카드가 스스로 숨는다.
import { useSyncExternalStore, useState } from 'react';
import { useSnapshot } from 'valtio';
import { isMember } from '@offside/app-core/account';
import { starterHomeOpen } from '@offside/contracts/starter-pack';
import { latestBalance, subscribeLatestBalance } from '@offside/game/balance';
import { accountCache } from '../../store';
import { StarterPackCard } from '../owner/StarterPackCard';

/** 닫으면 앱을 다시 열 때까지 홈에 다시 두지 않는다. */
let closedThisRun = false;
const homeMode = () => latestBalance().values.starterHomeCard;

export function HomeStarter() {
  const { value: profile } = useSnapshot(accountCache);
  const mode = useSyncExternalStore(subscribeLatestBalance, homeMode);
  const [closed, setClosed] = useState(closedThisRun);
  if (closed || !profile || profile === 'error' || !isMember(profile)) return null;
  if (!starterHomeOpen(new Date().toISOString(), mode)) return null;
  return (
    <StarterPackCard
      place="home"
      onClose={() => {
        closedThisRun = true;
        setClosed(true);
      }}
    />
  );
}
