import { useState, type ReactNode } from 'react';
import { Screen, Topbar } from '../../ui';
import { FooterSlot } from '../../ui/footerSlot';
import { ownerPlayersText as L } from '@offside/app-core/i18n/ko/ownerPlayers';
import { MyPlayers } from './MyPlayers';
export default function OwnerPlayers() {
  // T-11-841 보유 선수를 고르면 방출 합계 줄이 화면 아래에 붙는다.
  const [dock, setDock] = useState<ReactNode>(null);
  return (
    <FooterSlot.Provider value={setDock}>
      <Screen
        footer={
          dock
        }
      >
        <Topbar title={L.title} />
        <MyPlayers />
      </Screen>
    </FooterSlot.Provider>
  );
}
