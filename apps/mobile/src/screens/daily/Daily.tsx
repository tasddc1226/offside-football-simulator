// T-11-865 오늘의 커리어 소개 · 시작(웹 daily/Daily.svelte). 그날 선수(엔진이 시드로 만든다) · 규칙 · 남은 시간 · 참여 인원을 보이고
// [시작]으로 판에 들어간다. 진행 중인 일반 커리어는 덮지 않는다(데일리 판은 따로 저장). 화면을 열 때 today를 한 번 부른다.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { DailyTodayResponse } from '@offside/contracts';
import { fetchDailyToday } from '@offside/app-core/api/daily';
import { dailyBoardAt, dailyStateFor } from '@offside/app-core/dailyStore';
import { dailyShift } from '@offside/contracts/daily-challenge';
import { dailyDateLabel, dailyLeftText, dailyPlayerView } from '@offside/app-core/dailyView';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { playDaily } from '../../game/daily';
import { goHome } from '../../game/nav';
import { appState } from '../../store';
import { useColors } from '../../theme/useColors';
import { BackBar, Btn, Card, Screen, Topbar, Txt } from '../../ui';

export default function Daily() {
  const c = useColors();
  const [t, setT] = useState<DailyTodayResponse | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function load() {
    setStatus('loading');
    const r = await fetchDailyToday();
    if (r.ok) {
      setT(r.data);
      setStatus('ready');
    } else setStatus('error');
  }
  useEffect(() => void load(), []);

  const local = t ? dailyStateFor(t.day) : 'none';
  const player = t?.challenge ? dailyPlayerView(t.challenge) : null;

  async function start() {
    if (!t || busy) return;
    setBusy(true);
    setNote(null);
    try {
      setNote(await playDaily(t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<BackBar fallback={goHome} testID="daily-back" />}>
      <Topbar />
      <Card>
        <LoadState status={status} failText={L.loadFailed} retry={() => void load()} rows={4}>
          {t ? (
            <View style={{ gap: 10 }} testID="daily">
              <Txt v="eyebrow">{L.eyebrow({ date: dailyDateLabel(t.day) })}</Txt>
              <Txt v="h2" accessibilityRole="header">
                {L.title}
              </Txt>
              {!t.open ? (
                <Txt tone="muted">{L.closed}</Txt>
              ) : !player ? (
                <Txt tone="muted">{L.preparing}</Txt>
              ) : (
                <>
                  <Txt v="sm" tone="muted" num>
                    {`${L.left({ t: dailyLeftText(t.endsAt) })} · ${L.players({ n: t.players.toLocaleString() })}`}
                  </Txt>
                  <View
                    testID="daily-player"
                    style={{ gap: 4, padding: 12, borderRadius: 12, backgroundColor: c.surface2 }}
                  >
                    <Txt bold>{`${player.pos}${player.type ? ` · ${player.type}` : ''}`}</Txt>
                    <Txt v="sm" tone="muted">
                      {`${player.nation}${player.trait ? ` · ${player.trait}` : ''} · ${player.pot}`}
                    </Txt>
                    <View
                      style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 4, marginTop: 6 }}
                    >
                      {player.attrs.map((a) => (
                        <Txt key={a.key} v="sm" style={{ width: '33%' }}>
                          <Txt v="sm" tone="muted">{`${a.label} `}</Txt>
                          <Txt v="sm" bold num>
                            {a.value}
                          </Txt>
                        </Txt>
                      ))}
                    </View>
                  </View>
                  <View style={{ gap: 2 }}>
                    {[L.rule1, L.rule2, L.rule3].map((r) => (
                      <Txt key={r} v="sm">{`· ${r}`}</Txt>
                    ))}
                  </View>
                  <Txt v="sm" tone="muted">{`${L.keepNote} ${L.noReward} ${L.loginNote}`}</Txt>
                  {local === 'done' ? (
                    <Btn
                      kind="accent"
                      block
                      testID="daily-result"
                      onPress={() => (appState.screen = 'dailyResult')}
                    >
                      {L.seeResult}
                    </Btn>
                  ) : (
                    <Btn
                      kind="accent"
                      block
                      testID="daily-start"
                      disabled={busy}
                      onPress={() => void start()}
                    >
                      {local === 'playing' ? L.resume : L.start}
                    </Btn>
                  )}
                  {note ? (
                    <Txt v="sm" tone="muted" testID="daily-note" accessibilityRole="alert">
                      {note}
                    </Txt>
                  ) : null}
                </>
              )}
              {t.open ? (
                <Btn
                  block
                  testID="daily-yesterday"
                  onPress={() => {
                    dailyBoardAt.day = dailyShift(t.day, -1);
                    appState.screen = 'dailyBoard';
                  }}
                >
                  {L.boardYesterday}
                </Btn>
              ) : null}
            </View>
          ) : null}
        </LoadState>
      </Card>
    </Screen>
  );
}
