// 기록실(하단 메뉴, 웹 Hof.svelte) — 명예의 전당 전체 보기(100명씩 페이지 → 앱은 10명씩)와 영구결번(T-10-076), 라이브 랭킹(팀 랭킹,
// T-10-092), 구단주 랭킹(T-11-028), 시즌 BEST 11(T-11-463), 오늘의 랭킹(T-11-723)을 탭으로 오간다. 데일리 탭은 오늘의 커리어가 열려 있으면 '같은 선수' · '자유 커리어' 두 칸(T-11-865c). 팀 프로필에서는 뒤로 가기(T-11-213 스와이프·Android 뒤로)로 돌아온다.
import { shellText as S } from '@offside/app-core/i18n/ko/shell';
import { View } from 'react-native';
import { Txt, Btn } from '../../ui';
import { go } from '../../game/nav';
import { firstsText } from '@offside/app-core/i18n/ko/firsts';
import { useSnapshot } from 'valtio';
import type { HofTab } from '@offside/app-core/state';
import { AdSlot } from '../../components/AdSlot';
import { HallOfFame } from '../../components/HallOfFame';
import { GameCenterEntry } from '../../components/GameCenterEntry';
import { appState } from '../../store';
import { Screen } from '../../ui/Screen';
import { Topbar } from '../../ui/Topbar';
import { Tabs } from '../../ui/Tabs';
import RetiredWall from './RetiredWall';
import { hofText as L } from '@offside/app-core/i18n/ko/hof';
import { best11Text as B } from '@offside/app-core/i18n/ko/best11';
import Best11 from './Best11';
import DailyTab from './DailyTab';
import AchievementRanking from './team/AchievementRanking';
import TeamRanking from './team/TeamRanking';

// 문구는 그릴 때 읽어야 해서(언어 등록 뒤) 함수로 둔다.
const tabs = (): Record<HofTab, string> => ({
  legends: L.tabLegends,
  daily: L.tabDaily,
  best11: B.tab,
  rn: L.tabRn,
  teams: L.tabTeams,
  ach: L.tabAch,
});

export default function Hof() {
  const { hof } = useSnapshot(appState);
  return (
    <Screen>
      <Topbar title={S.navHof} />
      <Tabs
        tabs={(Object.entries(tabs()) as [HofTab, string][]).map(([key, label]) => ({
          key,
          label,
        }))}
        value={hof.tab}
        label={L.tabsLabel}
        onPick={(key) => {
          appState.hof.tab = key;
        }}
        testIDPrefix="hof-tab"
      />
      {hof.tab === 'rn' ? (
        <RetiredWall />
      ) : hof.tab === 'daily' ? (
        <DailyTab />
      ) : hof.tab === 'best11' ? (
        <Best11 />
      ) : hof.tab === 'teams' ? (
        <>
          <TeamRanking />
          {hof.team ? null : <AdSlot place="records-bottom" />}
        </>
      ) : hof.tab === 'ach' ? (
        <AchievementRanking />
      ) : (
        <>
          <GameCenterEntry place="hof" />
          <Txt bold>{L.playerRanks}</Txt>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Btn
              testID="hof-mine"
              onPress={() => {
                appState.playersView = 'records';
                go('players');
              }}
            >
              {L.myRecords}
            </Btn>
            <Btn testID="hof-firsts" onPress={() => go('firsts')}>
              {firstsText.title}
            </Btn>
          </View>
          <HallOfFame full />
          <AdSlot place="records-bottom" />
        </>
      )}
    </Screen>
  );
}
