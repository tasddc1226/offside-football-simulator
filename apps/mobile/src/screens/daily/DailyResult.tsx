// T-11-865 오늘의 커리어 결과(웹 daily/DailyResult.svelte). 은퇴하면 이 기기에 굳힌 결과(레전드 점수 · 요약)를 바로 그리고, 서버에
// 올린 뒤 임시 순위를 붙인다. 올리지 못했으면 다시 시도할 수 있다(서버는 처음 받은 결과만 쓴다). 이 기기에 결과가 없으면 서버 결과만.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { DailyMeResponse } from '@offside/contracts';
import { dailyDayOf } from '@offside/contracts/daily-challenge';
import { fetchDailyMe } from '@offside/app-core/api/daily';
import { trackFunnel } from '../../analytics';
import { uploadDailyResult } from '@offside/app-core/dailyRun';
import { loadDaily, type DailySaved } from '@offside/app-core/dailyStore';
import { hasKey } from '@offside/game/storage';
import {
  dailyDateLabel,
  dailyMeView,
  dailyRankShare,
  dailyResultView,
} from '@offside/app-core/dailyView';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { openDailyBoard } from '../../game/daily';
import { goHome } from '../../game/nav';
import { rem } from '../../theme/type';
import { ActionBar, Btn, Card, PitchCard, Screen, Topbar, Txt } from '../../ui';
import { Skeleton } from '../../ui/Skeleton';
import { DailyShare } from './DailyShare';

export default function DailyResult() {
  const [saved, setSaved] = useState<DailySaved | null>(() => loadDaily());
  const [me, setMe] = useState<DailyMeResponse | null>(() => loadDaily()?.me ?? null);
  const [status, setStatus] = useState<'uploading' | 'ready' | 'failed' | 'late'>('uploading');

  async function upload() {
    setStatus('uploading');
    const local = loadDaily();
    if (local?.status === 'done' && local.result) {
      const r = await uploadDailyResult();
      if (!local.me)
        trackFunnel({
          kind: 'daily',
          action: r.ok
            ? 'submitted'
            : r.error.reason === 'DAILY_LATE'
              ? 'submit_late'
              : 'submit_failed',
        });
      setSaved(r.saved);
      if (r.ok) {
        setMe(r.me);
        setStatus('ready');
        // 이미 올린 결과면 지금 순위 · 확정 표식 · 연속 참여를 한 번 새로 받는다(1분 메모).
        if (local.me) {
          const f = await fetchDailyMe(local.challenge.day);
          if (f.ok) setMe(f.data);
        }
      } else setStatus(r.error.reason === 'DAILY_LATE' ? 'late' : 'failed');
      return;
    }
    const r = await fetchDailyMe(dailyDayOf(new Date().toISOString()));
    if (r.ok) {
      setMe(r.data);
      setStatus('ready');
    } else setStatus('failed');
  }
  useEffect(() => void upload(), []);

  const view = saved?.result
    ? dailyResultView(saved.result, me)
    : me?.score != null
      ? { score: me.score.toLocaleString(), ...dailyMeView(me), stats: [] }
      : null;
  const share = dailyRankShare(me);
  const day = saved?.challenge.day ?? me?.day ?? null;

  return (
    <Screen
      footer={
        <ActionBar>
          <Btn kind="accent" block testID="daily-back-career" onPress={goHome}>
            {hasKey('ft_save') ? L.back : L.homeOnly}
          </Btn>
        </ActionBar>
      }
    >
      <Topbar />
      <Card>
        <View style={{ gap: 10 }} testID="daily-result-view">
          {day ? <Txt v="eyebrow">{L.eyebrow({ date: dailyDateLabel(day) })}</Txt> : null}
          <Txt v="h2" accessibilityRole="header">
            {L.resultTitle}
          </Txt>
          {view ? (
            <>
              <PitchCard gap={2}>
                <Txt v="sm" tone="onPitch">
                  {L.score}
                </Txt>
                <Txt bold num tone="onPitch" testID="daily-score" style={{ fontSize: rem(2) }}>
                  {view.score}
                </Txt>
              </PitchCard>
              {view.mark ? (
                <Txt bold tone="accent" testID="daily-mark">
                  {view.mark}
                </Txt>
              ) : null}
              {view.rank ? (
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
                >
                  <Txt bold num testID="daily-rank">
                    {view.rank}
                  </Txt>
                  {share ? (
                    <Txt bold tone="good" testID="rank-share">
                      {share}
                    </Txt>
                  ) : null}
                </View>
              ) : null}
              {view.rankNote ? (
                <Txt v="sm" tone="muted">
                  {view.rankNote}
                </Txt>
              ) : null}
              {view.streak ? (
                <Txt v="sm" tone="muted" num testID="daily-streak">
                  {view.streak}
                </Txt>
              ) : null}
              {view.stats.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
                  {view.stats.map((s) => (
                    <View key={s.label} style={{ width: '33%' }}>
                      <Txt v="sm" tone="muted">
                        {s.label}
                      </Txt>
                      <Txt bold num>
                        {s.value}
                      </Txt>
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          ) : status === 'uploading' ? (
            // 이 기기에 결과가 없어 서버 결과를 기다린다.
            <Skeleton rows={3} />
          ) : null}
          {status === 'uploading' && view ? (
            <Txt v="sm" tone="muted">
              {L.uploading}
            </Txt>
          ) : status === 'failed' ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Txt v="sm" tone="muted" style={{ flex: 1 }}>
                {L.uploadFailed}
              </Txt>
              <Btn sm testID="daily-retry" onPress={() => void upload()}>
                {L.retry}
              </Btn>
            </View>
          ) : status === 'late' ? (
            <Txt v="sm" tone="muted">
              {L.late}
            </Txt>
          ) : null}
          {day && me ? (
            <Btn block testID="daily-board" onPress={openDailyBoard}>
              {L.boardOpen}
            </Btn>
          ) : null}
          {saved?.result ? (
            <DailyShare challenge={saved.challenge} result={saved.result} me={me} />
          ) : null}
          <Txt v="sm" tone="muted">
            {L.tomorrow}
          </Txt>
        </View>
      </Card>
    </Screen>
  );
}
