import { playerStyleText as P } from '@offside/app-core/i18n/ko/playerStyle';
import { useState } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { membershipText as L } from '@offside/app-core/i18n/ko/membership';
import { RADIUS } from '@offside/app-core/design-tokens';
import { SupporterCrest } from '../../ui/SupporterCrest';
import { Press, Txt } from '../../ui';
import { useColors } from '../../theme/useColors';
import { ClubEmblem, DailyGift, BoostTicket, GiftIcon, FastIcon } from './MembershipArt';

export function MembershipBenefits() {
  const c = useColors();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 365;
  const [open, setOpen] = useState<string | null>(null);
  function toggle(key: string, label: string) {
    return {
      testID: 'member-perk-' + key,
      accessibilityLabel: label,
      accessibilityState: { expanded: open === key },
      onPress: () => setOpen(open === key ? null : key),
    };
  }
  function detail(key: string, text: string) {
    return open === key ? (
      <Txt v="sm" style={styles.detail}>
        {text}
      </Txt>
    ) : null;
  }
  const surface = { backgroundColor: c.surface2 };
  return (
    <>
      <Press
        {...toggle('ads', L.adHeadline)}
        style={[styles.card, styles.row, { backgroundColor: '#104932', paddingVertical: 6 }]}
      >
        <View style={styles.copy}>
          <Txt bold style={{ fontSize: 11, letterSpacing: 2, color: '#ffdb80' }}>
            {L.clubBrand}
          </Txt>
          <Txt tone="onPitch" bold style={{ fontSize: compact ? 18 : 21, lineHeight: 27 }}>
            {L.adHeadline}
          </Txt>
          <Txt v="sm" tone="onPitch">
            {L.adCaption} {open === 'ads' ? '⌃' : '›'}
          </Txt>
        </View>
        <ClubEmblem />
      </Press>
      {detail('ads', L.perkAdsSub)}
      <View style={styles.row}>
        {(
          [
            ['attend', L.dailyLabel, L.dailyValue, L.perkAttend, DailyGift, c.accentText],
            ['boost', L.boostLabel, L.boostValue, L.perkBoost, BoostTicket, c.good],
          ] as const
        ).map(([key, label, value, title, Art, color]) => (
          <Press
            key={key}
            {...toggle(key, title)}
            style={[styles.card, surface, { flex: 1, justifyContent: 'space-between' }]}
          >
            <Txt v="sm">{label}</Txt>
            <View
              style={[styles.row, { flexWrap: 'wrap', gap: 2, justifyContent: 'space-between' }]}
            >
              <Txt bold style={{ fontSize: compact ? 17 : 20, lineHeight: 26, color }}>
                {value}
              </Txt>
              <Art />
            </View>
          </Press>
        ))}
      </View>
      {detail('attend', L.perkAttendSub)}
      {detail('boost', L.perkBoostSub)}
      <Press {...toggle('badge', L.perkBadge)} style={[styles.card, surface, { gap: 6 }]}>
        <View style={styles.row}>
          <Txt bold style={{ flex: 1 }}>
            {L.perkBadge}
          </Txt>
          <Txt tone="muted">{open === 'badge' ? '⌃' : '›'}</Txt>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {([1, 3, 6, 9] as const).map((tier) => (
            <View key={tier} style={{ flex: 1, gap: 4, alignItems: 'center' }}>
              {tier !== 1 ? (
                <View
                  style={{
                    position: 'absolute',
                    left: '-25%',
                    width: '50%',
                    top: 20,
                    borderTopWidth: 1,
                    borderColor: c.line,
                  }}
                />
              ) : null}
              <SupporterCrest tier={tier} size={compact ? 36 : 44} />
              <Txt v="xs" center>
                {tier === 1 ? L.atJoin : L.badgeMonth({ months: tier })}
              </Txt>
            </View>
          ))}
        </View>
      </Press>
      {detail('badge', L.perkBadgeSub)}
      {(
        [
          ['tenure', L.perkTenure, L.giftCaption, L.perkTenureSub, GiftIcon],
          ['style', P.perk, P.caption, P.detail, GiftIcon],
          ['fast', L.perkFast, L.fastCaption, L.perkFastSub, FastIcon],
        ] as const
      ).map(([key, label, caption, description, Icon]) => (
        <View key={key} style={{ borderBottomWidth: 1, borderColor: c.line }}>
          <Press {...toggle(key, label)} style={[styles.row, styles.card]}>
            <Icon color={c.accentText} />
            <View style={styles.copy}>
              <Txt bold>{label}</Txt>
              {open !== key ? (
                <Txt v="sm" tone="muted">
                  {caption}
                </Txt>
              ) : null}
            </View>
            <Txt tone="muted">{open === key ? '⌃' : '›'}</Txt>
          </Press>
          {detail(key, description)}
        </View>
      ))}
    </>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  card: { borderRadius: RADIUS.md, paddingHorizontal: 12, paddingVertical: 8 },
  copy: { flex: 1, gap: 4 },
  detail: { paddingHorizontal: 12, paddingVertical: 6 },
});
