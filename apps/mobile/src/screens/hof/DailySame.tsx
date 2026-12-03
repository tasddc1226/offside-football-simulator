// T-11-865c 데일리 탭 '같은 선수' 칸(웹 daily/DailySame.svelte): 오늘의 커리어 칸(남은 시간 · 참여 · 소개 화면 입구), 오늘 순위(확정 전,
// 상위 50), 어제 확정 1~3위(서버 재현을 거친 간 길 포함). 칸을 열 때 순위표를 날마다 한 번 부른다(공개 조회 · 1분 메모 · 엣지 캐시).
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { DailyBoardResponse, DailyTodayResponse } from '@offside/contracts';
import { dailyShift } from '@offside/contracts/daily-challenge';
import { fetchDailyBoard } from '@offside/app-core/api/daily';
import { dailyStateFor } from '@offside/app-core/dailyStore';
import {
  dailyBoardView,
  dailyDateLabel,
  dailyLeftText,
  type DailyBoardRowView,
} from '@offside/app-core/dailyClock';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { go } from '../../game/nav';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Txt } from '../../ui';

function Rows({ rows }: { rows: DailyBoardRowView[] }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {rows.map((r) => (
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
      ))}
    </View>
  );
}

export default function DailySame({ today }: { today: DailyTodayResponse }) {
  const c = useColors();
  const local = dailyStateFor(today.day);
  const [b, setB] = useState<DailyBoardResponse | null>(null);
  const [y, setY] = useState<DailyBoardResponse | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  async function load() {
    setStatus('loading');
    const [r, ry] = await Promise.all([
      fetchDailyBoard(today.day),
      fetchDailyBoard(dailyShift(today.day, -1)),
    ]);
    if (r.ok) {
      setB(r.data);
      setY(ry.ok ? ry.data : null);
      setStatus('ready');
    } else setStatus('error');
  }
  useEffect(() => void load(), [today.day]);
  const view = b ? dailyBoardView(b) : null;
  const top = y?.final && y.rows.length ? dailyBoardView({ ...y, rows: y.rows.slice(0, 3) }) : null;

  return (
    <Card>
      <View style={{ gap: 12 }} testID="daily-board">
        <View style={{ gap: 4 }}>
          <Txt v="eyebrow">{L.eyebrow({ date: dailyDateLabel(today.day) })}</Txt>
          <Txt v="h2" accessibilityRole="header">
            {L.title}
          </Txt>
          {today.challenge ? (
            <Txt v="sm" tone="muted" num>
              {`${L.left({ t: dailyLeftText(today.endsAt) })} · ${L.players({ n: today.players.toLocaleString() })}`}
            </Txt>
          ) : null}
        </View>
        {today.challenge ? (
          <Btn
            kind="accent"
            block
            testID="daily-open"
            onPress={() => go(local === 'done' ? 'dailyResult' : 'daily')}
          >
            {local === 'done' ? L.seeResult : local === 'playing' ? L.resume : L.seePlayer}
          </Btn>
        ) : (
          <Txt tone="muted">{L.preparing}</Txt>
        )}
        <Txt bold>{L.todayBoard}</Txt>
        <LoadState status={status} failText={L.loadFailed} retry={() => void load()} rows={6}>
          {view ? (
            <View style={{ gap: 6 }}>
              <Txt v="sm" tone="muted">{`${view.note} · ${view.total}`}</Txt>
              {view.rows.length ? (
                <Rows rows={view.rows} />
              ) : (
                <Txt tone="muted">{L.boardEmpty}</Txt>
              )}
            </View>
          ) : null}
          {top ? (
            <View
              testID="daily-yesterday-top"
              style={{
                gap: 6,
                marginTop: 6,
                paddingTop: 14,
                borderTopWidth: 1,
                borderTopColor: c.line,
              }}
            >
              <Txt bold>{L.yesterdayTop}</Txt>
              <Rows rows={top.rows} />
            </View>
          ) : null}
        </LoadState>
      </View>
    </Card>
  );
}
