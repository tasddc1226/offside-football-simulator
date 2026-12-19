import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import type { GuildMeResponse } from '@offside/app-core/api/guild';
import { guildApplicant } from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { TeamLogo } from '../../components/TeamLogo';
import { useColors } from '../../theme/useColors';
import { Btn, Press, Row, Txt } from '../../ui';

export function GuildApplicant({
  p,
  index,
  busy,
  onProfile,
  onReview,
}: {
  p: GuildMeResponse['pending'][number];
  index: number;
  busy: boolean;
  onProfile: (id: string) => void;
  onReview: (accept: boolean, notice: string) => void;
}) {
  const c = useColors();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 365;
  const view = guildApplicant(p, index);
  const [confirming, setConfirming] = useState(false);
  function review(accept: boolean) {
    if (busy) return;
    setConfirming(false);
    onReview(accept, (accept ? L.acceptedNotice : L.rejectedNotice)({ name: view.name }));
  }
  const id = p.profileTeamId;
  const identity = (
    <Row gap={8} wrap={false}>
      <TeamLogo logo={p.team?.logo} name={p.team?.name ?? view.name} size={42} decorative />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt bold>{view.name}</Txt>
        {view.club ? (
          <Txt v="sm" tone="muted">
            {view.club}
          </Txt>
        ) : null}
        {view.seen ? (
          <Txt v="sm" tone="good">
            {view.seen}
          </Txt>
        ) : null}
      </View>
      {p.team ? (
        <Txt tone="accent" bold>
          <Txt tone="accent" v="xs" bold>
            OVR{' '}
          </Txt>
          {p.team.ovr}
        </Txt>
      ) : null}
      {id ? <Txt tone="muted">›</Txt> : null}
    </Row>
  );
  return (
    <View
      testID="guild-pending-row"
      style={{ gap: 10, paddingTop: 12, borderTopColor: c.line, borderTopWidth: 1 }}
    >
      {id ? (
        <Press
          testID="guild-applicant-club"
          disabled={busy}
          onPress={() => onProfile(id)}
          accessibilityHint={L.profile}
          style={{ minHeight: 48, justifyContent: 'center' }}
        >
          {identity}
        </Press>
      ) : (
        identity
      )}
      {confirming ? (
        <View style={{ gap: 10, paddingVertical: 8 }}>
          <Txt bold accessibilityRole="alert" accessibilityLiveRegion="polite">
            {L.rejectConfirm({ name: view.name })}
          </Txt>
          <Row gap={8} wrap={false}>
            <Btn
              testID="guild-reject-confirm"
              style={{ flex: 1 }}
              disabled={busy}
              onPress={() => review(false)}
            >
              {L.reject}
            </Btn>
            <Btn
              testID="guild-reject-cancel"
              style={{ flex: 1 }}
              kind="primary"
              onPress={() => setConfirming(false)}
            >
              {L.cancel}
            </Btn>
          </Row>
        </View>
      ) : (
        <View
          style={{
            flexDirection: compact ? 'column' : 'row',
            alignItems: compact ? 'stretch' : 'center',
            gap: 8,
          }}
        >
          <Txt v="xs" tone="muted" style={compact ? undefined : { flex: 1 }}>
            {view.applied}
          </Txt>
          <Row gap={8} wrap={false}>
            <Btn
              sm
              kind="accent"
              style={compact ? { flex: 1 } : undefined}
              accessibilityLabel={view.name + ' ' + L.accept}
              testID="guild-accept"
              disabled={busy}
              onPress={() => review(true)}
            >
              {L.accept}
            </Btn>
            <Btn
              sm
              style={compact ? { flex: 1 } : undefined}
              accessibilityLabel={view.name + ' ' + L.reject}
              testID="guild-reject"
              disabled={busy}
              onPress={() => setConfirming(true)}
            >
              {L.reject}
            </Btn>
          </Row>
        </View>
      )}
    </View>
  );
}
