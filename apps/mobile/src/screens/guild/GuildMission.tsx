// T-11-860e 길드 주간 미션 카드(웹 GuildMission.svelte): 이번 주 진행 · 단계 목표 · 내 기여와 지난주 보상 받기.
// 값은 /v1/guilds/me에 같이 오므로 따로 부르지 않는다.
import { useState } from 'react';
import { View } from 'react-native';
import { claimGuildReward, type GuildMeResponse } from '@offside/app-core/api/guild';
import { kstDateTime } from '@offside/app-core/boardText';
import {
  guildMissionRatio,
  guildMissionText,
  guildRewardItems,
  guildStageRewardLines,
} from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { trackFunnel } from '../../analytics';
import { toast } from '../../game/host';
import { useColors } from '../../theme/useColors';
import { Btn, Card, DisclosureRow, Pill, Row, Txt } from '../../ui';

export function GuildMission({ me, onchange }: { me: GuildMeResponse; onchange: () => void }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [showRewards, setShowRewards] = useState(false);
  const m = me.mission ?? null;
  const reward = me.reward ?? null;

  async function claim() {
    if (!reward || busy) return;
    setBusy(true);
    const r = await claimGuildReward(reward.week);
    setBusy(false);
    if (!r.ok) return toast(r.error.message);
    trackFunnel({ kind: 'guild', action: 'mission_claim' });
    toast(L.rewardDone({ items: guildRewardItems(r.data) }));
    onchange();
  }

  const text = m ? guildMissionText(m.mission) : null;
  return (
    <>
      {reward ? (
        <Card testID={`guild-reward-${reward.week}`}>
          <View style={{ gap: 6 }}>
            <Txt v="h3">{L.rewardTitle}</Txt>
            <Txt v="sm">{`${L.rewardLead({ stage: reward.stage })} · ${guildRewardItems(reward)}`}</Txt>
            <Txt v="xs" tone="muted">
              {L.rewardUntil({ at: kstDateTime(reward.until) })}
            </Txt>
            <Btn
              kind="primary"
              block
              disabled={busy}
              onPress={() => void claim()}
              testID="guild-claim"
            >
              {L.rewardClaim}
            </Btn>
          </View>
        </Card>
      ) : null}
      {m && text ? (
        <Card testID={`guild-mission-${m.mission}`}>
          <View style={{ gap: 6 }}>
            <Row gap={8} wrap={false} style={{ justifyContent: 'space-between' }}>
              <Txt v="h3">{L.missionTitle}</Txt>
              {m.stage > 0 ? (
                <Pill tone="good">{L.missionStageNow({ stage: m.stage })}</Pill>
              ) : null}
            </Row>
            <Txt v="sm">{`${text.name} · ${text.desc}`}</Txt>
            <View
              accessibilityRole="progressbar"
              accessibilityLabel={L.missionTitle}
              accessibilityValue={{
                min: 0,
                max: m.targets[2],
                now: Math.min(m.progress, m.targets[2]),
              }}
              style={{
                height: 10,
                borderRadius: 5,
                overflow: 'hidden',
                backgroundColor: c.surface2,
              }}
            >
              <View
                style={{
                  width: `${guildMissionRatio(m.progress, m.targets) * 100}%`,
                  height: '100%',
                  backgroundColor: c.good,
                }}
              />
              {m.targets.slice(0, 2).map((t) => (
                <View
                  key={t}
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    width: 2,
                    left: `${guildMissionRatio(t, m.targets) * 100}%`,
                    backgroundColor: c.line,
                  }}
                />
              ))}
            </View>
            <Row gap={4} wrap={false} style={{ justifyContent: 'space-between' }}>
              {m.targets.map((t, i) => (
                <Txt key={i} v="xs" tone={m.progress >= t ? 'good' : 'muted'}>
                  {`${L.missionStageLabel({ stage: i + 1 })} ${t}`}
                </Txt>
              ))}
            </Row>
            <Txt v="sm" testID="guild-mission-progress">
              {`${L.missionBar({ n: m.progress, target: m.targets[2] })} · ${L.missionMine({ n: m.mine, cap: m.cap })}`}
            </Txt>
            {!m.counts ? (
              <Txt v="xs" tone="muted" testID="guild-mission-not-yet">
                {L.missionNotYet}
              </Txt>
            ) : null}
            <Txt v="xs" tone="muted">
              {L.missionCapNote}
            </Txt>
            <DisclosureRow
              open={showRewards}
              onToggle={() => setShowRewards((v) => !v)}
              label={L.missionRewardsToggle}
              border={false}
            />
            {showRewards
              ? guildStageRewardLines().map((line) => (
                  <Txt key={line} v="xs">
                    {line}
                  </Txt>
                ))
              : null}
            <Txt v="xs" tone="muted">
              {L.missionEnds({ at: kstDateTime(m.endsAt) })}
            </Txt>
          </View>
        </Card>
      ) : null}
    </>
  );
}
