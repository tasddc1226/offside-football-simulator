import { onSeasonSchedule, serviceSeason, teamSeasonAt } from '@offside/contracts/service-seasons';
import { isVisible, watchVisibility } from './api/liveSocket.js';
import { hasSessionHint, invalidateApiCache } from './api/client.js';
import { recapStatus } from './api/seasonRecap.js';
import { seasonRecapText as L } from './i18n/ko/seasonRecap.js';
import { ownerProfileText as P } from './i18n/ko/ownerProfile.js';
import { teamSeasonLabel } from './seasonName.js';

export type HomeRecapState = 'pending' | 'ready';
export const homeRecapLabel = (state: HomeRecapState) => ({
  title: L.title({ season: teamSeasonLabel(2) }),
  action: state === 'pending' ? P.archivePending : L.open,
});

// 홈이 열린 채로 개막하는 경우도 한 번 확인한다. 상세 기록은 진입할 때만 받는다.
export function watchHomeRecap(show: (value: HomeRecapState | null) => void) {
  let epoch = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function check() {
    const key = ++epoch;
    clearTimeout(timer);
    if (!isVisible()) return;
    const now = Date.now();
    const third = serviceSeason(3);
    const active = teamSeasonAt(new Date(now).toISOString()) === 3;
    const next = active ? third?.endsAt : third?.startsAt;
    const delay = next ? Date.parse(next) - now : 0;
    if (delay > 0) timer = setTimeout(check, Math.min(delay, 2147483647));
    if (!active || !hasSessionHint()) return show(null);
    void recapStatus(2).then((r) => {
      if (key !== epoch) return;
      show(
        !r.ok || !hasSessionHint()
          ? null
          : r.data.tier?.season === 2
            ? 'ready'
            : r.data.pendingSeason === 2
              ? 'pending'
              : null,
      );
    });
  }
  const off = onSeasonSchedule(check);
  const hide = watchVisibility(check);
  check();
  return () => {
    epoch++;
    clearTimeout(timer);
    off();
    hide();
  };
}

export function enterHomeRecap(
  state: HomeRecapState,
  app: { honorsSeason: number | null },
  go: (screen: 'recap') => void,
) {
  if (state === 'pending') {
    invalidateApiCache('/v1/owner/recap-status');
    invalidateApiCache('/v1/owner/archive');
    invalidateApiCache('/v1/owner/season-recap');
  }
  app.honorsSeason = 2;
  go('recap');
}
