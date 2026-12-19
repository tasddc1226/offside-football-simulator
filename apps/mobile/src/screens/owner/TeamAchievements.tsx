// 시즌 업적 탭(웹 team/Team.svelte 의 [data-club-achievements]) — 맨 위 시즌 등급 · 점수 · 구단주 랭킹 · 다음 등급 막대, 다음 목표,
// 분류(선수·팀·구단주·감독) 탭, 고른 분류의 단계별 묶음은 접었다 펴고(다 채우지 못한 첫 단계만 펼쳐 둔다), 감독 분류는
// 잠금 카드로 예고한다. T-11-028 업적마다 점수가 있고 점수 합이 등급이 된다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { AchCategory } from '@offside/contracts/owner-team';
import type { ClubAchievementsResponse } from '@offside/app-core/api/team';
import { hofStart } from '@offside/app-core/state';
import {
  achBonusView,
  achCatShort,
  achDone,
  achGradeName,
  achGradeView,
  achMissing,
  achNear,
  achPoints,
  achReward,
  achRankText,
  achSections,
  achState,
  achTotal,
} from '@offside/app-core/teamOwner';
import { num } from '@offside/app-core/teamText';
import { teamAchText as L } from '@offside/app-core/i18n/ko/teamAch';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { go } from '../../game/nav';
import { appState } from '../../store';
import { mix } from '../../theme/colors';
import { useColors } from '../../theme/useColors';
import { DISPLAY, rem } from '../../theme/type';
import { Card, PitchCard, Press, Txt } from '../../ui';
import { SelectField } from '../settings/parts';
import { HONOR_BANDS } from '@offside/contracts';
import { seasonRecapText as recap } from '@offside/app-core/i18n/ko/seasonRecap';
import { HonorEmblem } from '../../components/HonorEmblem';
import { GradeEmblem } from '../../ui/GradeEmblem';
import { TmTitle } from './TeamParts';
import { tn } from '@offside/game/i18n/names';
import { teamSeasonLabel } from '@offside/app-core/seasonName';
import { seasonOptions } from '../../ui/seasonOptions';

function Stage({ children }: { children: string }) {
  const c = useColors();
  return (
    <View
      style={{
        paddingVertical: 2,
        paddingHorizontal: 6,
        borderRadius: RADIUS.xs,
        backgroundColor: c.surface2,
      }}
    >
      <Txt tone="accent" style={{ fontSize: rem(FONT.caption2), fontWeight: '700' }}>
        {children}
      </Txt>
    </View>
  );
}

/** 진행 막대(웹 .tm-bar). sm은 다음 목표 줄 아래 전체 폭(웹 .tm-bar.sm). */
function Bar({ ratio, sm, label }: { ratio: number; sm?: boolean; label?: string }) {
  const c = useColors();
  const pct = Math.round(ratio * 100);
  return (
    <View
      {...(label
        ? {
            accessible: true,
            accessibilityRole: 'progressbar' as const,
            accessibilityLabel: label,
            accessibilityValue: { min: 0, max: 100, now: pct },
          }
        : { importantForAccessibility: 'no-hide-descendants' as const })}
      style={{
        height: sm ? 6 : 8,
        borderRadius: RADIUS.pill,
        overflow: 'hidden',
        backgroundColor: sm ? c.line : c.surface2,
      }}
    >
      <View
        style={{
          width: `${pct}%`,
          height: '100%',
          borderRadius: RADIUS.pill,
          backgroundColor: c.accent,
        }}
      />
    </View>
  );
}

/** 업적 점수(웹 .tm-pts) — 얻은 점수(또는 다음 목표)는 accent, 아직이면 muted. */
function Pts({ children, got }: { children: string; got: boolean }) {
  return (
    <Txt
      tone={got ? 'accent' : 'muted'}
      style={{
        flexShrink: 0,
        fontFamily: DISPLAY[700],
        fontSize: rem(FONT.label),
        fontVariant: ['tabular-nums'],
      }}
    >
      {children}
    </Txt>
  );
}

function Group({
  g,
  initialOpen,
  newIds,
}: {
  g: ClubAchievementsResponse['groups'][number];
  initialOpen: boolean;
  newIds: ReadonlySet<string>;
}) {
  const c = useColors();
  const [open, setOpen] = useState(initialOpen);
  return (
    <View
      testID={`ach-group-${g.id}`}
      style={{
        borderWidth: 1,
        borderColor: 'transparent',
        borderRadius: RADIUS.md,
        backgroundColor: c.surface2,
      }}
    >
      <Press
        scale={0.99}
        onPress={() => setOpen(!open)}
        accessibilityLabel={L.groupAria({
          stage: tn(g.stage),
          title: tn(g.title),
          done: achDone(g.items),
          total: g.items.length,
        })}
        accessibilityState={{ expanded: open }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 48,
          paddingVertical: 8,
          paddingHorizontal: 12,
        }}
      >
        <Stage>{tn(g.stage)}</Stage>
        <Txt bold style={{ flex: 1, minWidth: 0 }}>
          {tn(g.title)}
        </Txt>
        <Txt tone="accent" style={{ fontFamily: DISPLAY[700] }}>
          {`${achDone(g.items)}/${g.items.length}`}
        </Txt>
      </Press>
      {open ? (
        <View style={{ gap: 6, paddingHorizontal: 12, paddingBottom: 10 }}>
          {g.items.map((i) => (
            <View
              key={i.id}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 8,
                paddingHorizontal: 10,
                borderRadius: RADIUS.sm,
                backgroundColor: c.surface2,
              }}
            >
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Txt style={{ flexShrink: 1 }}>{tn(i.label)}</Txt>
                  {newIds.has(i.id) ? <NewChip /> : null}
                </View>
                {i.desc ? (
                  <Txt tone="muted" style={{ fontSize: rem(FONT.caption2) }}>
                    {i.desc}
                  </Txt>
                ) : null}
                <Txt
                  tone={i.done ? 'accent' : 'muted'}
                  style={{ fontSize: rem(FONT.caption), fontWeight: i.done ? '700' : '400' }}
                >
                  {achState(i)}
                </Txt>
                {i.missing?.length ? (
                  <Txt tone="muted" style={{ fontSize: rem(FONT.caption2) }}>
                    {achMissing(i)}
                  </Txt>
                ) : null}
                {achReward(i) ? (
                  <Txt testID="ach-reward" tone="accent" style={{ fontSize: rem(0.6875) }}>
                    {achReward(i)}
                  </Txt>
                ) : null}
              </View>
              <Pts got={i.points > 0}>{achPoints(i)}</Pts>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** T-11-034 지난번 업적 탭을 본 뒤 새로 오른 업적 표시(웹 .tm-ach-new). */
function NewChip() {
  const c = useColors();
  return (
    <View
      testID="ach-new"
      style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: c.bad }}
    >
      <Txt
        style={{
          color: '#fff',
          fontSize: rem(FONT.caption2),
          lineHeight: rem(FONT.caption2) * 1.3,
          fontWeight: '800',
          letterSpacing: 0.04 * rem(0.625),
        }}
      >
        NEW
      </Txt>
    </View>
  );
}

/** 아직 열리지 않은 감독 분류 예고 카드(웹 .tm-ach-locked.tm-ach-soon). */
function ManagerSoon() {
  const c = useColors();
  return (
    <View
      testID="ach-group-manager"
      accessible
      accessibilityLabel={L.managerSoonAria}
      style={{
        gap: 6,
        padding: 12,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: 'transparent',
        borderRadius: RADIUS.md,
        backgroundColor: c.surface2,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Stage>SOON</Stage>
        <Txt bold style={{ flex: 1 }}>
          {L.managerSoonTitle}
        </Txt>
      </View>
      <Txt tone="muted" v="sm">
        {L.managerSoonNote}
      </Txt>
    </View>
  );
}

export function TeamAchievements({
  ach,
  status,
  newIds,
  load,
}: {
  ach: ClubAchievementsResponse | null;
  status: LoadStatus;
  /** T-11-034 새로 오른 업적(NEW) — 그 분류·단계를 먼저 펼친다. */
  newIds: ReadonlySet<string>;
  load: (season?: number) => void;
}) {
  const c = useColors();
  const [cat, setCat] = useState<AchCategory>('player');
  useEffect(() => {
    const first = ach?.groups.find((g) => g.items.some((i) => newIds.has(i.id)));
    if (first) setCat(first.category);
  }, [ach, newIds]);
  const seasonName = ach ? teamSeasonLabel(ach.season) : '';
  const tot = ach ? achTotal(ach.groups) : null;
  const gv = ach ? achGradeView(ach) : null;
  const sections = ach ? achSections(ach.groups) : [];
  const sec = sections.find((x) => x.id === cat) ?? sections[0];
  const near = ach ? achNear(ach.groups) : [];
  const bonus = ach ? achBonusView(ach.bonus) : null;
  // 단계는 모두 접어 두고, 새로 달성한 업적이 든 단계만 펼친다(웹과 같다).
  const openId = sec?.groups.find((g) => g.items.some((i) => newIds.has(i.id)))?.id ?? null;
  /** 기록실 구단주 랭킹 탭을 연다. */
  function openAchRanking() {
    appState.hof = { ...hofStart(), tab: 'ach' };
    go('hof');
  }
  return (
    <Card gap={12}>
      <TmTitle
        eyebrow="Season achievements"
        title={L.achTitle}
        right={
          ach && ach.seasons.length > 1 ? (
            <SelectField
              label={L.seasonLabel}
              testID="ach-season"
              value={ach.season}
              options={seasonOptions(ach.seasons)}
              onChange={(v) => load(v)}
              style={{ maxWidth: '45%', minHeight: 40 }}
            />
          ) : null
        }
      />
      <LoadState status={status} failText={L.achLoadFail} retry={() => load(ach?.season)}>
        {ach && tot && gv && sec ? (
          <>
            <View style={{ gap: 8 }} testID="ach-summary">
              <PitchCard gap={12} style={{ paddingHorizontal: 14, paddingVertical: 16 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View testID={`ach-grade-${gv.grade.id}`}>
                    <GradeEmblem id={gv.grade.id} size={62} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt bold tone="onPitch" v="h2">
                      {achGradeName(gv.grade)}
                    </Txt>
                    <Txt
                      tone="pitchAccent"
                      bold
                      accessibilityLabel={L.scoreAria({ n: num(ach.score) })}
                      style={{ fontSize: 22, lineHeight: 29 }}
                    >
                      {num(ach.score)} {L.pts}
                    </Txt>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Bar ratio={gv.ratio} label={L.nextGradeBar} />
                  </View>
                  {gv.next ? <GradeEmblem id={gv.next.id} size={30} /> : null}
                </View>
                <Txt tone="onPitch" v="sm">
                  {L.achProgress({
                    head: gv.next
                      ? gv.byRank
                        ? L.toNextGradeRank({ grade: achGradeName(gv.next), n: num(gv.toNext) })
                        : L.toNextGrade({ grade: achGradeName(gv.next), pts: num(gv.toNext) })
                      : L.topGrade,
                    done: tot.done,
                    total: tot.total,
                  })}
                </Txt>
              </PitchCard>
              <Press
                testID="ach-ranking"
                onPress={openAchRanking}
                accessibilityLabel={L.rankAria({ text: achRankText(ach.rank, ach.ranked) })}
                style={{
                  flexDirection: 'row',
                  gap: 8,
                  alignItems: 'center',
                  minHeight: 48,
                  padding: 10,
                  borderRadius: RADIUS.sm,
                  backgroundColor: c.surface2,
                }}
              >
                <Txt v="sm" style={{ flexShrink: 1 }}>
                  {L.rankTitle}
                </Txt>
                <Txt tone="accent" v="sm" bold style={{ textAlign: 'right', flex: 1 }}>
                  {achRankText(ach.rank, ach.ranked)}
                </Txt>
                <Txt tone="muted">›</Txt>
              </Press>
              <Txt tone="muted" v="xs">
                {L.achAbout({ season: seasonName, n: ach.players })}
              </Txt>
              {bonus ? (
                <View
                  testID="ach-bonus"
                  style={{
                    gap: 6,
                    padding: 12,
                    borderRadius: RADIUS.sm,
                    backgroundColor: c.surface2,
                  }}
                >
                  <Txt v="sm" bold>
                    {bonus.title}
                  </Txt>
                  <Txt v="sm">{bonus.next}</Txt>
                  {bonus.got ? (
                    <Txt v="sm" tone="accent">
                      {bonus.got}
                    </Txt>
                  ) : null}
                  <Txt tone="muted" v="xs">
                    {bonus.note}
                  </Txt>
                </View>
              ) : null}
              <AchievementPerks key={ach.season} />
            </View>
            {near.length ? (
              <View style={{ gap: 6 }} testID="ach-near">
                <Txt v="eyebrow">{L.nextGoal}</Txt>
                {near.map((n) => (
                  <View
                    key={n.item.id}
                    style={{
                      gap: 6,
                      paddingVertical: 8,
                      paddingHorizontal: 10,
                      borderRadius: RADIUS.sm,
                      backgroundColor: c.surface2,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Txt bold>{tn(n.item.label)}</Txt>
                        <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
                          {`${n.group} · ${achState(n.item, { worth: false })}`}
                        </Txt>
                      </View>
                      <Pts got>{L.worthPlus({ n: num(n.item.worth) })}</Pts>
                    </View>
                    <Bar ratio={n.ratio} sm />
                  </View>
                ))}
              </View>
            ) : null}
            <View
              accessibilityRole="tablist"
              accessibilityLabel={L.catsAria}
              style={{ flexDirection: 'row', gap: 6 }}
            >
              {sections.map((x) => {
                const on = sec.id === x.id;
                return (
                  <Press
                    key={x.id}
                    scale={0.97}
                    testID={`ach-cat-${x.id}`}
                    onPress={() => setCat(x.id)}
                    accessibilityRole="tab"
                    accessibilityLabel={L.catAria({
                      name: x.name,
                      state: x.locked ? L.catLocked : L.catScore({ n: num(x.score) }),
                    })}
                    accessibilityState={{ selected: on }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: 48,
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 1,
                      paddingVertical: 6,
                      paddingHorizontal: 4,
                      borderWidth: 1,
                      borderColor: on ? c.accent : c.line,
                      borderRadius: RADIUS.sm,
                      backgroundColor: on ? mix(c.accent, c.surface, 0.12) : c.surface,
                    }}
                  >
                    <Txt
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      style={{ fontSize: rem(FONT.body2), fontWeight: '700' }}
                    >
                      {achCatShort(x.id)}
                    </Txt>
                    <Txt
                      num={400}
                      tone={on ? 'accent' : 'muted'}
                      style={{ fontSize: rem(FONT.caption) }}
                    >
                      {x.locked ? '🔒︎' : num(x.score)}
                    </Txt>
                  </Press>
                );
              })}
            </View>
            {sec.locked ? (
              <ManagerSoon />
            ) : (
              sec.groups.map((g) => (
                <Group
                  key={`${ach.season}-${g.id}`}
                  g={g}
                  initialOpen={g.id === openId}
                  newIds={newIds}
                />
              ))
            )}
          </>
        ) : null}
      </LoadState>
    </Card>
  );
}

function AchievementPerks() {
  const c = useColors();
  const [expanded, setExpanded] = useState(false);
  return (
    <View
      testID="ach-perks"
      style={{ gap: 8, backgroundColor: c.surface2, padding: 12, borderRadius: RADIUS.md }}
    >
      <Txt bold>{L.honorRule}</Txt>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        {HONOR_BANDS.achievements.map((band) => (
          <HonorEmblem
            key={band}
            size={60}
            h={{
              kind: 'achievements',
              medal: band === 1 ? 'gold' : band === 10 ? 'silver' : 'bronze',
              ribbon: band === 1 ? recap.bandFirst : recap.ribbonTop({ band }),
            }}
          />
        ))}
      </View>
      <Txt v="sm">{L.perkHonor}</Txt>
      <Press
        onPress={() => setExpanded((v) => !v)}
        accessibilityState={{ expanded }}
        testID="ach-perks-rules"
        style={{
          minHeight: 44,
          borderTopWidth: 1,
          borderColor: c.line,
          flexDirection: 'row',
          gap: 10,
          alignItems: 'center',
        }}
      >
        <Txt bold v="sm" style={{ flex: 1 }}>
          {L.perksTitle}
        </Txt>
        <Txt tone="muted">{expanded ? '−' : '+'}</Txt>
      </Press>
      {expanded ? (
        <>
          {[
            [L.gradeRule, L.perkGrade],
            [L.tierRule, L.perkTier],
          ].map(([title, text]) => (
            <View key={title} style={{ gap: 3 }}>
              <Txt bold v="sm" tone="accent">
                {title}
              </Txt>
              <Txt v="sm">{text}</Txt>
            </View>
          ))}
        </>
      ) : null}
      <Txt tone="muted" v="xs">
        {L.perkNote}
      </Txt>
    </View>
  );
}
