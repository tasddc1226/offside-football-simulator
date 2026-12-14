import { TeamCoachCard } from './TeamCoachCard';
import { TeamFormationToolbar } from './TeamFormationToolbar';
import { useTeamMatches } from './useTeamMatches';
import { useTeamRecords } from './useTeamRecords';
import { projectTeamDraft } from '@offside/app-core/teamDraftView';
// T-10-092 구단주 팀(웹 team/Team.svelte) — 시즌마다 그 시즌에 뛰고 은퇴한 내 선수로 11명을 꾸려(빈 자리는 유스 선수가
// 채운다) 같은 시즌 다른 구단주의 팀과 겨룬다. 지난 시즌 팀은 보기만 한다. 경기 결과는 서버가 정한다(앱은 보여 주기만).
// 편성·후보·업적 표기 같은 순수 계산은 웹과 같은 @offside/app-core/teamOwner.
import { takeTeamSeason } from '@offside/app-core/teamOwner';
import { RADIUS } from '@offside/app-core/design-tokens';
import { teamNameIssues } from '@offside/app-core/careerGuide';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { useSnapshot } from 'valtio';
import {
  type TeamPosition,
  LINEUP_SIZE,
  MANAGER_NAME_MAX,
  MANAGER_NAME_MIN,
  TEAM_NAME_MAX,
  TEAM_NAME_MIN,
  TEAM_RATING_START,
  YOUTH_NAME,
  YOUTH_OVR,
  synergyApplies,
  usesRankLadder,
  type FormationId,
} from '@offside/contracts/owner-team';
import {
  fetchOwnerTeam,
  saveOwnerTeam,
  saveTeamPresets,
  type OwnerTeam,
  type OwnerTeamResponse,
  type TeamPlayer,
} from '@offside/app-core/api/team';
import { type TeamView } from '@offside/app-core/state';
import { recordText, num } from '@offside/app-core/teamText';
import { teamHomeText as L } from '@offside/app-core/i18n/ko/teamHome';
import { hofOwnText as HO } from '@offside/app-core/i18n/ko/hofOwn';
import { loadAnonNames, publishAnonNames, type AnonName } from '@offside/app-core/cardNames';
import { shellText as S } from '@offside/app-core/i18n/ko/shell';
import {
  autoFillSlots,
  keeperEmpty,
  cupTeamLink,
  cupTeamNote,
  isPreseasonLegacy,
  matchHintOf,
  activeLoanOvr,
  rookieLoanLine,
  preseasonTeamNote,
  synergyFocus,
  teamEditableIn,
  seasonCupSlots,
  firstTeamDefaults,
  firstTeamNote,
} from '@offside/app-core/teamOwner';
import { cupText as CT } from '@offside/app-core/i18n/ko/cup';
import { MARKET_TOAST, marketName, needsOwnerLogin } from '@offside/app-core/market';
import { onRetirementSynced, pendingRetirementIds, retryOutboxNow } from '@offside/app-core/outbox';
import { localCareerNames } from '@offside/game/hof-store';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { TeamLines } from '../../components/TeamPitch';
import { TeamSynergy } from '../../components/TeamSynergy';
import { toast } from '../../game/host';
import { setCardLock } from '@offside/app-core/api/market';
import { go } from '../../game/nav';
import { coachBreakdown, coachLineBonus, coachedLines } from '@offside/app-core/managerCard';
import { accountCache, appState, prefs } from '../../store';
import { notificationDestination } from '../../platform/notificationDestination';
import { askPushAfter } from '../../platform/pushAsk';
import { trackFunnel } from '../../analytics';
import { teamDoneContext } from '@offside/app-core/funnelEvents';
import { useColors } from '../../theme/useColors';
import { BackBar, Btn, Card, Screen, Topbar, Txt, scrollTo } from '../../ui';
import { BarBelow } from '../../ui/Screen';
import { SkeletonFrame, useSkeletonBlock } from '../../ui/Skeleton';
import { useOnPull } from '../../ui/refresh';
import { TabBar, type TabItem } from '../../ui/TabBar';
import type { TabIconName } from '../../ui/TabIcon';
import { Field, SelectField, TextField } from '../settings/parts';
import { LoginButtons } from './LoginButtons';
import { TeamAchievements } from './TeamAchievements';
import { TeamFriends, OppSwitch, oppTabMemory, useFriends, type OppTab } from './TeamFriends';
import { TeamHistory } from './TeamHistory';
import { TeamStats } from './TeamStats';
import { TeamLive } from './TeamLive';
import { TeamOpponents } from './TeamOpponents';
import { TeamRankInfo } from './TeamRankInfo';
import { TeamRankQueue } from './TeamRankQueue';
import { OvrBadge } from './TeamParts';
import { TeamLineup } from './TeamLineup';
import { TeamLogo } from '../../components/TeamLogo';
import { TeamLogoEditor } from './TeamLogoEditor';
import { TeamShare, type TeamShareData } from './TeamShare';
import { shareToLounge } from '../../components/loungeShare';
import { TeamDialog } from '../../components/TeamDialog';
import type { TeamLogo as Logo } from '@offside/contracts/team-logo';
import type { PutOwnerTeamBody } from '@offside/contracts';
import { readTeamDraft, writeTeamDraft, teamDraftBase, type TeamDraft } from './teamDraft';
import { TeamResult } from './TeamResult';
import { TeamDivision } from './TeamDivision';
import { TeamGroupRank } from './TeamGroupRank';
import { takeDivisionChange } from '@offside/app-core/teamDivision';
import { CupLockNotice, useCup } from './TeamCup';
import { cupLineupBar } from '@offside/app-core/cupLineupBar';
import { TeamPresets } from './TeamPresets';
import { EnhanceSheet } from './EnhanceSheet';
import {
  cupPresetOf,
  loadPreset,
  presetOf,
  presetSummary,
  withSeasonCupPreset,
  type TeamPreset,
} from '@offside/app-core/teamPresets';
import { cardSeasonBadge } from '@offside/app-core/format';
import { teamSeasonLabel } from '@offside/app-core/seasonName';
import { fixSlot, hasBetterBench, slotName } from '@offside/app-core/matchReport';
import type { ReportLine } from '@offside/contracts/owner-team';
import { seasonOptions } from '../../ui/seasonOptions';
import { ResultState } from '../../ui/ResultState';

const between = (v: string, min: number, max: number) =>
  v.trim().length >= min && v.trim().length <= max;

// T-11-026 내 팀 하단 메뉴 — 편성 · 경기 · (가운데) 구단주 · 업적 · 기록. 경기 결과는 '경기' 탭 안이다.
const nav = (): [TeamView, string, TabIconName][] => [
  ['team', L.navLineup, 'lineup'],
  ['opponents', L.navMatches, 'season'],
  ['achievements', L.navAch, 'trophy'],
  ['history', L.navHistory, 'career'],
];

export default function Team() {
  const c = useColors();
  const { teamView, achNew, friendReq } = useSnapshot(appState);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [needLogin, setNeedLogin] = useState(false);
  const [team, setTeam] = useState<OwnerTeam | null>(null);
  const [players, setPlayers] = useState<TeamPlayer[]>([]);
  const [matchesLeft, setMatchesLeft] = useState(0);
  const [matchesNextAt, setMatchesNextAt] = useState<string | null>(null);
  // 충전 시각이 되면 경기를 다시 열어 준다(서버가 다시 확인한다). 다음 시각은 경기 응답으로 받는다.
  useEffect(() => {
    if (matchesLeft > 0 || !matchesNextAt) return;
    const timer = setTimeout(
      () => {
        setMatchesLeft(1);
        setMatchesNextAt(null);
      },
      Date.parse(matchesNextAt) - Date.now(),
    );
    return () => clearTimeout(timer);
  }, [matchesLeft, matchesNextAt]);
  const [perDay, setPerDay] = useState(0);
  /** 보고 있는 시즌 · 지금 고치고 겨루는 시즌(휴식기면 null) · 고를 수 있는 시즌. */
  const [season, setSeason] = useState(0);
  const [fatigue, setFatigue] = useState<OwnerTeamResponse['fatigue'] | null>(null);
  // T-11-901 새 구단주 임대 선수(서버가 기간 안일 때만 보낸다).
  const [rookieLoan, setRookieLoan] = useState<OwnerTeamResponse['rookieLoan'] | null>(null);
  const [synFocus, setSynFocus] = useState<string | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  // T-11-552 끝나지 않은 컵에 참가 중인 지난 시즌(그 시즌 팀은 컵 명단으로 고친다).
  const [cupSeason, setCupSeason] = useState<number | null>(null);
  /** T-11-864a 보고 있는 시즌 팀의 구간 순위(팀 응답에 실려 온다). */
  const [groupRank, setGroupRank] = useState<OwnerTeamResponse['groupRank']>(undefined);
  const [seasons, setSeasons] = useState<OwnerTeamResponse['seasons']>([]);
  const [lastManager, setLastManager] = useState<string | null>(null);
  // T-11-113 개막 뒤 프리시즌 팀은 친선전 전용으로 고칠 수 있다(랭크 경기는 지금 시즌 팀만).
  const legacy = isPreseasonLegacy(season, current);
  const editable = teamEditableIn(season, current, cupSeason);
  const cupTeam = season > 0 && season === cupSeason;
  const seasonName = seasons.find((o) => o.id === season) ? teamSeasonLabel(season) : '';

  // 편집 초안 — 저장하기 전까지 이 기기에만 있다.
  const [name, setName] = useState('');
  const [manager, setManager] = useState('');
  const [formation, setFormation] = useState<FormationId>('4-3-3');
  const [slots, setSlots] = useState<(string | null)[]>(Array(LINEUP_SIZE).fill(null));
  const [saving, setSaving] = useState(false);
  /** 팀이 있으면 이름 칸은 '이름 바꾸기'를 눌렀을 때만 펼친다. */
  const [renaming, setRenaming] = useState(false);
  const [layout, setLayout] = useState<TeamPosition[] | null>(null);
  const [logo, setLogo] = useState<Logo | null>(null);
  const [editingLogo, setEditingLogo] = useState(false);
  const [menu, setMenu] = useState(false);
  /** T-11-217 팀 프리셋 시트. */
  const [presetsOpen, setPresetsOpen] = useState(false);
  // T-11-373 카드 강화 창. 강화가 열린 동안만 버튼을 보인다.
  const [enhancing, setEnhancing] = useState<TeamPlayer | null>(null);
  const [enhanceOpen, setEnhanceOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [share, setShare] = useState<TeamShareData | null>(null);
  const jump = useRef<(() => void) | null>(null);
  const [draftKey, setDraftKey] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<TeamDraft | null>(null);
  const [restored, setRestored] = useState(false);
  /** T-11-842 팀이 없어 첫 초안(자동 배치 · 이름)을 미리 채웠다. */
  const [prefilled, setPrefilled] = useState(false);
  const loadSequence = useRef(0);
  const savingRef = useRef(false);
  const draftNow = useRef<PutOwnerTeamBody | null>(null);
  // T-11-111 당겨서 새로고침이 편집 중인 초안·열려 있는 팀을 덮지 않도록 지금 값을 들고 있는다.
  const dirtyNow = useRef(false);
  const teamNow = useRef<OwnerTeam | null>(null);
  // T-11-864b 지난 시즌 팀 이름(null = 팀을 만든 적 없음). 첫 팀 저장 계측(first_team)에만 쓴다.
  const lastTeamNameRef = useRef<string | null | undefined>(undefined);

  /** T-11-098 '경기' 탭의 두 칸(랭크 경기 · 친구). 친구 칸은 처음 열 때만 불러온다. */
  const destination = useSnapshot(notificationDestination);
  const [oppTab, setOppTabState] = useState<OppTab>(
    destination.friends ? 'friends' : oppTabMemory.tab,
  );
  const setOppTab = (t: OppTab) => {
    oppTabMemory.tab = t;
    setOppTabState(t);
  };
  const friends = useFriends();
  useEffect(() => {
    if (status !== 'ready' || needLogin) return;
    if (destination.friends || destination.invite) {
      setOppTab('friends');
      notificationDestination.friends = false;
      friends.reload();
    }
    if (destination.history) {
      notificationDestination.history = false;
      void loadHistory();
    }
  }, [destination.friends, destination.invite, destination.history, status, needLogin]);
  const [divisionNotice, setDivisionNotice] = useState<string | null>(null);
  const {
    oppLoaded,
    oppPick,
    oppPickRef,
    rankFound,
    setRankFound,
    opponents,
    oppStatus,
    playing,
    result,
    divisionShift,
    income,
    streakHint,
    live,
    setLive,
    liveMoments,
    setLiveMoments,
    resultOrigin,
    setOppPick,
    loadOpponents,
    challenge,
    liveFinal,
    showFriendly,
    openHistoryMatch,
  } = useTeamMatches({
    team,
    season,
    setTeam,
    setMatchesLeft,
    setMatchesNextAt,
    setDivisionNotice,
    show,
  });
  const {
    history,
    histStatus,
    histNext,
    moreStatus,
    stats,
    statsStatus,
    statsFocus,
    ach,
    achStatus,
    achNewIds,
    setStatsFocus,
    loadAchievements,
    loadHistory,
    loadMore,
    loadStats,
  } = useTeamRecords(season);
  // T-11-145 오프사이드 컵 — 지금 시즌 팀을 볼 때만 명단 마감 안내를 위해 불러온다.
  const cupState = useCup(status === 'ready' && !needLogin && editable && !legacy);

  // T-10-130 팀 안의 화면은 appState.teamView — 뒤로 가기로 오간다. 결과는 이 화면에만 있어 다시 들어왔을 때(앞으로
  // 가기) 없으면 팀을 보여 준다.
  const view: TeamView = teamView === 'result' && !result ? 'team' : teamView;
  function show(v: TeamView) {
    appState.teamView = v;
  }

  // 서버에는 비공개 이름이 없다 — 이 기기에서 은퇴한 선수는 이 기기에 남은 이름을 쓴다.
  const localNames = useMemo(() => localCareerNames(), []);
  const byId = new Map(players.map((p) => [p.careerId, p]));
  const nameOf = (p: TeamPlayer) => marketName(p, localNames);
  const eventName = (id: string | null, fallback: string) => (id && localNames.get(id)) || fallback;
  // T-11-266 익명으로 은퇴한 내 선수 중 이 기기가 이름을 아는 카드(이적시장에 팔린 선수 포함) — 한꺼번에 이름을 공개할 수 있다.
  const [anonNames, setAnonNames] = useState<AnonName[]>([]);
  useEffect(() => {
    if (!editable || status !== 'ready' || needLogin) return;
    let live = true;
    void loadAnonNames(localNames).then((x) => live && setAnonNames(x));
    return () => {
      live = false;
    };
  }, [editable, status, needLogin, localNames]);
  const [namesBusy, setNamesBusy] = useState(false);
  async function publishNames() {
    const items = anonNames;
    setNamesBusy(true);
    const n = await publishAnonNames(items);
    setNamesBusy(false);
    if (n === null) return toast(HO.anonCardsFail);
    const named = new Map(items.map((x) => [x.careerId, x.publicName]));
    setPlayers((prev) =>
      prev.map((p) => (named.has(p.careerId) ? { ...p, publicName: named.get(p.careerId)! } : p)),
    );
    setAnonNames([]);
    toast(HO.anonCardsDone({ n }));
  }
  const askPublishNames = () =>
    Alert.alert(HO.anonCardsBtn, HO.anonCardsConfirm({ n: anonNames.length }), [
      { text: L.cancel, style: 'cancel' },
      { text: HO.anonCardsBtn, onPress: () => void publishNames() },
    ]);

  const cupPreset = cupPresetOf(team?.presets);
  const { positions, slotCodes, ratings, ovr, synergy, lines, filled, cupDraft } = projectTeamDraft(
    { formation, layout, slots, byId, season, editable, cupPreset },
  );
  const syn = synergyFocus(synergy, synFocus);
  // T-11-379 리포트 '고칠 곳' — 지금 편성에서 약한 줄을 가장 많이 올릴 자리를 골라 둔 채 편성 화면으로.
  const [focusSlot, setFocusSlot] = useState<number | null>(null);
  const reportFix = (line: ReportLine) => {
    if (!editable || season !== current) return null;
    const i = fixSlot(slotCodes, ratings, line, YOUTH_OVR);
    // T-11-877a 그 자리에 더 나은 대기 카드가 없으면 버튼 없이 리포트만 보인다.
    if (i === null || !hasBetterBench(slotCodes[i]!, ratings[i] ?? null, slots, players, YOUTH_OVR))
      return null;
    return {
      pos: slotName(slotCodes[i]!),
      go: () => {
        setFocusSlot(i);
        show('team');
        scrollTo(0);
      },
    };
  };
  // T-11-323 감독 칸 보정(경기 계산과 같은 값) — 줄 힘 칸에 더해 보인다.
  const [coachOpen, setCoachOpen] = useState(false);
  const coachBonus = team?.coach ? coachLineBonus(team.coach, formation, synergy, season) : null;
  // T-11-382 줄 칸의 감독 보정이 어디서 왔는지(갈래별 값 · 상한에 잘린 몫 · 꺼진 특기).
  const coachDetail = team?.coach ? coachBreakdown(team.coach, formation, synergy, season) : null;
  // T-11-436 컵 규칙 줄 — 서버 저장 검사와 같은 판정. block이 있으면 저장을 막고 이유를 보인다.
  const cupBar =
    editable && !legacy && cupState.cup?.cup.season === season
      ? cupLineupBar(cupState.cup, cupState.me, cupDraft, new Date().toISOString())
      : null;
  const cupBlock = cupPreset ? null : (cupBar?.block ?? null);
  const dirty =
    !team ||
    name.trim() !== team.name ||
    manager.trim() !== team.manager ||
    JSON.stringify(logo) !== JSON.stringify(team.logo ?? null) ||
    JSON.stringify(layout) !== JSON.stringify(team.layout ?? null) ||
    formation !== team.formation ||
    slots.some((id, i) => id !== (team.slots[i]?.careerId ?? null));
  const nameIssues = teamNameIssues(name, manager);
  const nameOk =
    between(name, TEAM_NAME_MIN, TEAM_NAME_MAX) &&
    between(manager, MANAGER_NAME_MIN, MANAGER_NAME_MAX);
  // T-11-901 임대 기간이면 빈 자리는 임대 선수(그 실력)로 그린다.
  const loanOvr = activeLoanOvr(rookieLoan);
  const cells = slots.map((id, i) => {
    const p = id ? byId.get(id) : undefined;
    return {
      rating: !p && loanOvr !== null ? loanOvr : (ratings[i] ?? YOUTH_OVR),
      name: p ? nameOf(p) : loanOvr !== null ? L.loanName : YOUTH_NAME,
      youth: !p,
      ...(p
        ? {
            peak: p.peak,
            number: p.number,
            legendScore: p.legendScore,
            specials: p.specials,
            daily: p.daily,
            careerId: p.careerId,
            look: p.look,
            nation: p.nation,
            season: p.season,
            enhance: p.enhance,
            locked: p.locked,
          }
        : {}),
    };
  });
  const rookieLoanText = rookieLoanLine(
    rookieLoan,
    team?.slots.filter((x) => x.careerId).length ?? 0,
  );
  const matchHint = matchHintOf(
    team,
    dirty,
    matchesLeft,
    season,
    current,
    cupSeason,
    matchesNextAt,
  );
  const draftValue: PutOwnerTeamBody = { name, manager, logo, formation, slots, layout };
  draftNow.current = draftValue;
  dirtyNow.current = dirty;
  teamNow.current = team;
  // T-11-842 미리 채운 첫 초안과 같으면 바뀐 것이 없다고 보고 초안을 남기지 않는다(다시 열면 새 선수로 다시 채운다).
  const autoDefaults = useRef<string | null>(null);
  useEffect(() => {
    if (status !== 'ready' || !editable || !draftKey || pendingDraft) return;
    const now = JSON.stringify(draftValue);
    if (prefilled && !team && autoDefaults.current === null) autoDefaults.current = now;
    const untouched = !team && autoDefaults.current === now;
    writeTeamDraft(
      draftKey,
      dirty && !untouched ? { base: teamDraftBase(team), value: draftValue } : null,
    );
  }, [
    name,
    manager,
    logo,
    formation,
    slots,
    layout,
    status,
    editable,
    draftKey,
    pendingDraft,
    team,
    prefilled,
  ]);
  function applyDraft(value: PutOwnerTeamBody) {
    setPrefilled(false);
    setName(value.name);
    setManager(value.manager);
    setLogo(value.logo ?? null);
    setFormation(value.formation);
    setSlots([...value.slots]);
    setLayout(value.layout ? [...value.layout] : null);
    setRestored(true);
  }

  function applyTeam(t: OwnerTeam | null, lm: string | null = lastManager) {
    setTeam(t);
    setName(t?.name ?? '');
    setManager(t?.manager || lm || '');
    setFormation(t?.formation ?? '4-3-3');
    setLayout(t?.layout ? [...t.layout] : null);
    setLogo(t?.logo ?? null);
    setSelected(null);
    setSlots(t ? t.slots.map((s) => s.careerId) : Array(LINEUP_SIZE).fill(null));
  }

  /** silent: T-11-111 당겨서 새로고침 — 화면을 비우지 않고, 편집 중인 초안·고른 칸은 그대로 두고 바뀐 값만 반영한다. */
  async function load(want?: number, silent = false) {
    const sequence = ++loadSequence.current;
    if (!silent) {
      setDraftKey(null);
      setPendingDraft(null);
      setRestored(false);
      setStatus('loading');
    }
    const r = await fetchOwnerTeam(want);
    if (sequence !== loadSequence.current) return;
    if (silent && !r.ok) return;
    if (!silent) autoDefaults.current = null;
    if (!r.ok) {
      const login = needsOwnerLogin(r.error);
      setNeedLogin(login);
      setStatus(login ? 'ready' : 'error');
      return;
    }
    const d = r.data;
    setSeason(d.season);
    setCurrent(d.current);
    setCupSeason(d.cupSeason ?? null);
    setGroupRank(d.groupRank);
    setSeasons(d.seasons);
    setLastManager(d.lastManager);
    setPlayers(d.players);
    setMatchesLeft(d.matchesLeft);
    setMatchesNextAt(d.matchesNextAt ?? null);
    setPerDay(d.matchesPerDay);
    setEnhanceOpen(!!d.enhanceOpen);
    setFatigue(d.fatigue ?? null);
    setRookieLoan(d.rookieLoan ?? null);
    if (silent) {
      if (JSON.stringify(d.team) !== JSON.stringify(teamNow.current)) {
        if (dirtyNow.current) setTeam(d.team);
        else applyTeam(d.team, d.lastManager);
      }
      return;
    }
    setNeedLogin(false);
    // T-11-792 이번 시즌 팀이 아직 없는 구단주가 팀 화면을 받았다(실행마다 한 번, 시즌이 바뀌면 기존 구단주도 다시 잡힌다).
    if (!d.team && d.season === d.current)
      trackFunnel({ kind: 'team_view', players: d.players.length });
    applyTeam(d.team, d.lastManager);
    // T-11-842 이번 시즌 팀이 없으면 가진 선수로 선발을 채우고 팀 · 감독 이름을 미리 넣어 둔다(저장 전까지 초안).
    lastTeamNameRef.current = d.lastTeamName;
    const account = accountCache.value;
    const canEdit = teamEditableIn(d.season, d.current, d.cupSeason);
    if (!d.team && canEdit) {
      const first = firstTeamDefaults({
        players: d.players,
        season: d.season,
        editable: canEdit,
        lastManager: d.lastManager,
        lastTeamName: d.lastTeamName,
        nickname: account && typeof account === 'object' ? account.nickname : null,
      });
      setName(first.name);
      if (first.manager) setManager(first.manager);
      setSlots(first.slots);
      setPrefilled(true);
    } else setPrefilled(false);
    setDivisionNotice(
      d.team && teamEditableIn(d.season, d.current) && d.season === d.current
        ? (takeDivisionChange(d.season, d.team.division)?.text ?? null)
        : null,
    );
    const profile = accountCache.value;
    const key =
      d.team?.id ??
      (profile && typeof profile === 'object' ? `new:${profile.id}:${d.season}` : null);
    if (teamEditableIn(d.season, d.current, d.cupSeason) && key) {
      const draft = readTeamDraft(key);
      setDraftKey(key);
      if (draft) {
        if (draft.base === teamDraftBase(d.team)) applyDraft(draft.value);
        else setPendingDraft(draft);
      }
    }
    setStatus('ready');
  }
  /** 시즌을 바꿔 본다(지난 시즌 팀은 보기만). */
  function pickSeason(id: number) {
    show('team');
    void load(id);
  }
  useEffect(() => {
    void load(takeTeamSeason());
    // 처음 한 번만.
  }, []);
  // T-11-182 은퇴 기록이 아직 서버에 없으면 알리고, 올라가면 팀·라커룸을 조용히 다시 받는다(편집 중인 팀은 그대로).
  const [retireSyncing, setRetireSyncing] = useState(() => pendingRetirementIds().size > 0);
  // T-11-301 올리기가 멈춘 것 같을 때 사용자가 바로 다시 보낸다.
  const [retireRetry, setRetireRetry] = useState<'idle' | 'busy' | 'failed'>('idle');
  async function retryRetireSync() {
    if (retireRetry === 'busy') return;
    setRetireRetry('busy');
    await retryOutboxNow();
    const still = pendingRetirementIds().size > 0;
    setRetireSyncing(still);
    setRetireRetry(still ? 'failed' : 'idle');
  }
  useEffect(
    () =>
      onRetirementSynced(() => {
        setRetireSyncing(pendingRetirementIds().size > 0);
        if (editable) void load(season, true);
      }),
    [season, editable],
  );

  // ───────── 편성 ─────────
  async function save(): Promise<boolean> {
    if (savingRef.current || !nameOk) return false;
    if (cupBlock) {
      toast(cupBlock);
      return false;
    }
    savingRef.current = true;
    setSaving(true);
    const snapshot = JSON.stringify(draftNow.current);
    const body = {
      ...draftValue,
      name: name.trim(),
      manager: manager.trim(),
      ...(season > 0 ? { layout: positions } : {}),
    };
    // T-11-796 이번 시즌 팀을 처음 만드는 저장인지(team_create_view와 같은 조건). 프리시즌 · 지난 시즌 팀의 첫 저장은 세지 않는다.
    const creating = !team && season === current;
    try {
      const r = await saveOwnerTeam(season !== current ? { ...body, season } : body);
      if (!r.ok) {
        trackFunnel({
          kind: 'team_fail',
          reason: r.error.reason ?? r.error.code,
          created: creating,
        });
        toast(r.error.message);
        // 컵 검사(잠금 · 상한 · 최소 인원)에 걸렸으면 띠를 다시 받는다.
        if (r.error.reason?.startsWith('CUP_')) void cupState.reload(true);
        return false;
      }
      const unchanged = JSON.stringify(draftNow.current) === snapshot;
      const created = !team;
      if (creating) {
        const acc = accountCache.value;
        trackFunnel({
          kind: 'team_done',
          starters: body.slots.filter((x) => x !== null).length,
          ...teamDoneContext(
            lastTeamNameRef.current,
            acc && typeof acc === 'object' ? acc.createdAt : null,
          ),
        });
      }
      if (unchanged) {
        applyTeam(r.data.team);
        setRenaming(false);
        setRestored(false);
      } else setTeam(r.data.team);
      if (draftKey)
        writeTeamDraft(
          draftKey,
          unchanged ? null : { base: teamDraftBase(r.data.team), value: draftNow.current! },
        );
      setDraftKey(r.data.team.id);
      // T-11-757 골키퍼 자리만 비운 채 저장했으면 알려 준다(컵 명단을 짜다 리그에 키퍼 없이 나가는 일). 팀을 처음 만들 때는
      // 만들기 확인을 그대로 둔다.
      toast(
        created
          ? L.toastCreated
          : keeperEmpty(body.formation, season > 0 ? positions : null, body.slots)
            ? L.toastSavedNoKeeper
            : L.toastSavedApp,
      );
      if (created) void askPushAfter('club');
      return unchanged;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  // T-11-188 선수 잠금 — 잠긴 선수는 이적시장에 내놓거나 방출할 수 없다.
  async function toggleLock(p: TeamPlayer) {
    const r = await setCardLock(p.careerId, !p.locked);
    if (!r.ok) return toast(r.error.message);
    setPlayers((prev) =>
      prev.map((x) => (x.careerId === p.careerId ? { ...x, locked: r.data.locked } : x)),
    );
    toast(r.data.locked ? MARKET_TOAST.locked : MARKET_TOAST.unlocked);
  }

  // ───────── 프리셋 (T-11-217) ─────────
  async function persistPresets(next: TeamPreset[], saved = false) {
    const r = await saveTeamPresets(
      season !== current ? { presets: next, season } : { presets: next },
    );
    if (!r.ok) {
      toast(r.error.message);
      // T-11-570 컵 명단 검사에 걸렸으면 컵 상태를 다시 받는다.
      if (r.error.reason?.startsWith('CUP_')) void cupState.reload(true);
      return false;
    }
    setTeam((t) => (t ? { ...t, presets: r.data.presets } : t));
    if (saved) toast(L.tpSaved);
    return true;
  }
  /** T-11-657 이번 시즌 카드만 자동 배치한 편성을 컵 명단 프리셋으로 둔다(팀 명단 · 초안은 그대로). */
  async function makeSeasonCup() {
    const ids = seasonCupSlots(slotCodes, players, season);
    if (!ids.some(Boolean)) return toast(CT.seasonCupEmpty);
    const name = CT.seasonCupName({ badge: cardSeasonBadge(season) });
    const next = withSeasonCupPreset(
      team?.presets ?? [],
      presetOf(name, formation, ids, season > 0 ? positions : null),
    );
    if (!next) return toast(CT.seasonCupFull);
    if (await persistPresets(next)) toast(CT.seasonCupMade({ name }));
  }
  function applyPreset(p: TeamPreset) {
    const r = loadPreset(p, new Set(players.map((x) => x.careerId)));
    setFormation(r.formation);
    setLayout(r.layout);
    setSlots(r.slots);
    setSelected(null);
    setPresetsOpen(false);
    toast(r.missing ? L.tpLoadedMissing({ n: r.missing }) : L.tpLoaded);
  }

  async function saveAndFind() {
    if ((await save()) && !usesRankLadder(team?.season ?? 0)) await loadOpponents();
  }

  // ───────── 경기 ─────────
  /** 지난 경기 결과를 연다(기록 탭 · T-11-603 랭크 매칭의 최근 전적). */
  function pickOppTab(t: OppTab) {
    setOppTab(t);
    if (t === 'friends') friends.ensure();
    else if (!oppLoaded.current && !matchHint && !usesRankLadder(team?.season ?? 0))
      void loadOpponents();
  }

  // ───────── 시즌 업적 ─────────
  function openStats(focus: string | null = null) {
    setStatsFocus(focus);
    switchView('stats');
  }

  // 화면마다 불러올 내용. 다른 화면에서 들어오면(뒤로·앞으로 가기 포함) 아래 effect가, 이미 그 화면이면 open이 다시 불러온다.
  const LOAD = {
    opponents: () =>
      destination.friends || oppTab === 'friends'
        ? friends.ensure()
        : // T-11-603 시즌 2는 매칭 찾기를 누를 때 상대를 받는다.
          matchHint || usesRankLadder(team?.season ?? 0)
          ? undefined
          : loadOpponents(),
    achievements: () => loadAchievements(),
    history: loadHistory,
    stats: loadStats,
  };
  function open(v: keyof typeof LOAD) {
    if (appState.teamView === v) void LOAD[v]();
    else show(v);
  }
  useEffect(() => {
    if (status !== 'ready' || needLogin) return;
    if (destination.friends || destination.history) return;
    if (teamView === 'opponents') void LOAD.opponents();
    else if (teamView === 'achievements') void loadAchievements();
    else if (teamView === 'history') void loadHistory();
    else if (teamView === 'stats') void loadStats();
    // 화면·상태가 바뀔 때만(시즌 등 다른 값 변화로는 다시 부르지 않는다).
  }, [teamView, status, needLogin]);

  // T-11-111 당겨서 새로고침 — 팀(전적·남은 경기·선수)과 지금 보는 탭의 목록을 조용히 다시 받는다.
  // 저장·경기 중이면 건너뛰고, 아직 불러온 적 없는 탭은 열 때 불러오므로 건드리지 않는다.
  useOnPull(() => {
    if (status !== 'ready' || needLogin || savingRef.current || playing) return;
    return Promise.all([
      load(season, true),
      teamView === 'opponents'
        ? oppTab === 'friends'
          ? friends.refresh()
          : oppLoaded.current && !matchHint
            ? loadOpponents(true)
            : null
        : teamView === 'achievements'
          ? loadAchievements(season, true)
          : teamView === 'history'
            ? loadHistory(true)
            : teamView === 'stats'
              ? loadStats(true)
              : null,
    ]);
  });

  /** 탭을 바꾸면 맨 위에서 시작하고, 보고 있는 탭을 다시 누르면 맨 위로 부드럽게 올린다(게임 화면 탭과 같다). */
  function switchView(v: TeamView) {
    if (view === v) return scrollTo(0, prefs.motionOK);
    show(v);
    scrollTo(0);
  }
  const navOn = view === 'result' ? resultOrigin : view === 'stats' ? 'history' : view;
  const navItems: TabItem[] = nav().map(([k, label, icon]) => ({
    key: icon,
    label,
    active: navOn === k,
    onPress: () => switchView(k),
    testID: `team-tab-${k}`,
    ...(k === 'achievements' ? { dot: achNew } : {}),
    ...(k === 'opponents' && friendReq
      ? { dot: friendReq, dotLabel: S.friendReq({ n: friendReq }) }
      : {}),
  }));
  navItems.splice(2, 0, {
    key: 'owner',
    label: L.navOwner,
    active: false,
    onPress: () => go('owner'),
    testID: 'team-back',
  });

  let body;
  if (needLogin) {
    body = (
      <Card gap={10}>
        <Txt v="eyebrow">My team</Txt>
        <Txt v="h1" accessibilityRole="header">
          {L.myTeam}
        </Txt>
        <ResultState
          variant="loginGate"
          body={L.loginOnly}
          compact
          action={<LoginButtons place="team" />}
        />
      </Card>
    );
  } else if (view === 'achievements') {
    body = (
      <TeamAchievements
        ach={ach}
        status={achStatus}
        newIds={achNewIds}
        load={(s) => void loadAchievements(s)}
      />
    );
  } else if (view === 'team') {
    body = (
      <>
        <Card gap={10}>
          {seasons.length > 1 ? (
            <SelectField
              label={L.seasonLabel}
              testID="team-season"
              value={season}
              options={seasonOptions(seasons)}
              onChange={pickSeason}
            />
          ) : (
            <Txt v="eyebrow">{`My team · ${seasonName}`}</Txt>
          )}
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <TeamLogo name={name || team?.name || 'FC'} logo={logo} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt v="h2" accessibilityRole="header">
                {name || team?.name || (editable ? L.createTeam : L.noTeam)}
              </Txt>
              <Txt
                v="sm"
                tone="muted"
              >{`${manager || team?.manager ? L.managerLine({ name: (manager || team?.manager)! }) : L.managerMine}${dirty && team ? ` · ${L.unsaved}` : ''}`}</Txt>
            </View>
            <OvrBadge ovr={ovr} />
          </View>
          {team ? (
            <Txt v="sm" tone="muted" testID="team-record">
              {(usesRankLadder(team.season) ? L.recordLineRpApp : L.recordLineApp)({
                record: recordText(team.record),
                rating: num(team.rating),
                tail: legacy
                  ? L.friendlyOnly
                  : editable && !cupTeam
                    ? L.todayApp({ left: matchesLeft, per: perDay })
                    : L.statPast,
              })}
            </Txt>
          ) : legacy ? null : (
            <Txt v="sm" tone="muted">
              {L.introApp({ ovr: YOUTH_OVR })}
            </Txt>
          )}
          {team && !legacy && usesRankLadder(team.season) ? (
            <TeamDivision
              rating={team.rating}
              division={team.division}
              season={team.season}
              notice={divisionNotice}
            />
          ) : null}
          {team && !legacy ? <TeamGroupRank rank={groupRank} season={season} /> : null}
          {legacy ? (
            <Txt v="sm" tone="muted" testID="team-legacy">
              {preseasonTeamNote()}
            </Txt>
          ) : null}
          {cupTeam ? (
            <Txt v="sm" tone="muted" testID="team-cup-season">
              {cupTeamNote(teamSeasonLabel(season))}
            </Txt>
          ) : cupSeason && season === current ? (
            <Btn
              sm
              kind="ghost"
              testID="team-cup-season-link"
              onPress={() => pickSeason(cupSeason)}
            >
              {cupTeamLink(teamSeasonLabel(cupSeason))}
            </Btn>
          ) : null}
          {editable ? (
            <Btn sm kind="ghost" testID="team-more" onPress={() => setMenu(true)}>
              {L.more}
            </Btn>
          ) : (
            <Txt v="sm" tone="muted" testID="team-readonly">
              {L.readonlyNote}
            </Txt>
          )}
          {editable && (!team || renaming) ? (
            <View style={{ gap: 10 }}>
              <Field label={L.teamNameLabel}>
                <TextField
                  value={name}
                  onChangeText={setName}
                  maxLength={TEAM_NAME_MAX}
                  testID="team-name"
                  accessibilityLabel={L.teamNameLabel}
                  accessibilityHint={nameIssues.name}
                />
                {nameIssues.name ? (
                  <Txt v="sm" tone="muted">
                    {nameIssues.name}
                  </Txt>
                ) : null}
              </Field>
              <Field label={L.managerNameLabel}>
                <TextField
                  value={manager}
                  onChangeText={setManager}
                  maxLength={MANAGER_NAME_MAX}
                  testID="team-manager"
                  accessibilityLabel={L.managerNameLabel}
                  accessibilityHint={nameIssues.manager}
                />
                {nameIssues.manager ? (
                  <Txt v="sm" tone="muted">
                    {nameIssues.manager}
                  </Txt>
                ) : null}
                <Txt v="sm" tone="muted" testID="team-manager-note">
                  {L.managerNameNote}
                </Txt>
              </Field>
            </View>
          ) : null}
        </Card>
        {pendingDraft ? (
          <Card>
            <Txt v="sm">{L.draftChangedApp}</Txt>
            <Btn
              onPress={() => {
                applyDraft(pendingDraft.value);
                setPendingDraft(null);
              }}
            >
              {L.draftLoadApp}
            </Btn>
            <Btn
              kind="ghost"
              onPress={() => {
                if (draftKey) writeTeamDraft(draftKey, null);
                setPendingDraft(null);
              }}
            >
              {L.draftKeep}
            </Btn>
          </Card>
        ) : restored ? (
          <Card>
            <Txt v="sm">{L.draftRestoredApp}</Txt>
            <Btn
              sm
              kind="ghost"
              onPress={() => {
                applyTeam(team);
                setRestored(false);
                if (draftKey) writeTeamDraft(draftKey, null);
              }}
            >
              {L.draftRevertApp}
            </Btn>
          </Card>
        ) : null}
        {prefilled &&
        !team &&
        editable &&
        !restored &&
        !pendingDraft &&
        firstTeamNote(filled, !!name.trim()) ? (
          <Txt v="sm" tone="muted" testID="team-prefilled">
            {firstTeamNote(filled, !!name.trim())}
          </Txt>
        ) : null}
        {editable || team ? (
          <>
            {editable && !legacy ? (
              <CupLockNotice
                state={cupState}
                bar={cupBar}
                preset={cupPreset?.name ?? null}
                onSeason={
                  cupBar?.past && !cupState.me?.locked ? () => void makeSeasonCup() : undefined
                }
              />
            ) : null}
            <TeamFormationToolbar
              filled={filled}
              editable={editable}
              canAutoFill={!!players.length}
              season={season}
              formation={formation}
              layout={layout}
              onAutoFill={() => setSlots(autoFillSlots(slotCodes, players))}
              onPresets={() => setPresetsOpen(true)}
              onShare={() =>
                setShare({
                  name: name || team?.name || L.shareDefaultNameApp,
                  manager,
                  logo,
                  formation,
                  layout: positions,
                  cells,
                  ovr,
                  lines: coachedLines(lines, coachBonus),
                  draft: dirty,
                  season: seasonName,
                  lounge: !!team && !dirty,
                })
              }
              onFormation={(f, l) => {
                setFormation(f);
                setLayout(l);
              }}
              retireSyncing={retireSyncing}
              retireRetry={retireRetry}
              onRetireRetry={() => void retryRetireSync()}
            />
            {editable && anonNames.length ? (
              <Card testID="team-anon-names">
                <Txt v="sm">{HO.anonCardsNote({ n: anonNames.length })}</Txt>
                <Btn sm testID="anon-names" disabled={namesBusy} onPress={askPublishNames}>
                  {HO.anonCardsBtn}
                </Btn>
              </Card>
            ) : null}
            {team && season === current ? (
              // T-11-310 감독 칸: 감독은 감독 커리어 화면에서 고른다.
              <TeamCoachCard
                team={team}
                formation={formation}
                localNames={localNames}
                coachDetail={coachDetail}
                coachOpen={coachOpen}
                onToggle={() => setCoachOpen((v) => !v)}
              />
            ) : null}
            <TeamLineup
              onShare={
                team ? (careerId) => void shareToLounge({ kind: 'player', careerId }) : undefined
              }
              belowPitch={
                <>
                  {editable ? (
                    <Txt v="xs" tone="muted">
                      {L.dragHintApp}
                    </Txt>
                  ) : null}
                  <TeamLines lines={lines} coach={coachBonus} />
                  <TeamSynergy
                    synergy={synergy}
                    season={season}
                    focus={synFocus}
                    setFocus={setSynFocus}
                  />
                </>
              }
              formation={formation}
              layout={positions}
              slots={slots}
              cells={cells}
              players={players}
              editable={editable}
              nameOf={nameOf}
              selected={selected}
              select={setSelected}
              dragging={setDragging}
              jumpRef={jump}
              synLinks={syn.links}
              synFocus={syn.members}
              synApplied={syn.applied}
              synCaption={synergyApplies(season) ? syn.caption : null}
              onLock={(p) => void toggleLock(p)}
              onEnhance={editable && enhanceOpen ? setEnhancing : undefined}
              focusSlot={focusSlot}
              onFocused={() => setFocusSlot(null)}
              season={season}
              onAch={season > 0 && season === current ? () => open('achievements') : undefined}
              fatigue={fatigue}
              change={(nextSlots, nextLayout) => {
                setSlots(nextSlots);
                setLayout(nextLayout);
              }}
            />
          </>
        ) : null}
      </>
    );
  } else if (view === 'opponents') {
    body = (
      <>
        <OppSwitch value={oppTab} onPick={pickOppTab} pending={friendReq} />
        {rookieLoanText ? (
          <Txt v="sm" tone="muted" testID="rookie-loan" style={{ marginTop: 8 }}>
            {rookieLoanText}
          </Txt>
        ) : null}
        {oppTab === 'friends' ? (
          <TeamFriends
            friends={friends}
            season={current ?? season}
            onPlayed={(m) => showFriendly(m, true)}
            onOpen={(m) => showFriendly(m, false)}
            onPreseason={() => {
              // T-11-113 프리시즌 팀 꾸리기 — 시즌 고르기에서 프리시즌을 고르고 팀 탭으로 가는 것과 같다.
              pickSeason(0);
              scrollTo(0);
            }}
          />
        ) : (
          <TeamOpponents
            rating={team?.rating ?? TEAM_RATING_START}
            matchesLeft={matchesLeft}
            perDay={perDay}
            opponents={opponents}
            status={oppStatus}
            playing={playing}
            reload={() => void loadOpponents()}
            challenge={(o) => void challenge(o)}
            ladder={usesRankLadder(team?.season ?? 0)}
            queue={
              team && usesRankLadder(team.season) ? (
                <TeamRankQueue
                  team={team}
                  logo={logo}
                  matchesLeft={matchesLeft}
                  perDay={perDay}
                  playing={playing}
                  found={rankFound}
                  setFound={setRankFound}
                  pick={oppPick}
                  addPick={() => {
                    oppPickRef.current += 1;
                    setOppPick(oppPickRef.current);
                  }}
                  challenge={(o) => void challenge(o)}
                  openMatch={openHistoryMatch}
                />
              ) : undefined
            }
            info={
              team && usesRankLadder(team.season) ? (
                <TeamRankInfo
                  team={team}
                  matchesLeft={matchesLeft}
                  perDay={perDay}
                  open={openHistoryMatch}
                />
              ) : undefined
            }
            hint={matchHint}
            toTeam={editable ? () => switchView('team') : undefined}
            saveAndFind={
              editable && !legacy && !cupTeam && dirty && team
                ? () => void saveAndFind()
                : undefined
            }
            saving={saving}
            canSave={nameOk}
          />
        )}
      </>
    );
  } else if (view === 'result' && result) {
    body = live ? (
      <TeamLive
        key={result.id}
        match={result}
        name={eventName}
        live={liveMoments}
        onfinal={liveFinal}
        onend={() => {
          setLive(false);
          setLiveMoments(undefined);
          scrollTo(0);
        }}
      />
    ) : (
      <TeamResult
        m={result}
        team={team}
        nowSeason={current ?? season}
        shift={divisionShift}
        income={income}
        streak={streakHint}
        eventName={eventName}
        matchesLeft={matchesLeft}
        toTeam={() => show(resultOrigin === 'history' ? 'history' : 'team')}
        backLabel={resultOrigin === 'history' ? L.backToHistoryApp : L.backToLineupApp}
        onPlayer={(id) => openStats(id)}
        fix={reportFix}
        replay={() => {
          setLiveMoments(undefined);
          setLive(true);
        }}
        again={() => {
          if (result.friendly) {
            setOppTab('friends');
            show('opponents');
            scrollTo(0);
          } else {
            setOppTab('ranked');
            open('opponents');
          }
        }}
      />
    );
  } else if (view === 'history') {
    body = (
      <TeamHistory
        history={history}
        status={histStatus}
        reload={() => void loadHistory()}
        open={openHistoryMatch}
        record={team?.record ?? null}
        seasonName={seasonName}
        more={!!histNext}
        moreStatus={moreStatus}
        onMore={() => void loadMore()}
        onStats={() => openStats()}
      />
    );
  } else if (view === 'stats') {
    body = (
      <TeamStats
        stats={stats}
        status={statsStatus}
        seasonName={seasonName}
        focus={statsFocus}
        name={eventName}
        reload={() => void loadStats()}
        back={() => switchView('history')}
      />
    );
  }

  return (
    <>
      <BarBelow.Provider value={!needLogin}>
        <View style={{ flex: 1, backgroundColor: c.bg }}>
          <Screen
            scrollEnabled={!dragging}
            footer={
              needLogin ? (
                <BackBar fallback={() => (appState.screen = 'owner')} testID="team-back" />
              ) : view === 'team' && editable && (selected || dirty) ? (
                <View
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 8,
                    gap: 6,
                    borderTopWidth: 1,
                    borderColor: c.line,
                    backgroundColor: c.surface,
                  }}
                >
                  {selected ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Txt v="sm" numberOfLines={1} style={{ flex: 1 }}>
                        {players.find((p) => p.careerId === selected)
                          ? nameOf(players.find((p) => p.careerId === selected)!)
                          : L.pickPlayerApp}
                      </Txt>
                      <Btn sm onPress={() => jump.current?.()}>
                        {L.toGround}
                      </Btn>
                      <Btn sm kind="ghost" onPress={() => setSelected(null)}>
                        {L.cancel}
                      </Btn>
                    </View>
                  ) : null}
                  {dirty && (!nameOk || cupBlock) ? (
                    <Txt
                      v="sm"
                      tone="muted"
                      accessibilityLiveRegion="polite"
                      testID="team-save-reason"
                    >
                      {nameIssues.name || nameIssues.manager || cupBlock}
                    </Txt>
                  ) : null}
                  {dirty ? (
                    <Btn
                      kind="primary"
                      block
                      testID="team-save"
                      disabled={saving || !nameOk || !!pendingDraft || !!cupBlock}
                      onPress={() => void save()}
                    >
                      {saving ? L.saving : team ? L.saveLineupApp : L.createTeam}
                    </Btn>
                  ) : null}
                </View>
              ) : undefined
            }
          >
            <Topbar />
            <LoadState
              status={status}
              failText={L.loadFail}
              retry={() => void load()}
              skeleton={<PitchSkeleton />}
            >
              {body}
            </LoadState>
          </Screen>
          {needLogin ? null : <TabBar label={L.navLabel} items={navItems} sub="team" />}
        </View>
      </BarBelow.Provider>
      {enhancing ? (
        <EnhanceSheet
          player={enhancing}
          name={nameOf(enhancing)}
          matchesLeft={matchesLeft}
          onRank={
            team && season === current
              ? () => {
                  setOppTab('ranked');
                  open('opponents');
                }
              : undefined
          }
          close={() => setEnhancing(null)}
          onResult={(id, r) =>
            setPlayers((prev) =>
              prev.map((x) =>
                x.careerId === id ? { ...x, enhance: r.card.level || undefined } : x,
              ),
            )
          }
        />
      ) : null}
      {presetsOpen ? (
        <TeamPresets
          close={() => setPresetsOpen(false)}
          presets={team?.presets ?? []}
          hasTeam={!!team}
          locked={!!cupState.me?.locked && !cupPreset}
          cupLocked={!!cupState.me?.locked}
          cup={season > 0}
          league={
            team
              ? presetSummary(
                  presetOf(
                    '',
                    team.formation as FormationId,
                    team.slots.map((x) => x.careerId),
                    team.layout ?? null,
                  ),
                )
              : null
          }
          seasonOnly={!!cupState.cup?.cup.seasonCardsOnly && cupState.cup?.cup.season === season}
          cupPast={cupPreset ? cupDraft.past : 0}
          onSeason={() => void makeSeasonCup()}
          draft={(presetName) =>
            presetOf(presetName, formation, slots, season > 0 ? positions : null)
          }
          persist={persistPresets}
          onLoad={applyPreset}
        />
      ) : null}
      {menu ? (
        <TeamDialog title={L.menuTitleApp} close={() => setMenu(false)}>
          <Btn
            testID="team-logo-edit"
            onPress={() => {
              setMenu(false);
              setEditingLogo(true);
            }}
          >
            {L.menuLogo}
          </Btn>
          <Btn
            testID="team-rename"
            onPress={() => {
              setMenu(false);
              setRenaming(true);
              scrollTo(0);
            }}
          >
            {L.menuRename}
          </Btn>
        </TeamDialog>
      ) : null}
      {editingLogo ? (
        <TeamLogoEditor
          name={name}
          logo={logo}
          apply={setLogo}
          close={() => setEditingLogo(false)}
        />
      ) : null}
      {share ? <TeamShare data={share} close={() => setShare(null)} /> : null}
    </>
  );
}

// T-11-392 팀을 불러오는 동안: 팀 이름 줄 + 4-3-3 자리 점이 찍힌 그라운드(웹 Team.svelte .tm-sk).
const SK_DOTS = [
  [50, 90],
  [14, 70],
  [38, 73],
  [62, 73],
  [86, 70],
  [25, 48],
  [50, 51],
  [75, 48],
  [20, 22],
  [50, 18],
  [80, 22],
] as const;
function PitchSkeleton() {
  const block = useSkeletonBlock();
  return (
    <SkeletonFrame testID="team-skeleton">
      <View style={[block, { width: '52%', height: 24, borderRadius: RADIUS.sm }]} />
      <View style={[block, { width: '100%', aspectRatio: 2 / 3, borderRadius: RADIUS.md }]}>
        {SK_DOTS.map(([x, y], i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: `${x}%`,
              top: `${y}%`,
              width: 32,
              height: 32,
              marginLeft: -16,
              marginTop: -16,
              borderRadius: RADIUS.lg,
              backgroundColor: block.borderColor,
            }}
          />
        ))}
      </View>
    </SkeletonFrame>
  );
}
