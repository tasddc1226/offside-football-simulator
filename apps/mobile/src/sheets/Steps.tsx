// 진행 단계 시트(웹 sheets/Steps.svelte): 제목 · 채워지는 막대 · 단계 목록(지금 ▸ · 지난 ✓).
import { FONT } from '@offside/app-core/design-tokens';
import { View } from 'react-native';
import { useSnapshot } from 'valtio';
import type { SheetView } from '@offside/app-core/sheets';
import { useColors } from '../theme/useColors';
import { rem } from '../theme/type';
import { Txt } from '../ui/Txt';
import { ProgBar, SkipLink } from './parts';

export function Steps({
  v,
  compact = false,
}: {
  v: Extract<SheetView, { kind: 'steps' }>;
  compact?: boolean;
}) {
  const s = useSnapshot(v);
  const c = useColors();
  return (
    <>
      {!compact ? <Txt v="eyebrow">{s.title}</Txt> : null}
      <ProgBar progress={s.progress} fill={s.fill} />
      <View style={{ gap: 6 }}>
        {s.steps.map((t, i) => {
          const on = i === s.active;
          const done = i < s.active;
          return (
            <Txt
              key={i}
              tone={on ? 'ink' : 'muted'}
              style={{ fontSize: rem(FONT.body2), lineHeight: rem(FONT.body2) * 1.55 }}
            >
              {on ? <Txt style={{ color: c.accent }}>{'▸ '}</Txt> : null}
              {done ? <Txt style={{ color: c.good }}>{'✓ '}</Txt> : null}
              {t}
            </Txt>
          );
        })}
      </View>
      {s.skip && !compact ? <SkipLink onPress={() => v.skip?.()} /> : null}
    </>
  );
}
