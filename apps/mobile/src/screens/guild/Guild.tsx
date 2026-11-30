// T-11-860 길드(웹 guild/Guild.svelte). 내 구단 화면의 '길드' 칸으로 연다(밸런스 guildOpen이 켜졌을 때만). 열 때 내 길드
// 상태(/v1/guilds/me, 메모 1분)만 받는다. 길드가 없으면 찾기 · 만들기, 있으면 채팅 · 길드원 · 관리. 찾기 목록 · 길드원 카드 ·
// 채팅은 그 탭을 열 때만 부른다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { fetchGuildMe, type GuildMeResponse } from '@offside/app-core/api/guild';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { trackFunnel } from '../../analytics';
import { LoadState } from '../../components/LoadState';
import { go } from '../../game/nav';
import { BackBar, Card, Screen, Topbar, Txt } from '../../ui';
import { LoginButtons } from '../owner/LoginButtons';
import { TabOpt } from '../board/parts';
import { GuildCreate, GuildFind } from './GuildFind';
import { GuildHome } from './GuildHome';
import { GuildMission } from './GuildMission';

export default function Guild() {
  const [me, setMe] = useState<GuildMeResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<'find' | 'create'>('find');
  const alive = useRef(true);
  const load = useCallback(async () => {
    setFailed(false);
    const r = await fetchGuildMe();
    if (!alive.current) return;
    if (r.ok) {
      setMe(r.data);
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

  return (
    <Screen footer={<BackBar testID="guild-back" fallback={() => go('owner')} />}>
      <Topbar />
      <Txt v="h1" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>
        {L.title}
      </Txt>
      <LoadState
        status={failed ? 'error' : me ? 'ready' : 'loading'}
        failText={L.loadFail}
        retry={reload}
        rows={4}
      >
        {!me ? null : !me.open ? (
          <Card testID="guild-closed">
            <Txt tone="muted">{L.closedTitle}</Txt>
          </Card>
        ) : !me.owner ? (
          <Card testID="guild-login">
            <Txt tone="muted">{L.loginLead}</Txt>
            <LoginButtons back={{ guild: true }} place="guild" onDone={reload} />
          </Card>
        ) : me.guild ? (
          <GuildHome me={me} onchange={reload} />
        ) : (
          <>
            {/* 길드를 떠났어도 지난주 보상은 받는다. */}
            <GuildMission me={me} onchange={reload} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <TabOpt
                  title={L.tabFind}
                  selected={tab === 'find'}
                  onPress={() => setTab('find')}
                  testID="guild-tab-find"
                />
              </View>
              <View style={{ flex: 1 }}>
                <TabOpt
                  title={L.tabCreate}
                  selected={tab === 'create'}
                  onPress={() => setTab('create')}
                  testID="guild-tab-create"
                />
              </View>
            </View>
            {tab === 'find' ? (
              <GuildFind me={me} onchange={reload} />
            ) : (
              <GuildCreate me={me} onchange={reload} />
            )}
          </>
        )}
      </LoadState>
      <Txt v="sm" tone="muted" center testID="guild-league-soon">
        {L.leagueSoon}
      </Txt>
    </Screen>
  );
}
