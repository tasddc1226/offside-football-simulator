// T-11-864a 홈 '내 팀 순위' 한 줄(웹 HomeTeamRank.svelte). 지금 시즌 내 팀의 OVR 구간 순위(루키면 루키 순위도)를 홈 출석 블록과
// 같은 메모 조회(GET /v1/attendance의 teamGroup)에서 읽어 새 요청을 만들지 않는다. 팀이 없거나 비로그인 · 밸런스로 닫혔으면
// 그리지 않는다. 누르면 기록실 팀 랭킹을 그 탭으로 연다.
import { useCallback, useEffect, useState } from 'react';
import { fetchAttendance } from '@offside/app-core/api/attendance';
import { hofStart } from '@offside/app-core/state';
import {
  groupRankHof,
  groupRankLine,
  rankGroupsOpen,
  type GroupRank,
} from '@offside/app-core/teamRankGroup';
import { teamRankGroupText as L } from '@offside/app-core/i18n/ko/teamRankGroup';
import { trackFunnel } from '../../analytics';
import { go } from '../../game/nav';
import { appState } from '../../store';
import { Card, Press, Row, Txt } from '../../ui';
import { useOnPull } from '../../ui/refresh';

export function HomeTeamRank() {
  const [rank, setRank] = useState<(GroupRank & { season: number }) | null>(null);
  const reload = useCallback(async () => {
    if (!rankGroupsOpen()) return setRank(null);
    const c = await fetchAttendance();
    setRank(c?.kind === 'owner' ? (c.att.teamGroup ?? null) : null);
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  useOnPull(reload);
  const line = groupRankLine(rank);
  if (!rank || !line) return null;
  const open = () => {
    const hof = groupRankHof(rank, rank.season);
    appState.hof = { ...hofStart(), ...hof };
    trackFunnel({ kind: 'rank_group', group: hof.teamGroup, from: 'home' });
    go('hof');
  };
  return (
    <Press testID="home-team-rank" accessibilityLabel={L.homeAria({ line })} onPress={open}>
      <Card style={{ paddingVertical: 14 }}>
        <Row style={{ alignItems: 'center', gap: 10 }}>
          <Txt bold>{L.homeLabel}</Txt>
          <Txt
            v="sm"
            bold
            num
            tone="accent"
            numberOfLines={1}
            style={{ flex: 1, textAlign: 'right' }}
          >
            {line}
          </Txt>
          <Txt tone="muted">›</Txt>
        </Row>
      </Card>
    </Press>
  );
}
