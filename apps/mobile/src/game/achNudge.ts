// T-11-034 업적 달성 알림(웹 ui/achNudge.ts) — 판단·기록은 app-core/achNudge. 앱 루트가 표시(achDirty)가 있으면 check,
// 내 팀 업적 탭이 viewed로 본 것을 적는다.
import { createAchNudge } from '@offside/app-core/achNudge';
import { fetchAchievementNotifications } from '@offside/app-core/api/team';
import { appState, sheetState } from '../store';
import { scrollTo } from '../ui/scroll';
import { closeSheet, showSheet, toast } from './host';
import { go } from './nav';

export const achNudge = createAchNudge({
  state: appState,
  fetch: () => fetchAchievementNotifications(),
  sheetOpen: () => sheetState.open,
  showSheet: (v, buttons) => void showSheet(v, buttons),
  closeSheet,
  // T-11-900 새 사용자 안내 중에는 시트 대신 토스트.
  toast,
  openAchievements: () => {
    appState.teamView = 'achievements';
    go('team');
    scrollTo(0);
  },
});
