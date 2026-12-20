import { useState } from 'react';
import { useSnapshot } from 'valtio';
import { webPayText as L } from '@offside/app-core/i18n/ko/webPay';
import { playerStyleText as P } from '@offside/app-core/i18n/ko/playerStyle';
import { appState } from '../../store';
import { Card, Txt } from '../../ui';
import { PortraitExample } from '../../components/PortraitIntro';
import { TeamDialog } from '../../components/TeamDialog';
import { StyleEditor } from '../../components/PlayerStyle';
import { sellablePacks, useIapItems } from '../../platform/iapItems';
import { IapPacks } from './IapPacks';

export function PortraitShop() {
  const { G, ownerConflict } = useSnapshot(appState);
  const [editing, setEditing] = useState(false);
  const iap = useIapItems(true);
  if (!sellablePacks('portrait', iap).length) return null;
  return (
    <Card gap={12}>
      <Txt bold>{L.portraitTitle}</Txt>
      {G && !G.retired && !G.daily && !ownerConflict ? (
        <>
          <PortraitExample onPress={() => setEditing(true)} />
          {editing ? (
            <TeamDialog pinTitle title={P.photo} close={() => setEditing(false)}>
              <StyleEditor expanded cid={G.cid} trophy={G.trophies.length > 0} />
            </TeamDialog>
          ) : null}
        </>
      ) : (
        <Txt v="sm">{P.discoverHint}</Txt>
      )}
      <Txt v="sm" tone="muted">
        {L.portraitNote}
      </Txt>
      <IapPacks item="portrait" />
    </Card>
  );
}
