import { iapText as IL } from '@offside/app-core/i18n/ko/iap';
// T-11-377 선수 이름 변경권(웹 cup/RenameShop.svelte) — 구단주 화면 강화권 상점 아래. 변경권은 스토어에서 사거나 출석 28일째에
// 받는다. 이 스토어 상품이 보이거나 가진 변경권이 있을 때만 보인다. 접힌 카드에는 가진 장수만, 펼치면 스토어 묶음(IapPacks)과
// 쓰는 곳을 보인다.
import { FONT } from '@offside/app-core/design-tokens';
import { useState } from 'react';
import { cupText as CL } from '@offside/app-core/i18n/ko/cup';
import { renameText as L } from '@offside/app-core/i18n/ko/rename';
import { iapNotice, sellablePacks, useIapItems } from '../../platform/iapItems';
import { rem } from '../../theme/type';
import { Card, Press, Txt } from '../../ui';
import { ShopHeading } from './ShopHeading';
import { IapPacks } from './IapPacks';

export function RenameShop() {
  const [open, setOpen] = useState(false);
  const iap = useIapItems(true);
  const have = iap.items?.rename;
  const sells = sellablePacks('rename', iap).length > 0;
  // T-11-434 상품을 못 불러왔거나 로그인 전이면 묶음이 없어도 카드를 보여 '다시 확인' · 로그인 안내를 둔다.
  if (!sells && !have && !iapNotice(iap)) return null;
  return (
    <Card gap={12} testID="rename-shop">
      <Press
        testID="rename-shop-toggle"
        accessibilityLabel={`${L.shopTitle} ${open ? CL.shopClose : CL.shopOpen}`}
        accessibilityValue={have == null ? undefined : { text: IL.ownedTickets({ n: have }) }}
        accessibilityState={{ expanded: open }}
        hitSlop={{ top: 18, left: 18, right: 18, bottom: open ? 6 : 18 }}
        onPress={() => setOpen((o) => !o)}
        scale={1}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52 }}
      >
        <ShopHeading
          item="rename"
          title={L.shopTitle}
          sub={IL.renameHint}
          have={have}
          open={open}
          testID="rename-shop-sub"
        />
      </Press>
      {open ? (
        sells ? (
          <IapPacks item="rename" note={L.shopNote} />
        ) : (
          <>
            <IapPacks item="rename" />
            <Txt tone="muted" style={{ fontSize: rem(FONT.label) }}>
              {L.shopNote}
            </Txt>
          </>
        )
      ) : null}
    </Card>
  );
}
