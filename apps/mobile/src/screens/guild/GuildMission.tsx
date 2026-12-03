// T-11-860e 길드 주간 미션(웹 GuildMission.svelte). part='reward'는 지난주 보상을 받을 게 있을 때만 탭 아래 작은 띠로,
// part='mission'은 미션 탭의 카드(이번 주 진행 · 단계 목표 · 내 기여, 규칙은 펼쳐서)로 그린다.
// 값은 /v1/guilds/me에 같이 오므로 따로 부르지 않는다.
import { useState } from 'react';
import { View } from 'react-native';
import { RADIUS } from '@offside/app-core/design-tokens';
import { claimGuildReward, type GuildMeResponse } from '@offside/app-core/api/guild';
import {
  guildDateTime,
  guildMissionRatio,
  guildMissionRule,
  guildMissionText,
  guildRewardItems,
  guildStageRewardLines,
} from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { latestBalance } from '@offside/game/balance';
import { trackFunnel } from '../../analytics';
import { toast } from '../../game/host';
import { alpha } from '../../theme/colors';
import { useColors } from '../../theme/useColors';
import { Btn, Card, DisclosureRow, Pill, Row, Txt } from '../../ui';

export function GuildMission({
  me,
  part,
  onchange,
}: {
  me: GuildMeResponse;
  part: 'reward' | 'mission';
  onchange: () => void;
}) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);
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

  if (part === 'reward') {
    if (!reward) return null;
    return (
      <View
        testID={`guild-reward-${reward.week}`}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 10,
          paddingHorizontal: 12,
          borderRadius: RADIUS.sm,
          borderWidth: 1,
          borderColor: alpha(c.good, 0.35),
          backgroundColor: alpha(c.good, 0.12),
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="sm" bold>
            {L.rewardTitle}
          </Txt>
          <Txt v="xs">{`${L.rewardLead({ stage: reward.stage })} · ${guildRewardItems(reward)}`}</Txt>
          <Txt v="xs" tone="muted">
            {L.rewardUntil({ at: guildDateTime(reward.until) })}
          </Txt>
        </View>
        <Btn sm kind="primary" disabled={busy} onPress={() => void claim()} testID="guild-claim">
          {L.rewardClaim}
        </Btn>
      </View>
    );
  }

  if (!m) return null;
  const text = guildMissionText(m.mission);
  return (
    <Card testID={`guild-mission-${m.mission}`}>
      <View style={{ gap: 6 }}>
        <Row gap={8} wrap={false} style={{ justifyContent: 'space-between' }}>
          <Txt v="h3" accessibilityRole="header">
            {L.missionTitle}
          </Txt>
          {m.stage > 0 ? <Pill tone="good">{L.missionStageNow({ stage: m.stage })}</Pill> : null}
        </Row>
        <Txt v="sm">{`${text.name} · ${text.desc}`}</Txt>
        <Row gap={10} wrap={false} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 4 }}>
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
                // T-11-861 바탕이 카드(surface)와 거의 같아 다크 모드에서 안 보이던 것을 선 색으로, 눈금은 카드 색으로 끊는다.
                backgroundColor: c.line,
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
                    backgroundColor: c.surface,
                  }}
                />
              ))}
            </View>
            {/* 단계 목표 숫자는 눈금 바로 아래에만. 진행 수는 막대 옆 한 곳에서 읽는다. */}
            <View style={{ height: 16 }} importantForAccessibility="no-hide-descendants">
              {m.targets.map((t, i) => (
                <Txt
                  key={i}
                  v="xs"
                  num
                  tone={m.progress >= t ? 'good' : 'muted'}
                  style={{
                    position: 'absolute',
                    ...(i === 2
                      ? { right: 0 }
                      : {
                          left: `${guildMissionRatio(t, m.targets) * 100}%`,
                          transform: [{ translateX: -8 }],
                        }),
                  }}
                >
                  {String(t)}
                </Txt>
              ))}
            </View>
          </View>
          <Txt v="sm" bold num style={{ lineHeight: 12 }} testID="guild-mission-progress">
            {L.missionBar({ n: m.progress, target: m.targets[2] })}
          </Txt>
        </Row>
        <Txt v="sm">{L.missionMine({ n: m.mine, cap: m.cap })}</Txt>
        {!m.counts ? (
          <Txt v="xs" tone="muted" testID="guild-mission-not-yet">
            {guildMissionRule(m.week, latestBalance().values)}
          </Txt>
        ) : null}
        <Txt v="xs" tone="muted">
          {L.missionEnds({ at: guildDateTime(m.endsAt) })}
        </Txt>
        <DisclosureRow
          open={showRules}
          onToggle={() => setShowRules((v) => !v)}
          label={L.missionRewardsToggle}
          border={false}
        />
        {showRules ? (
          <View style={{ gap: 4 }}>
            {guildStageRewardLines().map((line) => (
              <Txt key={line} v="xs">
                {`· ${line}`}
              </Txt>
            ))}
            <Txt v="xs">{`· ${L.missionCapNote}`}</Txt>
            {m.counts ? (
              <Txt v="xs">{`· ${guildMissionRule(m.week, latestBalance().values)}`}</Txt>
            ) : null}
          </View>
        ) : null}
      </View>
    </Card>
  );
}
