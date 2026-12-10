// T-10-092 라이브 랭킹(팀 랭킹, 웹 team/TeamRanking.svelte) — 기록실 탭. 선수가 한 명 이상 있는 구단주 팀을 시즌별로
// 레이팅(경기 결과) 또는 팀 OVR 순으로 보여 주고, 줄을 누르면 팀 프로필(appState.hof.team)을 연다. 서버가 5분마다 새로 센다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { SupporterBadge } from '../../../ui/SupporterBadge';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSnapshot } from 'valtio';
import { TEAM_RANK_PER_PAGE, usesRankLadder } from '@offside/contracts/owner-team';
import {
  fetchTeamDivisions,
  fetchMyTeamRank,
  fetchTeamRanking,
  type TeamDivisionsResponse,
  type TeamRankResponse,
  type TeamRankSort,
} from '@offside/app-core/api/team';
import { divisionName, TEAM_DIVISION_KEYS } from '@offside/app-core/teamDivision';
import { teamDivisionText as LD } from '@offside/app-core/i18n/ko/teamDivision';
import { DivisionEmblem } from '../../../components/DivisionEmblem';
import {
  TEAM_RANK_GROUPS,
  rankGroupEmpty,
  rankGroupTab,
  rankGroupsOpen,
  type TeamRankGroup,
} from '@offside/app-core/teamRankGroup';
import { teamRankGroupText as LG } from '@offside/app-core/i18n/ko/teamRankGroup';
import { trackFunnel } from '../../../analytics';
import { num as n } from '@offside/app-core/teamText';
import { fmtValue } from '@offside/app-core/format';
import { teamAchText as L } from '@offside/app-core/i18n/ko/teamAch';
import { accountCache, appState, prefs } from '../../../store';
import { isMember } from '@offside/app-core/account';
import { canJumpToMyRank, myRankJump } from '@offside/app-core/myRank';
import { toast } from '../../../game/host';
import { alpha } from '../../../theme/colors';
import OwnerProfile from '../owner/OwnerProfile';
import { rem } from '../../../theme/type';
import { useColors } from '../../../theme/useColors';
import { Btn } from '../../../ui/Btn';
import { Card } from '../../../ui/Card';
import { Skeleton } from '../../../ui/Skeleton';
import { Press } from '../../../ui/Press';
import { centerView, scrollTo } from '../../../ui/scroll';
import { Txt } from '../../../ui/Txt';
import { displaySeasonAt, openTeamSeasons } from '@offside/contracts/service-seasons';
import { RecordsSelect, RecordsChips } from '../RecordsControls';
import TeamProfile from './TeamProfile';
import { TeamLogo } from '../../../components/TeamLogo';
import { TitleBadge } from '../../../components/TitleBadge';
import { useSeasonNow } from '../../../ui/useSeasonNow';
import { useRefresh } from '../../../ui/refresh';
import { seasonOptions } from '../../../ui/seasonOptions';
import { ResultState } from '../../../ui/ResultState';

/** T-11-510 시즌 2부터 레이팅 칸은 RP다. */
const ratingLabel = (rp: boolean) => (rp ? L.sortRp : L.sortRating);
const sorts = (rp: boolean): [TeamRankSort, string][] => [
  ['rating', ratingLabel(rp)],
  ['ovr', L.sortOvr],
  ['value', L.sortValue],
];

type Item = TeamRankResponse['items'][number];
/** 정렬마다 값 칸의 이름(머리 칸은 head)·값·너비(구단 가치는 몸값 표기라 칸을 넓힌다, T-11-129). */
const METRIC: Record<
  TeamRankSort,
  {
    label: (rp: boolean) => string;
    head: (rp: boolean) => string;
    of: (t: Item) => string;
    w: number;
    size: number;
  }
> = {
  rating: {
    label: ratingLabel,
    head: ratingLabel,
    of: (t) => n(t.rating),
    w: 48,
    size: 17,
  },
  ovr: {
    label: () => L.sortOvr,
    head: () => L.colOvrApp,
    of: (t) => String(t.ovr),
    w: 48,
    size: 17,
  },
  value: {
    label: () => L.sortValue,
    head: () => L.sortValue,
    of: (t) => fmtValue(t.value),
    w: 84,
    size: 14,
  },
};

export default function TeamRanking() {
  const c = useColors();
  const snap = useSnapshot(appState);
  /** undefined = 지금 시즌(서버가 정한다). */
  const [season, setSeason] = useState<number | undefined>(undefined);
  const [sort, setSort] = useState<TeamRankSort>(appState.hof.teamSort ?? 'rating');
  const [page, setPage] = useState(1);
  /** T-11-375 디비전 탭(레이팅순에만, undefined = 전체). */
  const [division, setDivision] = useState<number | undefined>(undefined);
  const [divisions, setDivisions] = useState<TeamDivisionsResponse | null>(null);
  /** T-11-864a 구간 · 루키 탭(레이팅순에만). 홈 · 팀 화면의 '구간 n위' 줄에서 열면 그 탭으로 연다. 고르면 디비전 탭을 숨긴다. */
  const [groupsOpen] = useState(() => rankGroupsOpen());
  const [group, setGroup] = useState<TeamRankGroup | undefined>(
    groupsOpen ? appState.hof.teamGroup : undefined,
  );
  const gr = sort === 'rating' ? group : undefined;
  const [data, setData] = useState<TeamRankResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const now = useSeasonNow();
  /** 다시 받을 기준 — 고른 시즌, 아니면 지금 시즌(띄운 채 개막을 넘기면 바뀐다). */
  const shownSeason = season ?? displaySeasonAt(now);
  /** T-11-510 디비전은 RP 사다리 시즌(2부터)에만 있다. */
  const ladder = usesRankLadder(data?.season ?? shownSeason);

  // T-11-441 '내 순위로' — 로그인한 구단주만. 누르면 내 팀이 있는 페이지로 가고 그 줄을 강조한다.
  const acct = useSnapshot(accountCache).value;
  // 로그인 상태를 아직 묻지 않았으면 버튼을 두고, 누를 때 서버가 판정한다(따로 묻지 않는다).
  const member = acct === undefined || (!!acct && acct !== 'error' && isMember(acct));
  const [myTeam, setMyTeam] = useState<string | null>(null);
  const [jumping, setJumping] = useState(false);
  /** 내 순위 응답이 곧 그 페이지다 — 페이지를 옮겨도 다시 받지 않게 한 번 넘겨 둔다. */
  const preset = useRef<TeamRankResponse | null>(null);
  const mineRow = useRef<View>(null);
  const scrollMine = useRef(false);
  const [jumpTick, setJumpTick] = useState(0);
  useEffect(() => {
    if (!scrollMine.current) return;
    const frame = requestAnimationFrame(() => {
      if (!scrollMine.current || !mineRow.current) return;
      scrollMine.current = false;
      centerView(mineRow.current, prefs.motionOK);
    });
    return () => cancelAnimationFrame(frame);
  }, [jumpTick, data]);
  async function jumpToMe() {
    setJumping(true);
    const j = myRankJump(await fetchMyTeamRank(season, sort, gr), gr ? 'teamGroup' : 'team');
    setJumping(false);
    if (!j.ok) return toast(j.message);
    setMyTeam(j.data.me?.teamId ?? null);
    if (j.data.page !== page) preset.current = j.data;
    scrollMine.current = true;
    setJumpTick((n) => n + 1);
    setData(j.data);
    setPage(j.data.page);
  }

  const { tick, track, pulled } = useRefresh();
  useEffect(() => {
    // 팀 프로필을 연 채 당기면 가려진 목록은 다시 받지 않는다(프로필이 따로 받는다).
    if (pulled && snap.hof.team) return;
    const p0 = preset.current;
    preset.current = null;
    if (p0 && p0.page === page && p0.sort === sort && p0.group === gr && !pulled) return;
    setFailed(false);
    if (!pulled) setLoading(true);
    let live = true; // 더 늦게 고른 조건의 응답만 쓴다.
    const dv = sort === 'rating' && !gr ? division : undefined;
    void track(fetchTeamRanking(season, sort, page, dv, gr)).then((r) => {
      if (!live) return;
      setLoading(false);
      if (r.ok) setData(r.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [season, sort, page, division, gr, shownSeason, tick, track]);

  // 디비전별 팀 수는 레이팅순을 볼 때만 받는다(5분 엣지 캐시 · 1분 메모).
  useEffect(() => {
    if (sort !== 'rating' || !ladder) return;
    let live = true;
    void fetchTeamDivisions(season).then((r) => {
      if (live && r.ok) setDivisions(r.data);
    });
    return () => {
      live = false;
    };
  }, [season, sort, shownSeason, ladder]);

  const pages = data ? Math.max(1, Math.ceil(data.total / TEAM_RANK_PER_PAGE)) : 1;
  const metric = METRIC[sort];
  const metricLabel = metric.label(ladder);
  const metricOf = metric.of;
  function goPage(p: number) {
    setPage(p);
    scrollTo(0);
  }
  function open(id: string) {
    appState.hof = { ...appState.hof, team: id, owner: false };
    scrollTo(0);
  }

  // '← 이전으로'는 화면(Hof)이 아래 막대로 그린다.
  if (snap.hof.team)
    return snap.hof.owner ? (
      <OwnerProfile teamId={snap.hof.team} />
    ) : (
      <TeamProfile id={snap.hof.team} />
    );

  // T-11-895e 빈 칸 · 실패는 결과 틀 한 벌(ui/ResultState).
  const empty = (text: string, error = false) =>
    error ? (
      <ResultState variant="error" title={text} compact />
    ) : (
      <ResultState body={text} compact />
    );
  return (
    <Card gap={0} style={{ paddingHorizontal: 12, paddingVertical: 16 }}>
      <View
        testID="team-ranking"
        style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginBottom: 10 }}
      >
        <RecordsSelect
          label={L.seasonLabel}
          testID="rank-season-select"
          value={season ?? data?.season ?? displaySeasonAt(now)}
          options={seasonOptions(data?.seasons ?? openTeamSeasons(now), now)}
          onChange={(id) => {
            setSeason(id);
            setPage(1);
          }}
        />
        <Txt tone="muted" style={{ flex: 1, textAlign: 'right', fontSize: 12, paddingBottom: 10 }}>
          {L.teamsApp({ n: n(data?.total ?? 0) })}
        </Txt>
      </View>
      <RecordsChips
        label={L.sortGroupAria}
        testIDPrefix="rank-sort"
        value={sort}
        items={sorts(ladder).map(([key, label]) => ({ key, label }))}
        onPick={(key) => {
          setSort(key as TeamRankSort);
          setPage(1);
        }}
      />
      {sort === 'rating' && groupsOpen ? (
        <View style={{ marginTop: 8 }} testID="rank-groups">
          <RecordsChips
            label={LG.tabsAria}
            testIDPrefix="rank-group"
            scroll
            value={group ?? 'all'}
            items={[
              { key: 'all', label: LG.tabAll },
              ...TEAM_RANK_GROUPS.map((g) => ({ key: g, label: rankGroupTab(g) })),
            ]}
            onPick={(key) => {
              const g = key === 'all' ? undefined : (key as TeamRankGroup);
              setGroup(g);
              setDivision(undefined);
              setMyTeam(null);
              setPage(1);
              appState.hof = { ...appState.hof, teamGroup: g };
              if (g) trackFunnel({ kind: 'rank_group', group: g, from: 'tab' });
            }}
          />
        </View>
      ) : null}
      {sort === 'rating' && ladder && !gr ? (
        <View style={{ marginTop: 8 }} testID="rank-divisions">
          <RecordsChips
            label={LD.tabsAria}
            testIDPrefix="rank-division"
            scroll
            value={division === undefined ? 'all' : String(division)}
            items={[
              { key: 'all', label: LD.tabAll },
              ...TEAM_DIVISION_KEYS.map((_, i) => TEAM_DIVISION_KEYS.length - 1 - i).map((d) => ({
                key: String(d),
                label: divisions
                  ? `${divisionName(d)} ${n(divisions.counts[d] ?? 0)}`
                  : divisionName(d),
              })),
            ]}
            onPick={(key) => {
              setDivision(key === 'all' ? undefined : Number(key));
              setPage(1);
            }}
          />
        </View>
      ) : null}
      {canJumpToMyRank(member, sort) ? (
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          <Btn sm testID="rank-my" disabled={jumping} onPress={() => void jumpToMe()}>
            {L.myRank}
          </Btn>
        </View>
      ) : null}
      <Txt tone="muted" style={{ fontSize: 12, marginVertical: 8 }}>
        {L.formGuide}
      </Txt>
      {failed ? (
        empty(L.rankFail, true)
      ) : loading || !data ? (
        <Skeleton rows={6} />
      ) : data.items.length ? (
        <>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderBottomColor: c.line,
            }}
            accessibilityElementsHidden
          >
            <Txt tone="muted" style={{ flex: 1, fontSize: 12 }}>
              {L.colTeam}
            </Txt>
            {[L.colPlayed, L.colWin, L.colDraw, L.colLoss].map((label, i) => (
              <Txt
                key={label}
                tone="muted"
                center
                style={{ width: i === 0 ? 28 : 22, fontSize: 12 }}
              >
                {label}
              </Txt>
            ))}
            <Txt bold center style={{ width: metric.w, fontSize: 12 }}>
              {metric.head(ladder)}
            </Txt>
          </View>
          {data.items.map((t) => (
            <Press
              key={t.teamId}
              scale={1}
              testID={`rank-team-${t.teamId}`}
              accessibilityState={t.teamId === myTeam ? { selected: true } : undefined}
              onPress={() => open(t.teamId)}
              accessibilityLabel={L.teamRowAria({
                rank: t.rank,
                name: t.name,
                played: String(t.record.w + t.record.d + t.record.l),
                w: String(t.record.w),
                d: String(t.record.d),
                l: String(t.record.l),
                metric: metricLabel,
                value: metricOf(t),
                form: t.recentForm.length
                  ? t.recentForm
                      .map((r) => ({ W: L.formWin, D: L.formDraw, L: L.formLoss })[r])
                      .join(', ')
                  : L.formNone,
              })}
              style={{
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderBottomColor: c.line,
                gap: 6,
                ...(t.teamId === myTeam
                  ? { backgroundColor: alpha(c.accent, 0.12), borderRadius: RADIUS.sm }
                  : null),
              }}
            >
              <View
                ref={t.teamId === myTeam ? mineRow : undefined}
                onLayout={
                  t.teamId === myTeam
                    ? () => {
                        if (!scrollMine.current) return;
                        scrollMine.current = false;
                        centerView(mineRow.current, prefs.motionOK);
                      }
                    : undefined
                }
                style={{ flexDirection: 'row', alignItems: 'center' }}
              >
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Txt num tone="muted" center style={{ width: 22, fontSize: 14 }}>
                    {t.rank}
                  </Txt>
                  {/* T-11-150 대표 칭호 트로피는 로고 모서리에 얹는다(좁은 줄에서 팀 이름 자리를 먹지 않게). */}
                  <View>
                    <TeamLogo logo={t.logo} name={t.name} size={24} decorative />
                    {t.title ? (
                      <View style={{ position: 'absolute', right: -7, bottom: -6 }}>
                        <TitleBadge title={t.title} size="icon" />
                      </View>
                    ) : null}
                  </View>
                  {t.division !== undefined ? (
                    <DivisionEmblem division={t.division} size={14} />
                  ) : null}
                  <Txt bold numberOfLines={1} style={{ flex: 1, fontSize: 13 }}>
                    {t.name}
                  </Txt>
                  <SupporterBadge tier={t.supporter} small />
                </View>
                {[t.record.w + t.record.d + t.record.l, t.record.w, t.record.d, t.record.l].map(
                  (value, i) => (
                    <Txt key={i} num center style={{ width: i === 0 ? 28 : 22, fontSize: 14 }}>
                      {n(value)}
                    </Txt>
                  ),
                )}
                <Txt num bold center style={{ width: metric.w, fontSize: metric.size }}>
                  {metricOf(t)}
                </Txt>
              </View>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 27 }}
              >
                <Txt tone="muted" numberOfLines={1} style={{ flex: 1, fontSize: 12 }}>
                  {t.manager}
                </Txt>
                <View
                  testID={`rank-team-form-${t.teamId}`}
                  style={{ flexDirection: 'row', gap: 4 }}
                >
                  {[0, 1, 2, 3, 4].map((i) => {
                    const result = t.recentForm[i];
                    const color = result === 'W' ? c.good : result === 'L' ? c.bad : c.muted;
                    return (
                      <View
                        key={i}
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: RADIUS.sm,
                          borderWidth: 1,
                          borderColor: result ? color : c.line,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Txt accessible={false} style={{ fontSize: 12, lineHeight: 16, color }}>
                          {result ? { W: '✓', D: '−', L: '×' }[result] : ''}
                        </Txt>
                      </View>
                    );
                  })}
                </View>
              </View>
            </Press>
          ))}
          {pages > 1 ? (
            <View
              accessibilityLabel={L.pagerAria}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                paddingTop: 12,
                borderTopWidth: 1,
                borderTopColor: c.line,
              }}
            >
              <Btn sm testID="rank-page-prev" disabled={page <= 1} onPress={() => goPage(page - 1)}>
                {L.prev}
              </Btn>
              <Txt num accessibilityLiveRegion="polite" style={{ fontWeight: '700' }}>
                {`${page} / ${pages}`}
              </Txt>
              <Btn
                sm
                testID="rank-page-next"
                disabled={page >= pages}
                onPress={() => goPage(page + 1)}
              >
                {L.next}
              </Btn>
            </View>
          ) : null}
        </>
      ) : (
        empty(
          gr
            ? rankGroupEmpty(gr)
            : division !== undefined && sort === 'rating'
              ? LD.emptyDivision
              : L.teamsEmpty,
        )
      )}
      <Txt tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: 10 }}>
        {sort === 'value' ? L.valueFoot : ladder ? L.teamsFootRp : L.teamsFoot}
      </Txt>
      {gr ? (
        <Txt tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: 4 }}>
          {LG.foot}
        </Txt>
      ) : null}
    </Card>
  );
}
