import { useState } from 'react';
import { iapText as L } from '@offside/app-core/i18n/ko/iap';
import { cupText as CL } from '@offside/app-core/i18n/ko/cup';
import { useIapItems } from '../../platform/iapItems';
import { Card, Press, Txt } from '../../ui';
import { IapPacks } from './IapPacks';
import { ShopHeading } from './ShopHeading';

export function PhysiqueShop() {
  const [open, setOpen] = useState(false);
  const have = useIapItems(true).items?.physique;
  if (have === undefined) return null;
  return (
    <Card gap={12}>
      <Press
        testID="physique-shop-toggle"
        accessibilityValue={have == null ? undefined : { text: L.ownedTickets({ n: have }) }}
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${L.physiqueTitle} ${open ? CL.shopClose : CL.shopOpen}`}
        onPress={() => setOpen((v) => !v)}
        scale={1}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52 }}
      >
        <ShopHeading
          item="physique"
          title={L.physiqueTitle}
          sub={L.physiqueHint}
          have={have}
          open={open}
          testID="physique-shop-sub"
        />
      </Press>
      {open ? (
        <>
          <Txt v="sm" tone="muted">
            {L.physiqueNote}
          </Txt>
          <IapPacks item="physique" />
        </>
      ) : null}
    </Card>
  );
}
