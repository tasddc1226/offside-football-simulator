// T-11-865c 오늘의 커리어 순위표(웹 daily/DailyBoard.svelte). 로그인 구단주만, 점수 → 먼저 끝낸 순(상위 50). 확정되면 상위 판은
// 서버 재현을 거쳤고 간 길(은퇴 나이 · 시즌 · 골)이 붙는다. 화면을 열 때 한 번 부른다(공개 조회 · 1분 메모 · 엣지 캐시).
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { DailyBoardResponse } from '@offside/contracts';
import { fetchDailyBoard } from '@offside/app-core/api/daily';
import { dailyBoardAt } from '@offside/app-core/dailyStore';
import { dailyBoardView, dailyDateLabel } from '@offside/app-core/dailyView';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { goHome } from '../../game/nav';
import { useColors } from '../../theme/useColors';
import { BackBar, Card, Screen, Topbar, Txt } from '../../ui';

export default function DailyBoard() {
  const c = useColors();
  const [day] = useState(() => dailyBoardAt.day);
  const [b, setB] = useState<DailyBoardResponse | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  async function load() {
    setStatus('loading');
    const r = await fetchDailyBoard(day);
    if (r.ok) {
      setB(r.data);
      setStatus('ready');
    } else setStatus('error');
  }
  useEffect(() => void load(), []);
  const view = b ? dailyBoardView(b) : null;

  return (
    <Screen footer={<BackBar fallback={goHome} testID="daily-board-back" />}>
      <Topbar />
      <Card>
        <View style={{ gap: 10 }} testID="daily-board">
          <Txt v="eyebrow">{L.eyebrow({ date: dailyDateLabel(day) })}</Txt>
          <Txt v="h2" accessibilityRole="header">
            {L.boardTitle}
          </Txt>
          <LoadState status={status} failText={L.loadFailed} retry={() => void load()} rows={6}>
            {view ? (
              <View style={{ gap: 6 }}>
                <Txt v="sm" tone="muted">{`${view.note} · ${view.total}`}</Txt>
                {view.rows.length ? (
                  view.rows.map((r) => (
                    <View
                      key={r.rank}
                      testID="daily-row"
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        paddingVertical: 8,
                        borderBottomWidth: 1,
                        borderBottomColor: c.line,
                      }}
                    >
                      <Txt bold num center style={{ width: 32 }}>
                        {r.rank}
                      </Txt>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Txt bold numberOfLines={1}>
                          {r.owner}
                        </Txt>
                        {r.line ? (
                          <Txt v="sm" tone="muted">
                            {r.line}
                          </Txt>
                        ) : null}
                      </View>
                      <Txt bold num>
                        {r.score}
                        {r.held ? <Txt v="sm" tone="muted">{` ${L.held}`}</Txt> : null}
                      </Txt>
                    </View>
                  ))
                ) : (
                  <Txt tone="muted">{L.boardEmpty}</Txt>
                )}
              </View>
            ) : null}
          </LoadState>
        </View>
      </Card>
    </Screen>
  );
}
