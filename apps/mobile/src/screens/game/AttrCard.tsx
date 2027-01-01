// 능력치 카드(웹 AttrCard.svelte): 레이더 · 범례 · 포지션별 OVR · 세부 능력치 목록(2단, T-11-353 OVR 반영 %) · 안내 · 성장이 느린 이유.
import { FONT } from '@offside/app-core/design-tokens';
import { Text, View, useWindowDimensions } from 'react-native';
import { attrData } from '@offside/app-core/format';
import { gameAttrText as L } from '@offside/app-core/i18n/ko/gameAttr';
import { ovr } from '@offside/game/attributes';
import type { GameState } from '@offside/game/types';
import { mixColor } from '../../sheets/parts';
import { useColors } from '../../theme/useColors';
import type { Colors } from '../../theme/colors';
import { DISPLAY, num, rem } from '../../theme/type';
import { Card } from '../../ui/Card';
import { Pill } from '../../ui/bits';
import { Txt } from '../../ui/Txt';
import { Radar } from './Radar';
import { growthDirectionText } from '@offside/app-core/ratingReport';
import { ratingReportText as R } from '@offside/app-core/i18n/ko/ratingReport';

type Data = ReturnType<typeof attrData>;

/** 웹 .t1~.t4 — 능력치 등급 색(80↑ 좋음 · 70↑ · 50↑ · 그 아래 나쁨). */
const tierColor = (c: Colors, t: 't1' | 't2' | 't3' | 't4') =>
  t === 't4' ? c.good : t === 't3' ? mixColor(c.good, c.accent, 55) : t === 't2' ? c.warn : c.bad;

/** 웹 CSS columns: 2 — 그룹을 위에서부터 채우다 높이가 반을 넘는 자리에서 다음 단으로 넘긴다. */
function splitColumns(groups: Data['groups']): [Data['groups'], Data['groups']] {
  const h = groups.map((g) => 1.6 + g.rows.length);
  const total = h.reduce((a, b) => a + b, 0);
  let acc = 0;
  let cut = groups.length;
  for (let i = 0; i < groups.length; i++) {
    if (acc + h[i]! / 2 > total / 2) {
      cut = i;
      break;
    }
    acc += h[i]!;
  }
  return [groups.slice(0, cut), groups.slice(cut)];
}

function Group({ g }: { g: Data['groups'][number] }) {
  const c = useColors();
  return (
    <View style={{ marginBottom: 14 }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: 8,
          paddingBottom: 4,
          marginBottom: 4,
          borderBottomWidth: 1,
          borderBottomColor: c.line,
        }}
      >
        <Txt style={{ flexShrink: 1, fontSize: rem(FONT.body2), fontWeight: '700' }}>
          <Txt
            tone="muted"
            style={{
              fontFamily: DISPLAY[400],
              fontSize: rem(FONT.caption),
              letterSpacing: rem(0.75) * 0.08,
            }}
          >{`${g.abbr}  `}</Txt>
          {g.labelKr}
          {g.ovrPct ? (
            <Txt tone="muted" style={{ fontSize: rem(FONT.caption2), fontWeight: '400' }}>
              {/* 좁으면 이 글만 통째로 다음 줄로 내려간다(숫자와 %가 떨어지지 않게). */}
              {`  ${L.shareLabel({ pct: g.ovrPct }).replaceAll(' ', '\u00a0')}`}
            </Txt>
          ) : null}
        </Txt>
        <Txt
          style={[
            num(700),
            {
              fontSize: rem(FONT.title2),
              lineHeight: rem(FONT.title2),
              color: tierColor(c, g.tier),
            },
          ]}
        >
          {g.value}
        </Txt>
      </View>
      {g.rows.map((row) => (
        <View
          key={row.key}
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: 8,
            paddingVertical: 2,
          }}
        >
          <Txt
            tone={row.bold ? 'ink' : 'muted'}
            style={{
              flexShrink: 1,
              fontSize: rem(FONT.label),
              fontWeight: row.bold ? '600' : '400',
            }}
          >
            {row.name}
          </Txt>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            {row.ovrPct ? (
              <Txt tone="muted" style={{ fontSize: rem(FONT.caption2) }}>{`${row.ovrPct}%`}</Txt>
            ) : null}
            <Txt style={[num(700), { fontSize: rem(FONT.body), color: tierColor(c, row.tier) }]}>
              {row.value}
            </Txt>
          </View>
        </View>
      ))}
    </View>
  );
}

export function AttrCard({ s }: { s: GameState }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const d = attrData(s);
  const [colA, colB] = splitColumns(d.groups);
  // 웹은 화면 폭 330px 이하에서 한 단으로 줄인다.
  const one = width <= 330;
  return (
    <Card gap={0}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          marginTop: 2,
        }}
      >
        <Txt v="h2" accessibilityRole="header">
          {L.title}
        </Txt>
        <Pill>{`${d.roleName} · OVR ${ovr(s)}`}</Pill>
      </View>
      <Radar s={s} />
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 }}
      >
        <View style={{ width: 16, marginLeft: 8, borderTopWidth: 2, borderTopColor: c.accent }} />
        <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
          {L.legendNow}
        </Txt>
        <View
          style={{
            width: 16,
            marginLeft: 8,
            borderTopWidth: 2,
            borderTopColor: c.muted,
            borderStyle: 'dashed',
          }}
        />
        <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
          {L.legendPrev}
        </Txt>
      </View>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          columnGap: 14,
          rowGap: 4,
          marginTop: 12,
          paddingTop: 12,
          borderTopWidth: 1,
          borderTopColor: c.line,
        }}
      >
        <Txt tone="muted" style={{ fontSize: rem(FONT.label) }}>
          {L.roleOvr}
        </Txt>
        {d.roles.map((r) => {
          const color = r.on ? c.accentText : c.muted;
          return (
            <Txt
              key={r.role}
              accessibilityLabel={`${r.title} ${r.ovr}`}
              style={{
                fontFamily: DISPLAY[600],
                fontSize: rem(FONT.label),
                letterSpacing: rem(0.8125) * 0.06,
                color,
              }}
            >
              {`${r.role} `}
              <Text
                style={[
                  num(700),
                  {
                    fontSize: rem(FONT.title3),
                    letterSpacing: 0,
                    color: r.on ? c.accentText : c.ink,
                  },
                ]}
              >
                {r.ovr}
              </Text>
            </Txt>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 24, marginTop: 14 }}>
        {(one ? [d.groups] : [colA, colB]).map((col, i) => (
          <View key={i} style={{ flex: 1 }}>
            {col.map((g) => (
              <Group key={g.key} g={g} />
            ))}
          </View>
        ))}
      </View>
      <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
        <Txt style={{ fontSize: rem(FONT.caption), fontWeight: '700' }}>{L.noteBold}</Txt>
        {`${L.noteRest({ role: d.roleName })} ${L.shareNote}`}
      </Txt>
      {d.ovrBlock ? (
        <Txt style={{ fontSize: rem(FONT.caption), marginTop: 6 }} testID="ovr-block">
          <Txt style={{ fontSize: rem(FONT.caption), fontWeight: '700' }}>{L.blockTitle}</Txt>
          {` · ${L.blockLine(d.ovrBlock)}`}
        </Txt>
      ) : null}
      {d.growthNote ? (
        <Txt style={{ fontSize: rem(FONT.caption), marginTop: 6, color: c.warn }}>
          <Txt style={{ fontSize: rem(FONT.caption), fontWeight: '700', color: c.warn }}>
            {L.growthTitle}
          </Txt>
          {` · ${d.growthNote}`}
        </Txt>
      ) : null}
      <Txt style={{ fontSize: rem(FONT.caption), marginTop: 6 }} testID="growth-dir">
        <Txt style={{ fontSize: rem(FONT.caption), fontWeight: '700' }}>{R.dirTitle}</Txt>
        {` · ${growthDirectionText(d.growthDir.d, d.growthDir.attr)}`}
      </Txt>
    </Card>
  );
}
