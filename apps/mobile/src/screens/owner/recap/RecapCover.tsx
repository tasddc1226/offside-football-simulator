import { View, useWindowDimensions } from 'react-native';
import { FONT } from '@offside/app-core/design-tokens';
import type { recapCover } from '@offside/app-core/seasonRecap';
import { teamSeasonLabel } from '@offside/app-core/seasonName';
import { cardAvatarSpec } from '@offside/game/avatar';
import { PixelAvatar } from '../../../ui/PixelAvatar';
import { PitchCard, Txt } from '../../../ui';
import { rem } from '../../../theme/type';
import { useColors } from '../../../theme/useColors';

export function RecapCover({
  cover,
  season,
}: {
  cover: NonNullable<ReturnType<typeof recapCover>>;
  season: number;
}) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const size = Math.min(152, Math.round(width * 0.33));
  const group = cover.cards.length > 1;
  const caption = { color: c.onPitch, fontSize: rem(FONT.label) };
  return (
    <PitchCard
      gap={0}
      style={{
        marginHorizontal: -20,
        marginTop: -20,
        padding: 0,
        paddingTop: 0,
        paddingHorizontal: 0,
        paddingBottom: 0,
        borderRadius: 0,
      }}
    >
      <View
        style={{
          flexDirection: group ? 'column' : 'row',
          minHeight: 158,
          alignItems: group ? 'center' : 'flex-end',
        }}
      >
        <View
          style={{
            flex: group ? undefined : 1,
            alignItems: group ? 'center' : undefined,
            alignSelf: 'center',
            paddingTop: 18,
            paddingBottom: group ? 6 : 18,
            paddingLeft: 16,
            paddingRight: cover.cards.length === 1 ? 0 : 16,
            gap: 5,
          }}
        >
          <Txt bold style={{ ...caption, color: c.pitchAccent }}>
            {teamSeasonLabel(season)} · {cover.label}
          </Txt>
          <Txt v="h1" accessibilityRole="header" style={{ color: c.onPitch }}>
            {cover.title}
          </Txt>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'baseline',
              flexWrap: 'wrap',
              columnGap: 6,
              marginTop: group ? 0 : 8,
              justifyContent: group ? 'center' : 'flex-start',
            }}
          >
            <Txt
              num={800}
              style={{
                color: c.onPitch,
                fontSize: cover.value.length > 5 ? 32 : 40,
                flexShrink: 1,
              }}
            >
              {cover.value}
            </Txt>
            <Txt bold style={caption}>
              {cover.unit}
            </Txt>
          </View>
        </View>
        {cover.cards.length ? (
          <View
            style={{ width: group ? size * 2.44 : size, height: size, transform: [{ scaleX: -1 }] }}
            pointerEvents="none"
          >
            {cover.cards.map((card, i) => (
              <View
                key={card.careerId}
                style={{
                  position: 'absolute',
                  bottom: 0,
                  zIndex: i ? 0 : 1,
                  left: group
                    ? size *
                      (cover.cards.length === 2
                        ? i
                          ? 1.06
                          : 0.38
                        : i === 0
                          ? 0.72
                          : i === 1
                            ? 1.5
                            : 0.06)
                    : 0,
                  transform: [{ scaleX: i === 1 ? -1 : 1 }],
                }}
              >
                <PixelAvatar
                  spec={cardAvatarSpec(card)}
                  portrait="bust"
                  width={size * (cover.cards.length === 3 && i ? 0.88 : 1)}
                />
              </View>
            ))}
          </View>
        ) : null}
      </View>
      {cover.share ? (
        <View
          style={{ backgroundColor: c.pitch2, gap: 7, paddingHorizontal: 16, paddingVertical: 10 }}
        >
          <View
            style={{ height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: c.chalk }}
          >
            <View
              style={{
                height: 6,
                width: `${cover.share.ratio * 100}%`,
                backgroundColor: c.pitchAccent,
              }}
            />
          </View>
          <Txt style={caption}>{cover.share.text}</Txt>
        </View>
      ) : null}
    </PitchCard>
  );
}
