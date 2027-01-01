import { RADIUS } from '@offside/app-core/design-tokens';
import { milestone } from '@offside/app-core/featureMilestones';
import { PortraitVault } from './PortraitVault';
import { useEffect, useState, type ReactNode } from 'react';
import { View, Image } from 'react-native';
import { useSnapshot } from 'valtio';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { playerStyleText as L } from '@offside/app-core/i18n/ko/playerStyle';
import {
  frames,
  rings,
  permitted,
  readPortrait,
  writePortrait,
  watchPortrait,
  frequency,
  setFrequency,
  modes,
  signature,
  moveName,
  type Portrait as Data,
} from '@offside/app-core/playerStyle';
import { clubMemberNow } from '@offside/app-core/account';
import { accountCache } from '../store';
import { Press, Txt } from '../ui';
import { useColors } from '../theme/useColors';

type Props = { cid: string; trophy?: boolean };
function useStyle(cid: string) {
  const [p, set] = useState(() => readPortrait(cid));
  useEffect(() => {
    const refresh = () => set(readPortrait(cid));
    refresh();
    return watchPortrait(refresh);
  }, [cid]);
  const member = clubMemberNow(useSnapshot(accountCache).value);
  return { p, member };
}
export function Portrait({
  cid,
  trophy = false,
  children,
  size,
}: { size: number; children?: ReactNode } & Props) {
  const { p, member } = useStyle(cid);
  const f = permitted(p.frame, member, trophy) ? p.frame : 'plain';
  if (!p.image && !children) return null;
  return (
    <View
      style={{
        borderRadius: size * 0.16,
        borderWidth: f === 'plain' ? 0 : 2,
        borderColor: rings[f],
      }}
    >
      {p.image ? (
        <Image
          source={{ uri: p.image }}
          style={{ width: size, height: size, borderRadius: size * 0.14 }}
        />
      ) : (
        children
      )}
      {f === 'gold' || f === 'mint' ? (
        <Txt style={{ position: 'absolute', alignSelf: 'center', top: -13, color: rings[f] }}>
          ◆
        </Txt>
      ) : null}
    </View>
  );
}
export function StyleEditor({
  cid,
  expanded = false,
  creating = false,
  trophy = false,
  counts = [],
}: Props & { counts?: number[]; expanded?: boolean; creating?: boolean }) {
  const c = useColors();
  const { p, member } = useStyle(cid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [mode, setMode] = useState(frequency);
  const sig = signature(counts);
  function save(next: Data) {
    const ok = writePortrait(cid, next, creating);
    setError(!ok);
    return ok;
  }
  async function choose() {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });
      if (result.canceled) return;
      milestone('portrait_pick');
      const a = result.assets[0]!;
      const side = Math.min(a.width, a.height);
      const ctx = ImageManipulator.manipulate(a.uri)
        .crop({
          originX: Math.floor((a.width - side) / 2),
          originY: Math.floor((a.height - side) / 2),
          width: side,
          height: side,
        })
        .resize({ width: 512, height: 512 });
      try {
        const img = await ctx.renderAsync();
        try {
          for (const compress of [0.86, 0.68, 0.48, 0.32]) {
            const data = await img.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
            if (data.base64 && data.base64.length < 209960) {
              if (save({ ...p, image: 'data:image/jpeg;base64,' + data.base64 }))
                milestone('portrait_crop');
              return;
            }
          }
          setError(true);
        } finally {
          img.release();
        }
      } finally {
        ctx.release();
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const row = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 } as const;
  function option(label: string, on: boolean, press: () => void, disabled = false, color?: string) {
    return (
      <Press
        key={label}
        disabled={busy || disabled}
        accessibilityState={{ selected: on, disabled: busy || disabled }}
        onPress={press}
        style={{
          ...row,
          flexWrap: 'nowrap',
          justifyContent: 'center',
          backgroundColor: c.surface,
          minHeight: 44,
          paddingHorizontal: 10,
          borderWidth: on ? 2 : 1,
          borderRadius: RADIUS.sm,
          borderColor: on ? c.tint : c.line,
          opacity: disabled ? 0.65 : 1,
        }}
      >
        {color ? (
          <View
            style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 3, borderColor: color }}
          />
        ) : null}
        <Txt bold v="sm">
          {label}
        </Txt>
      </Press>
    );
  }
  return (
    <View style={{ gap: 10, backgroundColor: c.surface2, padding: 14, borderRadius: RADIUS.md }}>
      <View style={row}>
        <Txt bold>{L.photo}</Txt>
        {option(p.image ? L.change : L.add, false, () => void choose())}
        {p.image ? option(L.remove, false, () => save({ ...p, image: '' })) : null}
      </View>
      <Txt tone="muted" v="sm">
        {L.local}
      </Txt>
      {process.env.EXPO_PUBLIC_PORTRAITS === '1' && (
        <PortraitVault
          key={cid + ':' + p.image.slice(-64)}
          image={p.image}
          expanded={expanded || !!p.image}
          apply={(image) => {
            if (save({ ...p, image })) milestone('portrait_apply');
          }}
        />
      )}
      {error ? <Txt accessibilityRole="alert">{L.error}</Txt> : null}
      <Txt bold>{L.frame}</Txt>
      <View style={row}>
        {frames
          .filter((f) => f !== 'champ' || trophy)
          .map((f) =>
            option(
              (f === 'gold' || f === 'mint' ? '★ ' : '') + L[f],
              p.frame === f && permitted(f, member, trophy),
              () => {
                if (permitted(f, clubMemberNow(accountCache.value), trophy))
                  save({ ...p, frame: f });
              },
              !permitted(f, member, trophy),
              rings[f],
            ),
          )}
      </View>
      <Txt tone="muted" v="sm">
        ★ {L.club} · {L.detail}
      </Txt>
      <Txt bold>{L.goal}</Txt>
      <View style={row}>
        {modes.map((m) =>
          option(L[m], m === mode, () => {
            if (setFrequency(m)) setMode(m);
          }),
        )}
      </View>
      <Txt tone="muted" v="sm">
        {sig >= 0 ? L.signature + ' · ' + moveName(sig) + ' × ' + counts[sig] : L.unlock}
      </Txt>
    </View>
  );
}
