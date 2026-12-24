// 시즌 결산 시트(웹 sheets/SeasonResult.svelte): 기록·수상·대회·국가대표·시상식·여정·새 칭호·팬 반응.
// 모션(CH 배지 팝, 스카우트 카드 팝, 팬 반응 순차 등장)은 웹 CSS 애니메이션 자리 — 동작 줄이기면 바로 보인다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { TrophyEmblem } from '../ui/TrophyEmblem';
import { careerMomentText as CM } from '@offside/app-core/i18n/ko/careerMoment';
import { View } from 'react-native';
import { useSnapshot } from 'valtio';
import { visibleSeasonNotes } from '@offside/app-core/potential-view';
import type { SheetView } from '@offside/app-core/sheets';
import { sheetPlayText as L } from '@offside/app-core/i18n/ko/sheetPlay';
import { sheetCoreText } from '@offside/app-core/i18n/ko/sheetCore';
import { NewTitles } from '../screens/game/NewTitles';
import { alpha } from '../theme/colors';
import { useColors } from '../theme/useColors';
import { rem } from '../theme/type';
import { Txt } from '../ui/Txt';
import { Enter, Pop } from './anim';
import { Hl, StatGrid, mixColor } from './parts';
import { growthDirectionText } from '@offside/app-core/ratingReport';
import { CoachTarget } from '../components/Coachmark';
import { EraCard } from '../screens/game/EraRival';

export function SeasonResult({ v }: { v: Extract<SheetView, { kind: 'season' }> }) {
  const s = useSnapshot(v);
  const c = useColors();
  const notes = visibleSeasonNotes(s.notes, s.rescoutEnd);
  return (
    <>
      <Txt v="eyebrow">{s.eyebrow}</Txt>
      <Txt v="h2" accessibilityRole="header">
        {s.title}
      </Txt>
      {s.ch.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {s.ch.map((x, i) => (
            <Pop key={i} from={0.4} ms={340} delay={120 + i * 90}>
              <View
                style={{
                  paddingVertical: 2,
                  paddingHorizontal: 6,
                  borderRadius: RADIUS.pill,
                  backgroundColor: mixColor(c.accent, c.surface, 22),
                  borderWidth: 1,
                  borderColor: alpha(c.accent, 0.55),
                }}
              >
                <Txt
                  style={{
                    fontSize: rem(FONT.caption2),
                    fontWeight: '700',
                    letterSpacing: rem(0.625) * 0.04,
                    color: c.accentText,
                  }}
                >{`CH · ${x}`}</Txt>
              </View>
            </Pop>
          ))}
        </View>
      ) : null}
      <CoachTarget id="season">
        <StatGrid
          mt={14}
          items={[
            { key: 'apps', v: s.stats.apps, l: sheetCoreText.tallyApps },
            { key: 'goals', v: s.stats.goals, l: sheetCoreText.tallyGoals },
            { key: 'col', v: s.stats.col, l: s.stats.colLabel },
            { key: 'rating', v: s.stats.rating, l: sheetCoreText.tallyRating },
          ]}
        />
      </CoachTarget>
      {s.ovr ? (
        <Txt bold center testID="season-ovr" style={{ marginTop: 14 }}>
          {s.ovr}
        </Txt>
      ) : null}
      {s.trophyHonors?.length ? (
        <View
          accessibilityLabel={CM.trophies}
          testID="season-trophies"
          style={{ gap: 10, marginTop: 14 }}
        >
          {s.trophyHonors.map((t, i) => (
            <View
              key={i}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                padding: 12,
                borderWidth: 1,
                borderColor: 'transparent',
                borderRadius: RADIUS.md,
                backgroundColor: c.surface2,
              }}
            >
              <Enter kind="translateY" from={10} ms={480}>
                <TrophyEmblem
                  art={t.art}
                  comp={t.comp}
                  medal={t.medal}
                  size={48}
                  still
                  color={c.accent}
                />
              </Enter>
              <Txt bold style={{ flex: 1, fontSize: rem(FONT.body2), color: c.accentText }}>
                {t.name}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
      {s.honors.length ? (
        <View style={{ gap: 10 }}>
          {s.honors.map((t, i) => (
            <Hl key={i}>
              <Txt style={{ fontSize: rem(FONT.body2), fontWeight: '700' }}>{t}</Txt>
            </Hl>
          ))}
        </View>
      ) : null}
      {s.promo ? (
        <Pop from={0.4} ms={400} delay={160}>
          <View
            style={{
              gap: 4,
              padding: 12,
              borderRadius: RADIUS.md,
              backgroundColor: mixColor(c.accent, c.surface, 14),
              borderWidth: 1,
              borderColor: alpha(c.accent, 0.55),
            }}
          >
            <Txt v="eyebrow">Promotion</Txt>
            <Txt bold style={{ color: c.accentText }}>
              {L.promoTitle}
            </Txt>
            <Txt v="sm" tone="muted">
              {L.promoBodyApp({ club: s.promo.club })}
            </Txt>
            <Txt v="xs" tone="muted">
              {L.promoDownApp({ club: s.promo.down })}
            </Txt>
          </View>
        </Pop>
      ) : null}
      {s.era ? <EraCard v={s.era} /> : null}
      {s.comps.length ? (
        <View>
          <Txt v="eyebrow" style={{ marginBottom: 6 }}>
            {L.comps}
          </Txt>
          {s.comps.map((x, i) => (
            <Txt key={i} tone="muted">
              {x}
            </Txt>
          ))}
          {(s.compPaths ?? []).map((p) => (
            <Txt key={p.key} v="sm" tone="muted" testID={`comp-path-${p.key}`}>
              {`${p.name} · ${p.line}`}
            </Txt>
          ))}
        </View>
      ) : null}
      {s.tours.length ? (
        <View>
          <Txt v="eyebrow" style={{ marginBottom: 6 }}>
            {L.tours}
          </Txt>
          {s.tours.map((x, i) => (
            <View key={i} style={{ gap: 2 }}>
              <Txt>
                <Txt style={{ fontWeight: '700' }}>{x.name}</Txt>
                {` — ${x.stage}`}
                {x.note ? <Txt tone="muted">{`  (${x.note})`}</Txt> : null}
              </Txt>
              {x.lines.map((l, j) => (
                <Txt key={j} v="xs" tone="muted">
                  {l}
                </Txt>
              ))}
            </View>
          ))}
        </View>
      ) : null}
      {s.gala.length ? (
        <View style={{ gap: 0 }}>
          <Txt v="eyebrow" style={{ marginBottom: 6 }}>
            {L.gala}
          </Txt>
          {s.gala.map((g, i) => (
            <Hl key={i}>
              <Txt style={{ fontSize: rem(FONT.body2), fontWeight: '700' }}>{g}</Txt>
            </Hl>
          ))}
        </View>
      ) : null}
      {s.miles.length ? (
        <View>
          <Txt v="eyebrow" style={{ marginBottom: 6 }}>
            {L.miles}
          </Txt>
          {s.miles.map((m, i) => (
            <Txt key={i}>{`· ${m}`}</Txt>
          ))}
        </View>
      ) : null}
      {s.legend ? (
        <View testID="season-legend">
          <Txt v="eyebrow" style={{ marginBottom: 6 }}>
            {L.legendGain}
          </Txt>
          <Txt>{s.legend.line}</Txt>
          {s.legend.cross ? (
            <Hl>
              <Txt
                style={{ fontSize: rem(FONT.body2), fontWeight: '700' }}
                testID="season-legend-cross"
              >
                {s.legend.cross}
              </Txt>
            </Hl>
          ) : null}
        </View>
      ) : null}
      <NewTitles titles={s.titles} pop />
      {notes.length ? <Txt tone="muted">{notes.join(' · ')}</Txt> : null}
      {s.scoutHint ? (
        <View>
          <Txt v="eyebrow" style={{ marginBottom: 6 }}>
            {L.scoutHint}
          </Txt>
          <Txt>{`“${s.scoutHint}”`}</Txt>
          {s.seasonTrend ? (
            <Txt tone="muted" style={{ fontSize: rem(FONT.label), marginTop: 4 }}>
              {s.seasonTrend}
            </Txt>
          ) : null}
        </View>
      ) : s.seasonTrend ? (
        <Txt tone="muted" style={{ fontSize: rem(FONT.label) }}>
          {s.seasonTrend}
        </Txt>
      ) : null}
      {s.growthDir ? (
        <Txt tone="muted" style={{ fontSize: rem(FONT.label) }} testID="season-growth-dir">
          {growthDirectionText(s.growthDir.d, s.growthDir.attr)}
        </Txt>
      ) : null}
      <View>
        <Txt v="eyebrow" style={{ marginBottom: 6 }}>
          {L.fans}
        </Txt>
        <View style={{ gap: 6 }}>
          {s.fans.map((f, i) => (
            <Enter key={i} kind="translateX" from={-14} ms={320} delay={200 + i * 110}>
              <View
                // T-11-221 읽기만 하는 줄 — 버튼처럼 보이지 않게 테두리 없는 인용 줄(웹 .fan-line).
                style={{
                  paddingVertical: 3,
                  paddingLeft: 10,
                  borderLeftWidth: 2,
                  borderLeftColor: alpha(c.accent, 0.45),
                }}
              >
                <Txt style={{ fontSize: rem(FONT.label) }}>
                  <Txt accessibilityElementsHidden style={{ fontSize: rem(FONT.label) }}>
                    {'💗 '}
                  </Txt>
                  {f}
                </Txt>
              </View>
            </Enter>
          ))}
        </View>
      </View>
      <Txt tone="muted">{L.ageApp({ age: s.age })}</Txt>
    </>
  );
}
