import { RADIUS } from '@offside/app-core/design-tokens';
import forward from '../../assets/images/forward.png';
import pixel from '../../assets/images/forward-pixel.png';
import { useState, useEffect } from 'react';
import { Image, View } from 'react-native';
import { milestone } from '@offside/app-core/featureMilestones';
import { playerStyleText as P } from '@offside/app-core/i18n/ko/playerStyle';
import { showIntro, hideIntro } from '@offside/app-core/portraitIntro';
import { Press, Txt, Btn } from '../ui';
import { TeamDialog } from './TeamDialog';
import { StyleEditor } from './PlayerStyle';

export function PortraitExample({ onPress }: { onPress: () => void }) {
  useEffect(() => {
    milestone('portrait_view');
  }, []);
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      style={{
        backgroundColor: '#143727',
        borderColor: '#39765f',
        borderWidth: 1,
        borderRadius: RADIUS.md,
        padding: 12,
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
        <Image source={forward} style={{ width: 46, height: 46, borderRadius: RADIUS.sm }} />
        <Txt style={{ color: '#ffd477' }}>→</Txt>
        <Image source={pixel} style={{ width: 46, height: 46, borderRadius: RADIUS.sm }} />
      </View>
      <View style={{ flexGrow: 1, flexBasis: 132, gap: 4 }}>
        <Txt bold style={{ color: '#f4fff9' }}>
          {P.discover}
        </Txt>
        <Txt v="sm" style={{ color: '#bfe8d4' }}>
          {P.discoverHint}
        </Txt>
      </View>
    </Press>
  );
}

export function PortraitIntro({ cid, trophy }: { cid: string; trophy: boolean }) {
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    void showIntro().then((v) => {
      if (live) setVisible(v);
    });
    return () => {
      live = false;
    };
  }, [cid]);
  if (!visible) return null;
  const dismiss = () => {
    hideIntro();
    setVisible(false);
  };
  return (
    <View style={{ gap: 8 }}>
      <PortraitExample onPress={() => setOpen(true)} />
      <Btn onPress={dismiss}>{P.closePreview}</Btn>
      {open ? (
        <TeamDialog pinTitle title={P.photo} close={dismiss}>
          <StyleEditor cid={cid} trophy={trophy} expanded />
        </TeamDialog>
      ) : null}
    </View>
  );
}
