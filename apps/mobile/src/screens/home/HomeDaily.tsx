// T-11-865 홈 '오늘의 커리어' 칸(웹 daily/HomeDaily.svelte). 열려 있을 때만 보인다(밸런스 dailyOpen). 홈을 열 때 today를 부른다(1분 메모 · 엣지 캐시).
// 그날 선수는 소개 화면에서 보인다(홈 칸은 선수를 만드는 엔진을 불러오지 않는다).
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { DailyTodayResponse } from '@offside/contracts';
import { fetchDailyToday } from '@offside/app-core/api/daily';
import { dailyStateFor, pruneDaily } from '@offside/app-core/dailyStore';
import { dailyLeftText } from '@offside/app-core/dailyClock';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { openDailyBoard } from '../../game/daily';
import { Card, Pill, Press, Txt } from '../../ui';

export function HomeDaily() {
  const [t, setT] = useState<DailyTodayResponse | null>(null);
  useEffect(() => {
    // 지난날 판(받는 시간이 지난 것)은 홈을 열 때 지운다.
    pruneDaily();
    void fetchDailyToday().then((r) => setT(r.ok ? r.data : null));
  }, []);
  if (!t?.open) return null;
  const local = dailyStateFor(t.day);
  return (
    <Press testID="home-daily" accessibilityRole="button" onPress={openDailyBoard}>
      <Card>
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
        <Txt v="sm" tone="muted">
          {t.challenge ? L.players({ n: t.players.toLocaleString() }) : L.preparing}
        </Txt>
      </Card>
    </Press>
  );
}
