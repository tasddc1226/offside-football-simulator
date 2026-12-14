// T-11-860 길드(웹 guild/Guild.svelte). 내 구단 화면의 '길드' 칸으로 연다(밸런스 guildOpen이 켜졌을 때만). 열 때 내 길드
// 상태(/v1/guilds/me, 메모 1분)만 받는다. 길드가 없으면 찾기 · 만들기, 있으면 채팅 · 길드원 · 정보. 찾기 목록 · 길드원 카드 ·
// 채팅은 그 탭을 열 때만 부른다. 내 길드는 탭마다 화면 전체를 쓰는 같은 틀(GuildHome)이라 이 화면의 Screen · 이전으로 바를 그리지 않는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import { fetchGuildMe, type GuildMeResponse } from '@offside/app-core/api/guild';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { trackFunnel } from '../../analytics';
import { LoadState } from '../../components/LoadState';
import { go } from '../../game/nav';
import { sheetState } from '../../store';
import { ActionBar, BackBar, Btn, Card, Screen, Topbar, Txt } from '../../ui';
import { setScreenBack } from '../../ui/screenBack';
import { LoginButtons } from '../owner/LoginButtons';
import { GuildCreate, GuildFind } from './GuildFind';
import { GuildHome, type GuildHomeTab } from './GuildHome';
import { GuildMission } from './GuildMission';
import { GuildRank } from './GuildRank';
import { GuildTabs } from './GuildTabs';
import { ResultState } from '../../ui/ResultState';

export default function Guild() {
  const [me, setMe] = useState<GuildMeResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<'find' | 'create' | 'rank'>('find');
  const [homeTab, setHomeTab] = useState<GuildHomeTab>('chat');
  const [browse, setBrowse] = useState(false);
  const alive = useRef(true);
  const load = useCallback(async () => {
    setFailed(false);
    const r = await fetchGuildMe();
    if (!alive.current) return;
    if (r.ok) {
      setMe(r.data);
      // 길드를 나갔거나 내보내졌으면 '다른 길드 보기'도 닫는다(다시 들어가면 내 길드부터 보인다).
      if (!r.data.guild) setBrowse(false);
      if (r.data.open) trackFunnel({ kind: 'guild', action: 'view' });
    } else setFailed(true);
  }, []);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);
  const reload = () => void load();
  const full = !!(me?.open && me.owner && me.guild);
  // T-11-929 순위 탭을 보던 중 다시 받은 상태에 rankOpen이 없으면 찾기로 돌린다.
  const shownTab = tab === 'rank' && !me?.rankOpen ? 'find' : tab;
  // T-11-891 길드원도 내 길드 정보 탭의 '다른 길드 보기'로 찾기 목록을 본다(가입 · 신청은 GuildFind가 숨긴다). 이 화면 안 상태라
  // 방문 기록에 쌓지 않고, 아래 '내 길드로 돌아가기'나 시스템 뒤로 가기 · iOS 가장자리 밀기로 내 길드로 돌아간다.
  const browsing = full && browse;
  useEffect(() => {
    if (!browsing) return;
    const close = () => setBrowse(false);
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // 열린 시트는 앱 루트가 먼저 닫는다.
      if (sheetState.open) return false;
      close();
      return true;
    });
    // iOS 가장자리 밀기도 같은 동작(EdgeSwipeBack이 screenBack을 먼저 본다).
    const off = setScreenBack(close);
    return () => {
      sub.remove();
      off();
    };
  }, [browsing]);

  if (full && me && !browse)
    return (
      <GuildHome
        me={me}
        tab={homeTab}
        onTab={setHomeTab}
        onchange={reload}
        onBrowse={() => setBrowse(true)}
      />
    );
  return (
    <Screen
      footer={
        browsing ? (
          <ActionBar>
            <Btn block testID="guild-browse-back" onPress={() => setBrowse(false)}>
              {L.backToMine}
            </Btn>
          </ActionBar>
        ) : (
          <BackBar testID="guild-back" fallback={() => go('owner')} />
        )
      }
    >
      <Topbar />
      <Txt v="h1" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>
        {browsing ? L.browseTitle : L.title}
      </Txt>
      <LoadState
        status={failed ? 'error' : me ? 'ready' : 'loading'}
        failText={L.loadFail}
        retry={reload}
        rows={4}
      >
        {!me ? null : browsing ? (
          <GuildFind me={me} onchange={reload} oncreate={() => {}} />
        ) : !me.open ? (
          <Card testID="guild-closed">
            <Txt tone="muted">{L.closedTitle}</Txt>
          </Card>
        ) : !me.owner ? (
          <>
            <Card testID="guild-login">
              <ResultState
                variant="loginGate"
                body={L.loginLead}
                compact
                action={<LoginButtons back={{ guild: true }} place="guild" onDone={reload} />}
              />
            </Card>
            {/* T-11-892 로그인하지 않아도 길드 목록은 본다(가입 · 신청 버튼은 GuildFind가 숨긴다). */}
            <GuildFind me={me} onchange={reload} oncreate={() => {}} />
          </>
        ) : (
          <>
            {/* 길드를 떠났어도 지난주 보상은 받는다. */}
            <GuildMission me={me} part="reward" onchange={reload} />
            <GuildTabs
              tabs={[
                { key: 'find', label: L.tabFind },
                { key: 'create', label: L.tabCreate },
                // T-11-929 순위 탭은 서버가 rankOpen을 실을 때만(밸런스 guildLevel · guildRank).
                ...(me.rankOpen ? [{ key: 'rank' as const, label: L.tabRank }] : []),
              ]}
              value={shownTab}
              label={L.title}
              onPick={setTab}
            />
            {shownTab === 'find' ? (
              <GuildFind me={me} onchange={reload} oncreate={() => setTab('create')} />
            ) : shownTab === 'rank' ? (
              <GuildRank mine={null} />
            ) : (
              <GuildCreate me={me} onchange={reload} />
            )}
          </>
        )}
      </LoadState>
    </Screen>
  );
}
