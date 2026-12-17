// T-11-865 홈 '오늘의 커리어' 칸(웹 daily/HomeDaily.svelte). 열려 있을 때만 보인다(밸런스 dailyOpen). 홈을 열 때 today를 부른다(1분 메모 · 엣지 캐시).
// T-11-970 히어로 바로 아래에 두고, 누르면 순위표를 거치지 않고 소개(진행 중이면 그 판, 끝냈으면 결과)로 간다. 포지션은 시드에서
// 가볍게 뽑는다(daily-pos) — 홈 칸은 선수를 만드는 엔진을 부르지 않는다.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { DailyTodayResponse } from '@offside/contracts';
import { fetchDailyToday } from '@offside/app-core/api/daily';
import { dailyStateFor, pruneDaily } from '@offside/app-core/dailyStore';
import { dailyTileOff, rememberDailyTile } from '@offside/app-core/dailyTileOff';
import { dailyLeftText, dailyTileText } from '@offside/app-core/dailyClock';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { trackFunnel } from '../../analytics';
import { openDailyTile } from '../../game/daily';
import { go } from '../../game/nav';
import { rem } from '../../theme/type';
import { Card, Pill, Press, Txt } from '../../ui';
import { Skeleton } from '../../ui/Skeleton';

const TILE_REM = 6.1; // 안쪽 여백 40 + 본문 한 줄 + 사이 10 + 작은 글 한 줄. 뼈대는 위아래 여백 4씩을 뺀 높이로 그린다.

export function HomeDaily() {
  // undefined = 아직 모름(같은 높이의 뼈대를 둔다 — 히어로 바로 아래라 늦게 들어오면 아래 전체가 밀린다). null = 불러오지 못함: 잡아 둔
  // 자리에 안내를 보이고, 누르면 소개 화면이 다시 불러온다. 지난번에 닫혀 있었으면(off) 자리를 잡지 않는다.
  const [off] = useState(dailyTileOff);
  const [t, setT] = useState<DailyTodayResponse | null | undefined>(undefined);
  const busy = useRef(false);
  useEffect(() => {
    // 지난날 판(받는 시간이 지난 것)은 홈을 열 때 지운다.
    pruneDaily();
    void fetchDailyToday().then((r) => {
      setT(r.ok ? r.data : null);
      if (r.ok) rememberDailyTile(r.data.open);
    });
  }, []);
  const local = t ? dailyStateFor(t.day) : 'none';
  const shown = !!t?.open;
  useEffect(() => {
    if (shown) trackFunnel({ kind: 'daily', action: 'tile_view', state: local });
  }, [shown, local]);
  if (!t) {
    if (off) return null;
    if (t === undefined) return <Skeleton height={rem(TILE_REM) - 8} />;
    return (
      <Press testID="home-daily-retry" accessibilityRole="button" onPress={() => go('daily')}>
        <Card style={{ minHeight: rem(TILE_REM), justifyContent: 'center' }}>
          <Txt bold>{L.title}</Txt>
          <Txt v="sm" tone="muted">
            {L.loadFailed}
          </Txt>
        </Card>
      </Press>
    );
  }
  if (!t.open) return null;
  async function press(today: DailyTodayResponse) {
    if (busy.current) return;
    busy.current = true;
    trackFunnel({ kind: 'daily', action: 'tile_press', state: local });
    try {
      await openDailyTile(today);
    } finally {
      busy.current = false;
    }
  }
  return (
    <Press testID="home-daily" accessibilityRole="button" onPress={() => void press(t)}>
      <Card style={{ minHeight: rem(TILE_REM), justifyContent: 'center' }}>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Txt bold>{L.title}</Txt>
            {local !== 'none' ? <Pill>{local === 'playing' ? L.resume : L.seeResult}</Pill> : null}
          </View>
          <Txt v="sm" tone="muted" num>
            {L.left({ t: dailyLeftText(t.endsAt) })}
          </Txt>
        </View>
        <Txt v="sm" tone="muted" testID="home-daily-line">
          {dailyTileText(t)}
        </Txt>
      </Card>
    </Press>
  );
}
