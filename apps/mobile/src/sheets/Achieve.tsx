// T-11-034 업적 달성 알림 본문(웹 sheets/Achieve.svelte) — 등급 엠블럼(올랐으면 크게, 이전 → 지금), 새 업적과 얻은 점수,
// 지금 점수·다음 등급까지.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { View } from 'react-native';
import { useSnapshot } from 'valtio';
import type { SheetView } from '@offside/app-core/sheets';
import { sheetAchieveText as L } from '@offside/app-core/i18n/ko/sheetAchieve';
import { num as n } from '@offside/app-core/teamText';
import { useColors } from '../theme/useColors';
import { rem } from '../theme/type';
import { GradeEmblem } from '../ui/GradeEmblem';
import { Txt } from '../ui/Txt';
import { Pop } from './anim';

export function Achieve({ v }: { v: Extract<SheetView, { kind: 'achieve' }> }) {
  const s = useSnapshot(v);
  const c = useColors();
  return (
    <>
      {s.eyebrow ? <Txt v="eyebrow">{s.eyebrow}</Txt> : null}
      <View
        testID="ach-sheet"
        style={{ alignItems: 'center', gap: 6, marginTop: 4, marginBottom: 10 }}
      >
        <Pop ms={500}>
          <GradeEmblem id={s.grade.id} size={s.from ? 96 : 64} />
        </Pop>
        <Txt v="h2" accessibilityRole="header" style={{ textAlign: 'center' }}>
          {s.title}
        </Txt>
        {s.from ? (
          <View
            accessible
            accessibilityLabel={L.fromTo({ from: s.from.name, to: s.grade.name })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <GradeEmblem id={s.from.id} size={20} />
            <Txt tone="muted" style={{ fontSize: rem(FONT.body2) }}>
              {s.from.name}
            </Txt>
            <Txt tone="muted" style={{ fontSize: rem(FONT.body2), marginHorizontal: 4 }}>
              →
            </Txt>
            <GradeEmblem id={s.grade.id} size={20} />
            <Txt style={{ fontSize: rem(FONT.body2), fontWeight: '700' }}>{s.grade.name}</Txt>
          </View>
        ) : null}
      </View>
      <View style={{ gap: 6 }}>
        {s.items.map((it, i) => (
          <View
            key={i}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: 12,
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: RADIUS.sm,
              backgroundColor: c.surface2,
            }}
          >
            <Txt style={{ flexShrink: 1, fontSize: rem(FONT.body2) }}>{it.label}</Txt>
            <Txt style={{ fontSize: rem(FONT.body2), fontWeight: '700' }}>+{n(it.gained)}</Txt>
          </View>
        ))}
        {s.more > 0 ? (
          <View
            style={{
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: RADIUS.sm,
              backgroundColor: c.surface2,
            }}
          >
            <Txt tone="muted" style={{ fontSize: rem(FONT.body2) }}>
              {L.more({ n: s.more })}
            </Txt>
          </View>
        ) : null}
      </View>
      {s.reward ? (
        <View
          testID="ach-reward"
          style={{
            marginTop: 10,
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: c.accent,
            backgroundColor: c.surface2,
          }}
        >
          <Txt
            tone="accent"
            style={{ fontSize: rem(FONT.body2), fontWeight: '700', textAlign: 'center' }}
          >
            {s.reward}
          </Txt>
        </View>
      ) : null}
      <Txt tone="muted" style={{ fontSize: rem(FONT.label), textAlign: 'center', marginTop: 8 }}>
        <Txt style={{ fontSize: rem(FONT.label), fontWeight: '700' }}>
          {L.gainedPts({ n: n(s.gained) })}
        </Txt>
        {` · ${L.nowPts({ n: n(s.score) })}${s.next ? ` · ${s.next}` : ''}`}
      </Txt>
    </>
  );
}
