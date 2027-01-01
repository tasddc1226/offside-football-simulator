// T-11-864a 팀 화면 머리의 '구간 n위' 한 줄(웹 team/TeamHead.svelte의 tm-group-rank). 서버가 센 보고 있는 시즌 팀의 OVR 구간 순위
// (루키면 루키 순위도)를 보이고, 누르면 기록실 팀 랭킹을 그 탭으로 연다. 밸런스로 닫혔거나 랭킹 밖이면 그리지 않는다.
import { RADIUS } from '@offside/app-core/design-tokens';
import { View } from 'react-native';
import { hofStart } from '@offside/app-core/state';
import { groupRankHof, groupRankLine, type GroupRank } from '@offside/app-core/teamRankGroup';
import { teamRankGroupText as L } from '@offside/app-core/i18n/ko/teamRankGroup';
import { trackFunnel } from '../../analytics';
import { go } from '../../game/nav';
import { appState } from '../../store';
import { useColors } from '../../theme/useColors';
import { Press, Txt } from '../../ui';

export function TeamGroupRank({
  rank,
  season,
}: {
  rank: GroupRank | null | undefined;
  season: number;
}) {
  const c = useColors();
  const line = groupRankLine(rank);
  if (!rank || !line) return null;
  const open = () => {
    const hof = groupRankHof(rank, season);
    appState.hof = { ...hofStart(), ...hof };
    trackFunnel({ kind: 'rank_group', group: hof.teamGroup, from: 'team' });
    go('hof');
  };
  return (
    <Press testID="team-group-rank" accessibilityLabel={L.homeAria({ line })} onPress={open}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 44,
          paddingHorizontal: 12,
          borderWidth: 1,
          borderColor: 'transparent',
          backgroundColor: c.surface2,
          borderRadius: RADIUS.sm,
        }}
      >
        <Txt v="sm" bold num numberOfLines={1} style={{ flex: 1 }}>
          {line}
        </Txt>
        <Txt tone="muted">›</Txt>
      </View>
    </Press>
  );
}
