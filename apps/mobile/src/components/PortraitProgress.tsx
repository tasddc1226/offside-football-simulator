import { RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useState } from 'react';
import { Modal, View, Image, ScrollView, useWindowDimensions } from 'react-native';
import { useSnapshot } from 'valtio';
import {
  Canvas,
  Group,
  Image as PixelImage,
  Rect,
  Skia,
  FilterMode,
  rect,
  type SkImage,
} from '@shopify/react-native-skia';
import {
  portraitGrids,
  portraitSweep,
  watchPortraitSweep,
  type PortraitPreview,
} from '@offside/app-core/portraitVault';
import { playerStyleText as L } from '@offside/app-core/i18n/ko/playerStyle';
import { prefs } from '../store';
import { Btn, Txt } from '../ui';
import { useColors } from '../theme/useColors';

function Mosaic({ source, size }: { source: string; size: number }) {
  const [layers, setLayers] = useState<SkImage[]>([]);
  const [frame, setFrame] = useState(() => portraitSweep(0));
  useEffect(() => {
    // The editor already supplies a small JPEG. Keep all preview pixels in memory.
    const bytes = Skia.Data.fromBase64(source.slice(source.indexOf(',') + 1));
    const photo = Skia.Image.MakeImageFromEncoded(bytes);
    if (!photo) return;
    const paint = Skia.Paint();
    const snapshots: SkImage[] = [];
    for (const n of portraitGrids) {
      const surface = Skia.Surface.Make(n, n);
      if (!surface) return;
      surface
        .getCanvas()
        .drawImageRect(photo, rect(0, 0, photo.width(), photo.height()), rect(0, 0, n, n), paint);
      surface.flush();
      snapshots.push(surface.makeImageSnapshot());
      surface.dispose();
    }
    setLayers(snapshots);
    return watchPortraitSweep(setFrame);
  }, [source]);
  if (!layers.length) return null;
  const { line, before, after, upward } = frame;
  const y = line * size;
  const layer = (i: number) => (
    <PixelImage
      image={layers[i]!}
      sampling={{ filter: FilterMode.Nearest }}
      x={0}
      y={0}
      width={size}
      height={size}
    />
  );
  return (
    <Canvas style={{ position: 'absolute', width: size, height: size }}>
      {before >= 0 && layer(before)}
      <Group clip={rect(0, upward ? y : 0, size, upward ? size - y : y)}>{layer(after)}</Group>
      <Rect x={0} y={y - 4} width={size} height={9} color="#f0b437" opacity={0.35} />
      <Rect x={0} y={y - 1} width={size} height={2} color="#ffe39a" />
    </Canvas>
  );
}

export default function PortraitProgress({
  preview,
  close,
  apply,
}: {
  preview: PortraitPreview;
  close: () => void;
  apply: (image: string) => void;
}) {
  const c = useColors();
  const { motionOK } = useSnapshot(prefs);
  const { width, height } = useWindowDimensions();
  const size = Math.max(1, Math.floor(Math.min(216, width - 78, height * 0.38)));
  const { source, result } = preview;
  return (
    <Modal visible transparent onRequestClose={close}>
      <View
        style={{
          flex: 1,
          padding: 16,
          backgroundColor: 'rgba(3,14,10,.79)',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <ScrollView
          style={{
            flexGrow: 0,
            width: '100%',
            maxWidth: 360,
            maxHeight: '90%',
            backgroundColor: c.surface,
            borderRadius: RADIUS.lg,
          }}
          contentContainerStyle={{ padding: 20, gap: 12 }}
          accessibilityViewIsModal
        >
          <Txt v="h2" bold accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
            {result ? L.drawn : L.drawing}
          </Txt>
          <View
            style={{
              alignSelf: 'center',
              borderWidth: 2,
              borderColor: result ? c.pitchAccent : 'transparent',
              borderRadius: RADIUS.lg,
            }}
          >
            <View
              style={{
                width: size,
                height: size,
                borderRadius: RADIUS.lg,
                overflow: 'hidden',
                backgroundColor: c.pitch,
              }}
            >
              <Image
                accessibilityLabel={L.photo}
                source={{ uri: result ?? source }}
                style={{ width: size, height: size }}
              />
              {!result && motionOK && <Mosaic source={source} size={size} />}
            </View>
          </View>
          <Txt v="sm" tone="muted" style={{ textAlign: 'center' }}>
            {result ? L.drawnHint : L.drawHint}
          </Txt>
          {result && (
            <Btn
              kind="primary"
              block
              onPress={() => {
                close();
                apply(result);
              }}
            >
              {L.usePortrait}
            </Btn>
          )}
          <Btn block onPress={close}>
            {L.closePreview}
          </Btn>
        </ScrollView>
      </View>
    </Modal>
  );
}
