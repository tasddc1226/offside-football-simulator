// T-10-076 기록실 '영구결번' 탭(웹 RetiredWall.svelte) — 결번을 구단별로 보고, 구단을 고르면 그 구단의 결번 타일을 본다.
// 타일은 구단 홈 유니폼 도트 액자(RnFrame), 바탕은 구단 엠블럼 색(rnStyle), 누르면 그 선수의 은퇴 상세.
// T-11-029 결번은 시즌마다 따로 — 개막한 시즌이 둘 이상이면 시즌 탭을 보인다(웹과 같다).
// T-11-101 열 때는 요약(구단별 수 + 최근 8개)만 받는다. 타일은 구단을 고르거나 최신순 전체를 열 때 그 몫만 받는다.
import { rnSections } from '@offside/app-core/retiredWall';
import OwnerLegends from './OwnerLegends';
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { proxy, useSnapshot } from 'valtio';
import type { CareerPos, RetiredNumbersResponse, RetiredNumbersSummary } from '@offside/contracts';
import {
  displaySeasonAt,
  PRESEASON,
  SERVICE_SEASONS,
  seasonById,
} from '@offside/contracts/service-seasons';
import {
  getRetiredNumbersOfClub,
  getRetiredNumbersPage,
  getRetiredNumbersSummary,
} from '@offside/app-core/api/client';
import { playerName } from '@offside/app-core/format';
import { RN_DEFAULT, rnColors } from '@offside/app-core/rnStyle';
import {
  rnByLeague,
  rnClubName as clubName,
  rnDay as day,
  rnFreeNumbers,
  rnLeagueName as leagueOf,
} from '@offside/app-core/retiredWall';
import { scrollTo } from '../../ui/scroll';
import { hofText as H } from '@offside/app-core/i18n/ko/hof';
import { POS } from '@offside/game/data';
import { loadHOF } from '@offside/game/hof-store';
import { Laurel, useMedal } from '../../components/Laurel';
import { RnFrame } from '../../components/RnFrame';
import { openPublicLegendById } from '../../game/host';
import { alpha } from '../../theme/colors';
import { DISPLAY, rem } from '../../theme/type';
import { type Colors } from '../../theme/colors';
import { useColors } from '../../theme/useColors';
import { Btn } from '../../ui/Btn';
import { Card } from '../../ui/Card';
import { Skeleton } from '../../ui/Skeleton';
import { ClubMark } from '../../ui/ClubBadge';
import { Press } from '../../ui/Press';
import { Txt } from '../../ui/Txt';
import { WindowedRows } from '../../ui/WindowedRows';
import { POS_GROUPS, FILTER_DETAILS_OF, type DetailPos } from '@offside/contracts/positions';
import { kstMonthDayHour } from '@offside/app-core/boardText';
import { RecordsSelect, RecordsChips, RECORDS_TOUCH } from './RecordsControls';
import { hofRnText as L } from '@offside/app-core/i18n/ko/hofRn';
import { seasonLabel, teamSeasonLabel } from '@offside/app-core/seasonName';
import { useSeasonNow } from '../../ui/useSeasonNow';
import { useRefresh } from '../../ui/refresh';
import { seasonOptions } from '../../ui/seasonOptions';

type Item = RetiredNumbersResponse['items'][number];
type ClubSum = RetiredNumbersSummary['clubs'][number];
type Wall = NonNullable<RetiredNumbersSummary['wall']>[number];

// 화면(첫 화면·구단·최신순 전체)·구단 정렬·시즌 선택은 선수 상세에 다녀와도 그대로 둔다(화면이 다시 그려져도 모듈 값은 남는다).
// season이 null이면 지금 시즌(개막 전이면 프리시즌). 포지션 필터는 구단 화면에서만 쓴다.
const view = proxy<{
  season: number | null;
  screen: 'home' | 'club' | 'recent';
  clubId: string | null;
  dpos: DetailPos | null;
  pos: CareerPos | null;
  /** T-11-193 첫 화면의 명예의 벽 펼침. 명판이 수백 개라 기본은 접어 둔다. */
  wallOpen: boolean;
}>({
  season: null,
  screen: 'home',
  clubId: null,
  dpos: null,
  pos: null,
  wallOpen: false,
});

const GAP = 8;
const MIN_TILE = 90;
const SHIRT_W = 66;

type TileOpts = {
  c: Colors;
  width: number;
  /** 한 줄의 타일 수. */
  cols: number;
  myIds: ReadonlySet<string>;
  filteredPos: boolean;
};

/** '내 선수' 배지 — 결번 타일·명예의 벽 명판이 함께 쓴다. */
const MinePill = ({ c, style }: { c: Colors; style: ViewStyle }) => (
  <View
    style={[
      {
        paddingHorizontal: 6,
        borderRadius: RADIUS.pill,
        backgroundColor: c.surface2,
        borderWidth: 1,
        borderColor: 'transparent',
      },
      style,
    ]}
  >
    {/* T-11-038 한 줄 고정, 확대 1.2배까지(큰 글씨에서 꺾여 이름을 덮지 않게). */}
    <Txt
      numberOfLines={1}
      maxFontSizeMultiplier={1.2}
      style={{
        fontSize: rem(FONT.caption2),
        lineHeight: rem(FONT.caption2) * 1.6,
        fontWeight: '600',
        color: c.muted,
      }}
    >
      {L.mine}
    </Txt>
  </View>
);

/** 유니폼 타일 한 장 — 구단 색이 은은히 비치는 바탕(웹 radial-gradient). 바탕과 유니폼을 한 Svg에 그리고, 색·필터 상태는
 * 부모가 넘긴다(수백 장이라 타일마다 Svg를 하나 더 두거나 구독하지 않게). */
const Tile = memo(function Tile({
  it,
  withClub,
  mine,
  c,
  width,
  filteredPos,
}: Omit<TileOpts, 'myIds' | 'cols'> & { it: Item; withClub: boolean; mine: boolean }) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const col = rnColors(it.clubId) ?? RN_DEFAULT;
  const base = col.base;
  const name = playerName(it.name, it.pos, it.number);
  return (
    <Press
      scale={0.985}
      testID={`rn-tile-${it.seq}`}
      onPress={() => void openPublicLegendById(it.careerId)}
      accessibilityLabel={L.tileLabel({
        name,
        number: it.number,
        sub: withClub ? clubName(it) : POS[it.pos].label,
      })}
      style={{
        width,
        alignItems: 'center',
        gap: 2,
        paddingTop: 10,
        paddingBottom: 8,
        paddingHorizontal: 4,
        borderWidth: 1,
        borderColor: 'transparent',
        borderRadius: RADIUS.md,
        backgroundColor: c.surface2,
        overflow: 'hidden',
      }}
    >
      <Svg
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        width="100%"
        height="100%"
      >
        <Defs>
          <RadialGradient id={gid} cx="50%" cy="30%" rx="90%" ry="60%">
            <Stop offset="0" stopColor={base} stopOpacity={0.22} />
            <Stop offset="1" stopColor={base} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gid})`} />
      </Svg>
      <View style={{ marginBottom: 4 }}>
        <RnFrame clubId={it.clubId} number={it.number} width={SHIRT_W} />
      </View>
      <Txt
        bold
        numberOfLines={1}
        style={{ maxWidth: '100%', fontSize: rem(FONT.body2), lineHeight: rem(FONT.body2) * 1.5 }}
      >
        {name}
      </Txt>
      {withClub ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' }}>
          <ClubMark name={it.club} id={it.clubId} size={14} />
          <Txt
            tone="muted"
            numberOfLines={1}
            style={{ fontSize: rem(FONT.caption), flexShrink: 1 }}
          >
            {clubName(it)}
          </Txt>
        </View>
      ) : !filteredPos ? (
        <Txt
          tone="muted"
          numberOfLines={1}
          style={{ fontSize: rem(FONT.caption), maxWidth: '100%' }}
        >
          {POS[it.pos].label}
        </Txt>
      ) : null}
      <Txt
        tone="muted"
        num={400}
        numberOfLines={1}
        style={{ fontSize: rem(FONT.caption), maxWidth: '100%' }}
      >
        {L.tileSeq({ seq: it.seq, day: day(it.grantedAt) })}
      </Txt>
      {mine ? <MinePill c={c} style={{ position: 'absolute', top: 6, right: 6 }} /> : null}
    </Press>
  );
});

/** 타일 한 줄의 어림 높이(재기 전에만 쓴다): 위아래 여백 18 + 액자 88 + 간격 + 글 세 줄. */
const TILE_ROW_EST = 176;
const TILE_ROW: ViewStyle = { flexDirection: 'row', gap: GAP };

/**
 * 웹 grid-template-columns: repeat(auto-fill, minmax(90px, 1fr)) — 타일 폭은 벽에서 한 번 정한다.
 * T-11-878 타일을 한 줄씩 묶어 화면에 보이는 줄만 그린다(구단 화면은 최대 99장, 최신순 전체는 끝없이 이어진다).
 */
function Tiles({ items, withClub, ...o }: TileOpts & { items: Item[]; withClub: boolean }) {
  const { myIds, cols, ...rest } = o;
  const rows = useMemo(() => {
    const out: Item[][] = [];
    for (let i = 0; i < items.length; i += cols) out.push(items.slice(i, i + cols));
    return out;
  }, [items, cols]);
  return (
    <WindowedRows
      rows={rows}
      rowKey={(row) => row[0]!.seq}
      gap={GAP}
      estimate={TILE_ROW_EST}
      sizeKey={`rn-tile-${withClub ? 'club' : rest.filteredPos ? 'bare' : 'pos'}`}
      rowStyle={TILE_ROW}
      style={{ paddingBottom: 10 }}
      renderRow={(row) =>
        row.map((it) => (
          <Tile key={it.seq} it={it} withClub={withClub} mine={myIds.has(it.careerId)} {...rest} />
        ))
      }
    />
  );
}

/** 타일 폭을 벽에서 한 번 정한다(웹 auto-fill 열 수). 폭을 재기 전(0)에는 타일을 그리지 않는다. */
function useTileOpts(c: Colors, filteredPos: boolean, myIds: ReadonlySet<string>) {
  const [w, setW] = useState(0);
  const cols = Math.max(1, Math.floor((w + GAP) / (MIN_TILE + GAP)));
  // Android의 소수점 너비 반올림으로 마지막 열이 다음 줄로 밀리지 않게 한다.
  const tileW = Math.floor((w - GAP * (cols - 1)) / cols);
  return {
    ready: w > 0,
    onLayout: (e: { nativeEvent: { layout: { width: number } } }) =>
      setW(e.nativeEvent.layout.width),
    opts: { c, width: tileW, cols, myIds, filteredPos } satisfies TileOpts,
  };
}

const Message = ({ text, live }: { text: string; live?: boolean }) => (
  <Txt
    tone="muted"
    accessibilityLiveRegion={live ? 'polite' : undefined}
    style={{ fontSize: rem(FONT.body2), paddingVertical: 8 }}
  >
    {text}
  </Txt>
);

const CountPill = ({ c, count }: { c: Colors; count: number }) => (
  <View
    style={{
      paddingVertical: 1,
      paddingHorizontal: 9,
      borderRadius: RADIUS.pill,
      borderWidth: 1,
      borderColor: c.accent,
      backgroundColor: alpha(c.accent, 0.16),
    }}
  >
    <Txt
      num
      style={{ fontSize: rem(FONT.label), lineHeight: rem(FONT.label) * 1.5, fontWeight: '700' }}
    >
      {count}
    </Txt>
  </View>
);

const SectionTitle = ({ children, right }: { children: string; right?: ReactNode }) => (
  <View
    style={{
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 32,
      marginBottom: 6,
    }}
  >
    <Txt bold accessibilityRole="header">
      {children}
    </Txt>
    {right}
  </View>
);

/** T-11-121 명예의 벽 명판 — 월계관 안에 받을 뻔한 번호, 옆에 이름·구단·받은 날(웹 .rn-plaque). 화면에 보이는 줄만 그린다(T-11-878). */
function Plaques({
  list,
  withClub,
  myIds,
}: {
  list: Wall[];
  withClub: boolean;
  myIds: ReadonlySet<string>;
}) {
  const c = useColors();
  const { leaf, text } = useMedal('brass');
  return (
    <WindowedRows
      rows={list}
      rowKey={(w) => w.careerId}
      gap={GAP}
      estimate={60}
      sizeKey={`rn-plaque-${withClub ? 'club' : 'bare'}`}
      style={{ paddingBottom: 10 }}
      renderRow={(w) => {
        const name = playerName(w.name, w.pos, w.number);
        return (
          <Press
            scale={0.985}
            testID={`rn-wall-of-honor-${w.careerId}`}
            onPress={() => void openPublicLegendById(w.careerId)}
            accessibilityLabel={L.wallLabel({
              name,
              club: clubName(w),
              number: w.number,
              day: day(w.grantedAt),
            })}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 60,
              paddingVertical: 8,
              paddingLeft: 8,
              paddingRight: 12,
              borderWidth: 1,
              borderColor: alpha(leaf, 0.45),
              borderRadius: RADIUS.md,
              backgroundColor: c.surface,
              overflow: 'hidden',
            }}
          >
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: alpha(leaf, 0.12) }]}
            />
            <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Laurel medal="brass" />
              <Txt
                style={{
                  fontFamily: DISPLAY[700],
                  fontVariant: ['tabular-nums'],
                  fontSize: rem(FONT.body),
                  lineHeight: rem(FONT.body),
                  fontWeight: '700',
                  color: text,
                }}
              >
                {w.number}
              </Txt>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <Txt bold numberOfLines={1} style={{ fontSize: rem(FONT.body2), flexShrink: 1 }}>
                  {name}
                </Txt>
                <Txt
                  tone="muted"
                  num={400}
                  style={{ marginLeft: 'auto', fontSize: rem(FONT.caption) }}
                >
                  {day(w.grantedAt)}
                </Txt>
              </View>
              {withClub ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <ClubMark name={w.club} id={w.clubId} size={14} />
                  <Txt
                    tone="muted"
                    numberOfLines={1}
                    style={{ fontSize: rem(FONT.caption), flexShrink: 1 }}
                  >
                    {clubName(w)}
                  </Txt>
                </View>
              ) : null}
            </View>
            {myIds.has(w.careerId) ? <MinePill c={c} style={{ flexShrink: 0 }} /> : null}
          </Press>
        );
      }}
    />
  );
}

function BackButton() {
  return (
    <Press
      testID="rn-back"
      scale={1}
      accessibilityLabel={L.backLabel}
      onPress={() => {
        view.screen = 'home';
        view.clubId = null;
        view.pos = null;
        view.dpos = null;
      }}
      style={{ minHeight: RECORDS_TOUCH, justifyContent: 'center', alignSelf: 'flex-start' }}
    >
      <Txt tone="muted" style={{ fontSize: rem(FONT.body2) }}>
        {L.backApp}
      </Txt>
    </Press>
  );
}

function ClubRow({ c, club, showLeague }: { c: Colors; club: ClubSum; showLeague: boolean }) {
  const name = clubName(club);
  const league = leagueOf(club.clubId);
  return (
    <Press
      testID={`rn-club-${club.clubId}`}
      scale={0.985}
      accessibilityLabel={L.clubLabel({ name, league, count: club.count })}
      onPress={() => {
        view.clubId = club.clubId;
        view.pos = null;
        view.dpos = null;
        view.screen = 'club';
        scrollTo(0);
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: RECORDS_TOUCH,
        paddingVertical: 6,
        minWidth: 0,
        borderTopWidth: 1,
        borderTopColor: c.line,
      }}
    >
      <ClubMark name={club.club} id={club.clubId} size={22} />
      <Txt bold numberOfLines={1} style={{ flexShrink: 1 }}>
        {name}
      </Txt>
      {showLeague && league ? (
        <Txt tone="muted" numberOfLines={1} style={{ fontSize: rem(FONT.caption) }}>
          {league}
        </Txt>
      ) : null}
      <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <CountPill c={c} count={club.count} />
        <Txt accessible={false} tone="muted">
          ›
        </Txt>
      </View>
    </Press>
  );
}

/** 첫 화면 — 요약(구단별 결번 수 + 최근 8개)만 받는다. */
function Home({ season, myIds }: { season: number; myIds: ReadonlySet<string> }) {
  const c = useColors();
  const { wallOpen } = useSnapshot(view);
  const [summary, setSummary] = useState<RetiredNumbersSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const { tick, track, pulled } = useRefresh();
  useEffect(() => {
    if (!pulled) setSummary(null);
    setFailed(false);
    let live = true; // 더 늦게 고른 시즌의 응답만 쓴다.
    void track(getRetiredNumbersSummary(season)).then((r) => {
      if (!live) return;
      if (r.ok) setSummary(r.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [season, tick, track]);
  const { ready, onLayout, opts } = useTileOpts(c, false, myIds);
  const groups = useMemo(() => (summary ? rnByLeague(summary.clubs) : []), [summary]);

  if (failed) return <Message text={L.loadFailed} />;
  if (!summary) return <Skeleton rows={5} />;
  if (!summary.total) return <Message text={L.empty({ season: teamSeasonLabel(season) })} />;
  return (
    <View onLayout={onLayout}>
      <Txt tone="muted" style={{ fontSize: 12, marginBottom: 10 }}>
        {L.summaryLine({
          total: summary.total,
          clubs: summary.clubs.length,
          day: day(summary.recent[0]!.grantedAt),
        })}
      </Txt>
      <SectionTitle
        right={
          <Press
            testID="rn-recent-all"
            scale={1}
            accessibilityLabel={L.seeAllLabel}
            onPress={() => {
              view.screen = 'recent';
            }}
            style={{ minHeight: RECORDS_TOUCH, justifyContent: 'center' }}
          >
            <Txt tone="muted" style={{ fontSize: rem(FONT.label) }}>
              {L.seeAll}
            </Txt>
          </Press>
        }
      >
        {L.recentTitle}
      </SectionTitle>
      {ready ? <Tiles items={summary.recent} withClub {...opts} /> : null}
      {summary.wall?.length ? (
        <>
          <SectionTitle
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <CountPill c={c} count={summary.wallTotal ?? summary.wall.length} />
                <Press
                  testID="rn-wall-toggle"
                  scale={1}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: wallOpen }}
                  onPress={() => {
                    view.wallOpen = !view.wallOpen;
                  }}
                  style={{ minHeight: RECORDS_TOUCH, justifyContent: 'center' }}
                >
                  <Txt tone="muted" style={{ fontSize: rem(FONT.label) }}>
                    {wallOpen ? L.wallClose : L.wallOpen}
                  </Txt>
                </Press>
              </View>
            }
          >
            {L.wallTitle}
          </SectionTitle>
          {wallOpen ? (
            <>
              <Txt tone="muted" style={{ fontSize: rem(FONT.caption), marginBottom: 10 }}>
                {L.wallLead}
              </Txt>
              <Plaques list={summary.wall} withClub myIds={myIds} />
            </>
          ) : null}
        </>
      ) : null}
      <SectionTitle>{L.clubsTitle}</SectionTitle>
      {groups.map((g) => (
        <View key={g.league}>
          <Txt
            tone="muted"
            style={{ fontSize: rem(FONT.caption), paddingTop: 12, paddingBottom: 4 }}
          >
            {`${g.league} · ${g.count}`}
          </Txt>
          {g.clubs.map((club) => (
            <ClubRow key={club.clubId} c={c} club={club} showLeague={false} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** T-11-356 이 구단에서 아직 결번되지 않은 번호(웹 .rn-free). 받은 결번 목록에서 센다(따로 묻지 않는다). */
function FreeNumbers({ c, items }: { c: Colors; items: Item[] }) {
  const free = useMemo(() => rnFreeNumbers(items), [items]);
  return (
    <View testID="rn-free" style={{ marginBottom: 12 }}>
      <SectionTitle>{L.freeTitle({ n: free.length })}</SectionTitle>
      <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
        {free.length ? L.freeLead : L.freeNone}
      </Txt>
      {free.length ? (
        <View
          accessible
          accessibilityLabel={L.freeLabel({ n: free.length })}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 8 }}
        >
          {free.map((n) => (
            <View
              key={n}
              style={{
                width: 34,
                paddingVertical: 3,
                borderWidth: 1,
                borderColor: c.line,
                borderRadius: RADIUS.sm,
                alignItems: 'center',
              }}
            >
              <Txt num={400} style={{ fontSize: rem(FONT.label) }}>
                {n}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** 구단 화면 — 그 구단의 결번만 받는다(서버가 번호 순으로). 포지션은 받은 목록에서 거른다. */
function ClubScreen({
  season,
  clubId,
  myIds,
}: {
  season: number;
  clubId: string;
  myIds: ReadonlySet<string>;
}) {
  const c = useColors();
  const { pos, dpos } = useSnapshot(view);
  const [items, setItems] = useState<Item[] | null>(null);
  const [wall, setWall] = useState<Wall[]>([]);
  const [failed, setFailed] = useState(false);
  const { tick, track, pulled } = useRefresh();
  useEffect(() => {
    if (!pulled) setItems(null);
    setFailed(false);
    let live = true;
    void track(getRetiredNumbersOfClub(season, clubId)).then((r) => {
      if (!live) return;
      if (!r.ok) return setFailed(true);
      setItems(r.data.items);
      // T-11-234 이 구단 명예의 벽은 구단 응답에서(요약은 최근 몇백 명까지라 잘린다). 옛 캐시 응답이면 요약에서 고른다.
      if (r.data.wall) return setWall(r.data.wall);
      void track(getRetiredNumbersSummary(season)).then((s) => {
        if (live) setWall(s.ok ? (s.data.wall ?? []).filter((w) => w.clubId === clubId) : []);
      });
    });
    return () => {
      live = false;
    };
  }, [season, clubId, tick, track]);

  const filteredWall = wall.filter((w) => (!pos || w.pos === pos) && (!dpos || w.dpos === dpos));
  const filtered = useMemo(
    () => (items ?? []).filter((it) => (!pos || pos === it.pos) && (!dpos || it.dpos === dpos)),
    [items, pos, dpos],
  );
  const { ready, onLayout, opts } = useTileOpts(c, !!pos, myIds);
  // 이름·개수는 받은 목록에서(서버가 그 구단 결번을 모두 준다).
  const head = items?.[0] ? { club: items[0].club, count: items.length } : null;

  return (
    <View>
      <BackButton />
      {head ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            marginBottom: 10,
            minWidth: 0,
          }}
        >
          <ClubMark name={head.club} id={clubId} size={28} />
          <Txt bold numberOfLines={1} style={{ flexShrink: 1 }}>
            {clubName({ clubId, club: head.club })}
          </Txt>
          <Txt tone="muted" numberOfLines={1} style={{ fontSize: rem(FONT.caption) }}>
            {leagueOf(clubId)}
          </Txt>
          <View style={{ marginLeft: 'auto' }}>
            <CountPill c={c} count={head.count} />
          </View>
        </View>
      ) : null}
      {items !== null && !failed ? <FreeNumbers c={c} items={items} /> : null}
      <RecordsChips
        label={L.positionLabel}
        testIDPrefix="rn-pos"
        value={pos ?? 'all'}
        onPick={(key) => {
          view.pos = key === 'all' ? null : (key as CareerPos);
          view.dpos = null;
        }}
        items={[
          { key: 'all', label: L.all },
          ...POS_GROUPS.map((key) => ({ key, label: POS[key].label })),
        ]}
      />
      {season > 0 && pos && FILTER_DETAILS_OF[pos].length > 1 ? (
        <RecordsChips
          label={H.detailPositionGroup}
          testIDPrefix="rn-dpos"
          value={dpos ?? 'all'}
          onPick={(key) => {
            view.dpos = key === 'all' ? null : (key as DetailPos);
          }}
          items={[
            { key: 'all', label: L.all },
            ...FILTER_DETAILS_OF[pos].map((key) => ({ key, label: key })),
          ]}
        />
      ) : null}
      {failed ? (
        <Message text={L.loadFailed} />
      ) : items === null ? (
        <Skeleton rows={5} />
      ) : filtered.length ? (
        <View onLayout={onLayout} style={{ marginTop: 6 }}>
          {ready ? <Tiles items={filtered} withClub={false} {...opts} /> : null}
        </View>
      ) : (
        <Message text={pos ? L.noMatchApp : L.empty({ season: teamSeasonLabel(season) })} />
      )}
      {filteredWall.length ? (
        <View testID="rn-club-wall" style={{ marginTop: 6 }}>
          <SectionTitle>{L.wallClubTitle}</SectionTitle>
          <Plaques list={filteredWall} withClub={false} myIds={myIds} />
        </View>
      ) : null}
    </View>
  );
}

/** 최신순 전체 — 24개씩 이어 받는다. */
function RecentScreen({ season, myIds }: { season: number; myIds: ReadonlySet<string> }) {
  const c = useColors();
  const [items, setItems] = useState<Item[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const gen = useRef(0); // 시즌이 바뀌거나 화면을 떠난 뒤 늦게 온 응답을 버린다.
  const { tick, track, pulled } = useRefresh();
  useEffect(() => {
    const mine = ++gen.current;
    if (!pulled) {
      setItems(null);
      setNext(null);
    }
    setFailed(false);
    setMore('idle');
    void track(getRetiredNumbersPage(season, 0)).then((r) => {
      if (mine !== gen.current) return;
      if (r.ok) {
        setItems(r.data.items);
        setNext(r.data.next ?? null);
      } else setFailed(true);
    });
    return () => {
      gen.current++;
    };
  }, [season, tick, track]);
  const loadMore = () => {
    if (next === null || more === 'loading') return;
    const mine = gen.current;
    setMore('loading');
    void getRetiredNumbersPage(season, next).then((r) => {
      if (mine !== gen.current) return;
      if (r.ok) {
        setItems((prev) => [...(prev ?? []), ...r.data.items]);
        setNext(r.data.next ?? null);
        setMore('idle');
      } else setMore('failed');
    });
  };
  const { ready, onLayout, opts } = useTileOpts(c, false, myIds);

  return (
    <View>
      <BackButton />
      <SectionTitle>{L.recentAll}</SectionTitle>
      {failed ? (
        <Message text={L.loadFailed} />
      ) : items === null ? (
        <Skeleton rows={5} />
      ) : items.length ? (
        <View onLayout={onLayout}>
          {ready ? <Tiles items={items} withClub {...opts} /> : null}
          {next !== null ? (
            <Btn
              block
              testID="rn-more"
              disabled={more === 'loading'}
              accessibilityLabel={L.moreLabel}
              onPress={loadMore}
            >
              {more === 'loading' ? L.loading : more === 'failed' ? L.moreFailed : L.more}
            </Btn>
          ) : null}
        </View>
      ) : (
        <Message text={L.empty({ season: teamSeasonLabel(season) })} />
      )}
    </View>
  );
}

export default function RetiredWall() {
  const [section, setSection] = useState('clubs');
  const { season: picked, screen, clubId } = useSnapshot(view);
  const now = useSeasonNow();
  const seasons = [PRESEASON, ...SERVICE_SEASONS];
  const season = picked ?? displaySeasonAt(now);
  const selectedSeason = seasonById(season);
  const upcoming = selectedSeason && selectedSeason.startsAt > now ? selectedSeason : undefined;
  // 내 선수 배지 — 화면을 오갈 때마다 기록을 다시 읽지 않게 벽에서 한 번.
  const myIds = useMemo(() => new Set(loadHOF().flatMap((h) => (h.id ? [h.id] : []))), []);

  return (
    <Card gap={0}>
      <View style={{ marginBottom: 12 }}>
        <RecordsChips
          label={L.rnName}
          items={rnSections()}
          value={section}
          onPick={setSection}
          testIDPrefix="rn-tabs"
        />
      </View>
      {section !== 'clubs' ? (
        <OwnerLegends key={section} mine={section === 'mine'} now={now} />
      ) : (
        <>
          <View testID="rn-wall" style={{ flexDirection: 'row', marginBottom: 12 }}>
            <RecordsSelect
              label={L.season}
              testID="rn-season-select"
              value={season}
              options={seasonOptions(seasons, now)}
              onChange={(id) => {
                view.season = id;
                view.screen = 'home';
                view.clubId = null;
                view.pos = null;
                view.dpos = null;
              }}
            />
          </View>
          {upcoming ? (
            <Message
              text={L.opens({
                name: seasonLabel(upcoming.id, upcoming.name),
                when: kstMonthDayHour(upcoming.startsAt),
              })}
            />
          ) : screen === 'club' && clubId ? (
            <ClubScreen season={season} clubId={clubId} myIds={myIds} />
          ) : screen === 'recent' ? (
            <RecentScreen season={season} myIds={myIds} />
          ) : (
            <Home season={season} myIds={myIds} />
          )}
        </>
      )}
    </Card>
  );
}
