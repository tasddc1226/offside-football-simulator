// T-10-016 운영 도구(관리자 전용, 웹 Admin.svelte). 관리자 여부는 서버가 요청마다 다시 확인한다 — 여기서는 화면만 가린다.
import { useEffect, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { fetchBoardViewer } from '@offside/app-core/api/boards';
import { Card } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { Topbar } from '../../ui/Topbar';
import { Txt } from '../../ui/Txt';
import { Seg, TabOpt } from '../board/parts';
import AdminAdInspector from './admin/AdminAdInspector';
import AdminAutomation from './admin/AdminAutomation';
import AdminBalance from './admin/AdminBalance';
import AdminComments from './admin/AdminComments';
import AdminChatReports from './admin/AdminChatReports';
import AdminGuilds from './admin/AdminGuilds';
import AdminNameReports from './admin/AdminNameReports';
import AdminDashboard from './admin/AdminDashboard';
import AdminFunds from './admin/AdminFunds';
import AdminInvites from './admin/AdminInvites';
import AdminUsers from './admin/AdminUsers';
import AdminVoices from './admin/AdminVoices';
import { VOICE_TAB } from '@offside/app-core/admin/voices';
import AdminRevenue from './admin/AdminRevenue';
import AdminPush from './admin/AdminPush';
import AdminCupPredictions from './admin/AdminCupPredictions';
import { cupText as L } from '@offside/app-core/i18n/ko/cup';

import AdminClubStrength from './admin/AdminClubStrength';
import { T as strengthText } from '@offside/app-core/admin/club-strength';

const TABS = [
  { id: 'dashboard', label: '대시보드' },
  { id: 'users', label: '유저 조회' },
  { id: 'revenue', label: '매출' },
  { id: 'push', label: '앱 푸시' },
  {
    id: 'cup',
    get label() {
      return L.adminCupTitle;
    },
  },
  { id: 'comments', label: '신고·댓글' },
  { id: 'guilds', label: '길드' },
  // T-11-802 게임 안 '의견 보내기'로 온 글.
  { id: 'voices', label: VOICE_TAB },
  { id: 'balance', label: '밸런스' },
  { id: 'club-strength', label: strengthText.title },
  { id: 'automation', label: '자동 플레이' },
  { id: 'funds', label: '구단 자금' },
  { id: 'invites', label: '친구 초대' },
] as const;

export default function Admin() {
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('dashboard');
  const [admin, setAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    void fetchBoardViewer().then((r) => live && setAdmin(r.ok && r.data.admin));
    return () => {
      live = false;
    };
  }, []);

  return (
    <Screen>
      <Topbar />
      <Card gap={14}>
        <View>
          <Txt v="eyebrow">Admin</Txt>
          <Txt v="h1" accessibilityRole="header">
            운영 도구
          </Txt>
        </View>
        {admin === null ? (
          <Txt tone="muted" accessibilityLiveRegion="polite">
            확인하는 중…
          </Txt>
        ) : !admin ? (
          <Txt tone="muted">운영자 계정으로 로그인해야 볼 수 있어요.</Txt>
        ) : (
          <>
            <Seg cols={width < 360 ? 2 : 3} label="운영 도구">
              {TABS.map((t) => (
                <TabOpt
                  key={t.id}
                  tight
                  title={t.label}
                  selected={tab === t.id}
                  testID={`admin-tab-${t.id}`}
                  onPress={() => setTab(t.id)}
                />
              ))}
            </Seg>
            {tab === 'club-strength' ? (
              <AdminClubStrength />
            ) : tab === 'dashboard' ? (
              <AdminDashboard />
            ) : tab === 'users' ? (
              <AdminUsers />
            ) : tab === 'revenue' ? (
              <>
                <AdminAdInspector />
                <AdminRevenue />
              </>
            ) : tab === 'cup' ? (
              <AdminCupPredictions />
            ) : tab === 'push' ? (
              <AdminPush />
            ) : tab === 'comments' ? (
              <>
                <AdminChatReports />
                <AdminNameReports />
                <AdminComments />
              </>
            ) : tab === 'guilds' ? (
              <AdminGuilds />
            ) : tab === 'voices' ? (
              <AdminVoices />
            ) : tab === 'automation' ? (
              <AdminAutomation />
            ) : tab === 'funds' ? (
              <AdminFunds />
            ) : tab === 'invites' ? (
              <AdminInvites />
            ) : (
              <AdminBalance />
            )}
          </>
        )}
      </Card>
    </Screen>
  );
}
