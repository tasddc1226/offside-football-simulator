import { RADIUS } from '@offside/app-core/design-tokens';
import { useState } from 'react';
import { View } from 'react-native';
import { POS, type Pos } from '@offside/game/data';
import { positionGuide } from '@offside/app-core/careerGuide';
import { careerGuideText as L } from '@offside/app-core/i18n/ko/careerGuide';
import { Txt } from '../../ui/Txt';
import { Press } from '../../ui/Press';
import { DisclosureRow } from '../../ui/Disclosure';
import { useColors } from '../../theme/useColors';
/** 선수 유형 도감(T-11-355, 웹 PositionGuide.svelte) — 선수 생성 · 시즌 탭 · 확률 도감이 같이 쓴다. */
export function PositionGuide({ pos, initialOpen = false }: { pos: Pos; initialOpen?: boolean }) {
  const c = useColors();
  const [open, setOpen] = useState(initialOpen);
  const [chosen, setChosen] = useState<Pos | null>(null);
  const current = chosen ?? pos;
  return (
    <View>
      <DisclosureRow
        open={open}
        onToggle={() => setOpen(!open)}
        label={L.guideTitle}
        testID="position-guide"
      />
      {open ? (
        <View style={{ gap: 12, paddingBottom: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(['FW', 'MF', 'DF', 'GK'] as const).map((p) => (
              <Press
                key={p}
                accessibilityRole="button"
                accessibilityState={{ selected: current === p }}
                onPress={() => setChosen(p)}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  justifyContent: 'center',
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: 'transparent',
                  backgroundColor: current === p ? c.pitch : c.surface2,
                }}
              >
                <Txt v="sm" bold style={{ color: current === p ? c.onPitch : c.ink }}>
                  {POS[p].label}
                </Txt>
              </Press>
            ))}
          </View>
          <Txt v="sm" tone="muted">
            {L.guideNote}
          </Txt>
          {positionGuide(current).map((e) => (
            <View
              key={e.id}
              style={{
                padding: 10,
                gap: 4,
                borderWidth: 1,
                borderColor: 'transparent',
                backgroundColor: c.surface2,
                borderRadius: RADIUS.sm,
              }}
            >
              <Txt style={{ fontWeight: '700' }}>{e.name}</Txt>
              <Txt v="sm" tone="muted">
                {e.desc}
              </Txt>
              <Txt v="sm">
                {L.focusLabel} · {e.focus}
              </Txt>
              {e.combos.length ? (
                <Txt v="sm" testID={`type-combos-${e.id}`}>
                  {`${L.combosLabel} · ${e.combos.join(', ')}`}
                </Txt>
              ) : null}
              {e.exceptions.map((x) => (
                <Txt key={x.id} v="sm" testID={`type-exception-${e.id}`}>
                  {`${L.exceptionLabel(x)} · ${x.combos.join(', ')}`}
                </Txt>
              ))}
              {e.synergies.length ? (
                <Txt v="sm" testID={`type-synergies-${e.id}`}>
                  {`${L.synergyLabel} · ${e.synergies.map((s) => L.synergyItem(s)).join(', ')}`}
                </Txt>
              ) : null}
            </View>
          ))}
          <Txt v="sm" tone="muted">
            {L.synergyNote}
          </Txt>
        </View>
      ) : null}
    </View>
  );
}
