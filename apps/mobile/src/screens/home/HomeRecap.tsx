import { useState, useEffect } from 'react';
import { RADIUS, FONT } from '@offside/app-core/design-tokens';
import {
  watchHomeRecap,
  homeRecapLabel,
  enterHomeRecap,
  type HomeRecapState,
} from '@offside/app-core/homeRecap';
import { go } from '../../game/nav';
import { appState } from '../../store';
import { Press, Txt } from '../../ui';
import { rem } from '../../theme/type';
import { useColors } from '../../theme/useColors';

export function HomeRecap() {
  const [status, setStatus] = useState<HomeRecapState | null>(null);
  const c = useColors();
  useEffect(() => watchHomeRecap(setStatus), []);
  if (!status) return null;
  const label = homeRecapLabel(status);
  return (
    <Press
      testID="home-recap"
      accessibilityLabel={label.title + ', ' + label.action}
      onPress={() => enterHomeRecap(status, appState, go)}
      style={{
        backgroundColor: c.pitch,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 56,
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderRadius: RADIUS.md,
      }}
    >
      <Txt bold style={{ color: c.onPitch, flex: 1 }}>
        {label.title}
      </Txt>
      <Txt bold style={{ color: c.pitchAccent, fontSize: rem(FONT.label), maxWidth: '48%' }}>
        {label.action}
      </Txt>
      <Txt bold style={{ color: c.pitchAccent, fontSize: 24 }}>
        ›
      </Txt>
    </Press>
  );
}
