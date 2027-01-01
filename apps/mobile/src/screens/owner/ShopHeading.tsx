import { RADIUS } from '@offside/app-core/design-tokens';
import { View } from 'react-native';
import type { StoreItem } from '@offside/contracts/cup';
import { iapText as L } from '@offside/app-core/i18n/ko/iap';
import { Txt } from '../../ui';
import { useColors } from '../../theme/useColors';
import { RewardTicket } from './RewardTicket';

export function ShopHeading({
  item,
  title,
  sub,
  have,
  open,
  testID,
}: {
  item: StoreItem;
  title: string;
  sub: string;
  have?: number | null;
  open: boolean;
  testID: string;
}) {
  const c = useColors();
  return (
    <>
      <RewardTicket item={item} size={50} />
      <View style={{ flex: 1, gap: 5 }}>
        <Txt bold>{title}</Txt>
        <Txt v="sm" tone="muted" testID={testID}>
          {sub}
        </Txt>
      </View>
      <View style={{ alignItems: 'center', gap: 2, maxWidth: '32%' }}>
        {have != null ? (
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: RADIUS.sm,
              backgroundColor: c.surface2,
            }}
          >
            <Txt v="xs" bold center tone="tint">
              {L.ownedTickets({ n: have })}
            </Txt>
          </View>
        ) : null}
        <Txt
          tone="muted"
          style={{ fontSize: 20, transform: [{ rotate: open ? '-90deg' : '90deg' }] }}
        >
          ›
        </Txt>
      </View>
    </>
  );
}
