// T-11-865c 기록실 데일리 탭(웹 daily/DailyTab.svelte). 오늘의 커리어가 열려 있으면 '같은 선수'(오늘의 커리어 순위) · '자유 커리어'
// (오늘의 랭킹, T-11-723) 두 칸으로 나눈다. 닫혀 있으면(dailyOpen 0) 칸 없이 오늘의 랭킹 그대로다. today는 홈 칸과 같은 메모를 쓴다.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSnapshot } from 'valtio';
import type { DailyTodayResponse } from '@offside/contracts';
import { fetchDailyToday } from '@offside/app-core/api/daily';
import type { DailySeg } from '@offside/app-core/state';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { appState } from '../../store';
import { Opt, Txt } from '../../ui';
import DailyRank from './DailyRank';
import DailySame from './DailySame';

export default function DailyTab() {
  const { hof } = useSnapshot(appState);
  // undefined = 아직 모름, null = 못 받음(닫힌 것처럼 그린다).
  const [t, setT] = useState<DailyTodayResponse | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void fetchDailyToday().then((r) => live && setT(r.ok ? r.data : null));
    return () => {
      live = false;
    };
  }, []);
  if (t === undefined) return null;
  if (!t?.open) return <DailyRank />;
  const seg: DailySeg = hof.dailySeg ?? 'same';
  const pick = (s: DailySeg) => {
    appState.hof = { ...appState.hof, dailySeg: s };
  };
  return (
    <View style={{ gap: 12 }} testID="daily-tab">
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={L.segLabel}
        style={{ flexDirection: 'row', gap: 8 }}
      >
        {(['same', 'free'] as const).map((s) => (
          <Opt
            key={s}
            selected={seg === s}
            onPress={() => pick(s)}
            testID={`daily-seg-${s}`}
            style={{ flex: 1 }}
          >
            <Txt bold center>
              {s === 'same' ? L.segSame : L.segFree}
            </Txt>
          </Opt>
        ))}
      </View>
      <Txt v="sm" tone="muted" testID="daily-seg-lead">
        {seg === 'same' ? L.segSameLead : L.segFreeLead}
      </Txt>
      {seg === 'same' ? <DailySame today={t} /> : <DailyRank />}
    </View>
  );
}
