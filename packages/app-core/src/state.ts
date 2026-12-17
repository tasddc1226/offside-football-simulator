// ───────── 앱 상태 (웹·앱 공용, T-11-002) ─────────
// 화면·탭·진행 중 커리어·생성 초안 등 클라이언트 상태의 모양과 처음 값. 반응성은 클라이언트가 붙인다 —
// 웹은 Svelte `$state`로 감싸고(ui/state.svelte.ts), 앱은 자기 스토어로 감싼다. 게임 진행 액션
// (game-actions.ts)은 넘겨받은 객체를 그대로 고친다.
import type { PotentialFlow } from './potential-view.js';
import { personName } from '@offside/game/i18n/names';
import { BODY_DEFAULT, type Body } from '@offside/contracts/body';
import { nationFromLocales } from '@offside/contracts/nations';
import { deviceLocales } from './i18n/core.js';
import type { HofRaiser, HofSort, RetiredNumberResult, TeamRankSort } from '@offside/contracts';
import type { BoardKey } from '@offside/contracts/board-limits';
import { activeSeason, retireAtNow } from '@offside/contracts/service-seasons';
import { detailPosOpen, dposFor, DETAILS_OF } from '@offside/contracts/positions';
import type { ManagerCredits } from './managerCredits.js';
import type { OutboxItem } from './outbox.js';
import type { AttrKey, DetailPos, Pos } from '@offside/game/data';
import { pick, ri } from '@offside/game/rng';
import { loadKey } from '@offside/game/storage';
import { SURNAMES, GIVEN, defaultFocus } from '@offside/game/data';
import type { GameState, HofEntry, LegendSource } from '@offside/game/types';
import type { CreateLook } from '@offside/game/look';
import type { Candidate } from '@offside/game/candidates';
import type { PhaseReport } from './sheets.js';
import type { TeamRankGroup } from '@offside/contracts/owner-team';

/** 기록실(하단 메뉴 'hof')의 탭. T-11-028 'ach' = 업적 랭킹. T-11-463 'best11' = 시즌 BEST 11. T-11-723 'daily' = 오늘의 랭킹. */
export type HofTab = 'legends' | 'daily' | 'best11' | 'rn' | 'teams' | 'ach';
/**
 * 기록실 화면 상태. season: 서비스 시즌 순위(T-10-090). null이면 전체 명예의 전당. team: 라이브 랭킹에서 연 팀
 * 프로필(T-10-092).
 */
export type HofView = {
  tab: HofTab;
  page: number;
  sort: HofSort;
  season: number | null;
  team: string | null;
  /** T-10-101 이름 검색어(공개 이름 부분 일치). */
  q: string;
  /** T-11-018 포지션별 순위(null = 모든 포지션). */
  pos: Pos | null;
  dpos?: DetailPos | null;
  /** T-11-129 팀 랭킹 탭을 열 때의 정렬(홈 구단 가치 TOP 3의 전체 보기). 없으면 레이팅. */
  teamSort?: TeamRankSort;
  /** T-11-864a 팀 랭킹 구간 · 루키 탭(홈 '구간 n위' 줄에서 열 때). 없으면 전체. */
  teamGroup?: TeamRankGroup | undefined;
  /** T-11-150 team 팀의 구단주 프로필을 연다(팀 프로필 대신). */
  owner?: boolean;
  /** 팀 프로필을 열면 선발 그라운드까지 내려서 보여 준다(라운지 팀 공유). 한 번 쓰면 지운다. */
  squad?: boolean;
  /** T-11-845 컵 화면에서 연 팀 프로필은 그 팀의 컵 명단으로 보여 준다. */
  cup?: boolean;
  /** T-11-865c 데일리 탭의 칸(오늘의 커리어가 열려 있을 때만 나뉜다). 없으면 '같은 선수'. */
  dailySeg?: DailySeg;
};
/** T-11-865c 데일리 탭 칸: same = 오늘의 커리어(같은 선수 하루 한 판), free = 오늘의 랭킹(각자 커리어, T-11-723). */
export type DailySeg = 'same' | 'free';
/** T-11-865c 오늘의 커리어 순위는 기록실 데일리 탭의 '같은 선수' 칸에 있다(홈 칸 · 결과 · 소개 화면의 입구). */
export const hofDaily = (): HofView => ({ ...hofStart(), tab: 'daily', dailySeg: 'same' });
/** 기록실을 열 때의 상태. 시즌이 진행 중이면 그 시즌 순위부터 보여 준다. */
export const hofStart = (): HofView => ({
  tab: 'legends',
  page: 1,
  sort: 'score',
  season: activeSeason(new Date().toISOString())?.id ?? null,
  team: null,
  q: '',
  pos: null,
});

/** stats는 기록 탭에서 들어가는 시즌 통계(T-11-269). */
export type TeamView = 'team' | 'achievements' | 'opponents' | 'result' | 'history' | 'stats';

export type Screen =
  | 'home'
  | 'create'
  | 'retired'
  | 'game'
  | 'legend'
  | 'settings'
  | 'owner'
  | 'honors'
  | 'players'
  /** T-11-826 원정 투어(구단주 화면의 '원정 투어' 칸으로 연다). 경기에 집중하게 아래 메뉴 없이 연다. */
  | 'tour'
  /** T-11-860 길드(구단주 화면의 '길드' 칸으로 연다, 밸런스 guildOpen이 켜졌을 때만). */
  | 'guild'
  /** T-10-092 구단주 팀(구단주 화면에서 연다). */
  | 'team'
  /** T-11-080 이적시장(구단주 화면에서 연다). */
  | 'market'
  /** 구단 자금 내역(구단주 화면의 구단 자금 칸에서 연다). */
  | 'funds'
  /** T-11-567 상점(구단주 화면의 상점 칸에서 연다): 리롤권 · 강화권 · 이름 변경권 · 스카우트권. */
  | 'shop'
  /** T-11-310 감독 커리어(구단주 화면의 감독 커리어 카드로 연다). */
  | 'manager'
  /** T-11-971 감독 커리어 엔딩 크레딧(커리어가 끝나는 순간 · 감독 카드의 다시 보기). */
  | 'managerCredits'
  /** T-11-128 구단주 시즌 결산(구단주 화면의 '시즌 결산' 카드로 연다). */
  | 'recap'
  /** T-11-145 오프사이드 컵(구단주 화면의 컵 배너로 연다). */
  | 'cup'
  /** T-11-418 오프사이드 리그(홈의 리그 배너로 연다). */
  | 'league'
  | 'board'
  | 'dex'
  | 'hof'
  | 'firsts'
  /** T-11-015 라운지 채팅(홈의 채팅 버튼으로 연다). */
  | 'chat'
  | 'admin'
  /** T-11-865 오늘의 커리어 소개 · 시작(홈의 '오늘의 커리어' 칸으로 연다). 판 자체는 'game' 화면에서 한다. */
  | 'daily'
  /** T-11-865 오늘의 커리어 결과(데일리 판 은퇴 직후 · 이미 끝낸 날 소개 화면에서). */
  | 'dailyResult'
  | 'shared';
export type Tab = 'season' | 'player' | 'career' | 'trophy';

/** T-11-605 선수 만들기의 입력 단계(create-steps.ts). extra는 정보 단계에서 들어가는 선택 단계다. */
export type CreateStep = 'pos' | 'focus' | 'trait' | 'info' | 'extra';

export interface DraftCharacter {
  name: string;
  number: number;
  pos: Pos;
  /** T-10-091 세부 포지션. 시즌 1 개막 전(프리시즌)엔 고르지 않는다 — create-view.draftDpos()가 거른다. */
  dpos: DetailPos | null;
  foot: GameState['foot'];
  /** T-10-008. 키우고 싶은 주력 능력치(FOCUS_PICK개). */
  focus: AttrKey[];
  trait: string;
  /** T-10-096 국적(국가 코드, 기본 대한민국). */
  nation: string;
  /** T-10-096 키(cm)·몸무게(kg). null이면 포지션 기본 체격을 따른다(포지션을 바꾸면 같이 바뀐다). */
  height: number | null;
  weight: number | null;
  /** T-11-545 만들기에서 무료로 고른 외형(피부 · 머리색 · 머리 모양). 비어 있으면 기본 모습. */
  look: CreateLook;
  /**
   * T-11-545 만들 커리어의 ID. 만들기 화면이 기본 얼굴을 미리 그리려고 먼저 정하고(draftCid), 커리어를 시작하면 비운다
   * (다음 선수는 새 ID). 저장하지 않는다.
   */
  cid?: string | undefined;
}

/** T-11-545 만들 커리어의 ID(없으면 지금 만든다). 미리보기 얼굴과 시작한 선수의 얼굴이 같다. */
export const draftCid = (c: Pick<DraftCharacter, 'cid'>): string => (c.cid ??= crypto.randomUUID());

/** 새 커리어에 넣을 체격 — 입력하지 않은 칸은 포지션 기본값. */
export const draftBody = (c: Pick<DraftCharacter, 'pos' | 'height' | 'weight'>): Body => ({
  h: c.height ?? BODY_DEFAULT[c.pos].h,
  w: c.weight ?? BODY_DEFAULT[c.pos].w,
});

/** T-10-091 지금 새 선수가 세부 포지션을 고를 수 있는가(시즌 1 개막부터). */
export const detailOpenNow = (): boolean => detailPosOpen(new Date().toISOString());

/** 새 커리어에 넣을 세부 포지션 — 프리시즌이거나 큰 포지션과 어긋나면 넣지 않는다. */
export const draftDpos = (
  c: Pick<DraftCharacter, 'pos' | 'dpos'>,
  now = new Date().toISOString(),
): DetailPos | undefined => (detailPosOpen(now) && dposFor(c.pos, c.dpos)) || undefined;

/** 생성 확정 시각을 한 번만 읽는다. 자정을 넘긴 초안도 화면과 같은 기본 세부 포지션을 받는다. */
export function draftCareerRules(
  c: Pick<DraftCharacter, 'pos' | 'dpos'>,
  now = new Date().toISOString(),
): { dpos: DetailPos | undefined; retireAt: number } {
  return {
    dpos: draftDpos(c, now) ?? (detailPosOpen(now) ? DETAILS_OF[c.pos][0] : undefined),
    retireAt: retireAtNow(now),
  };
}

/** 무작위 이름 — 영어면 같은 뽑기를 로마자로 보여 준다(난수 소비는 언어와 같다). */
export function randomName(): string {
  return personName(pick(SURNAMES) + pick(GIVEN));
}

/** T-10-076 기본 등번호는 무작위(1~99) — 모두 10번으로 시작하면 영구결번이 10번에 몰린다. 칸은 비우고 직접 적을 수 있다. */
export const randomNumber = (): number => ri(1, 99);

/** 마지막으로 시작한 커리어의 이름·등번호. 은퇴하면 지운다 — 은퇴 전에 다시 시작할 때만 이어 쓴다. */
export const DRAFT_IDENTITY_KEY = 'ft_last_draft_identity';
export type DraftIdentity = Pick<DraftCharacter, 'name' | 'number'>;

/** 저장된 이름·등번호. 없거나 깨졌거나 이름이 비었거나 등번호가 정수 1~99 밖이면 null. */
export function savedDraftIdentity(): DraftIdentity | null {
  const v = loadKey<Partial<DraftIdentity> | null>(DRAFT_IDENTITY_KEY);
  if (!v || typeof v !== 'object') return null;
  const { name, number } = v;
  if (typeof name !== 'string' || !name.trim()) return null;
  if (!Number.isInteger(number) || number! < 1 || number! > 99) return null;
  return { name, number: number! };
}

/** 선수 만들기의 처음 이름·등번호 — 저장된 값이 있으면 그 값, 없으면 무작위(이름 → 등번호 순으로 뽑는다). */
export function draftIdentity(): DraftIdentity {
  try {
    return savedDraftIdentity() ?? { name: randomName(), number: randomNumber() };
  } catch (error) {
    // 다음 선수의 초깃값 오류로 이미 저장한 은퇴 화면까지 끊기지 않게 한다.
    if (!(error instanceof TypeError)) throw error;
    return { name: SURNAMES[0]! + GIVEN[0]!, number: 10 };
  }
}

/** T-11-605 비워 둔 이름 · 등번호를 후보를 보기 전에 채운다. 시작할 때 몰래 정하지 않고, 후보 화면에서 정해진 값을 보여 준다. */
export function fillDraftIdentity(C: Pick<DraftCharacter, 'name' | 'number'>): void {
  if (!C.name.trim()) C.name = randomName();
  if (!C.number) C.number = randomNumber();
}

/** T-10-005 은퇴 선수 상세 화면에 띄울 대상. 내 선수(로컬 ft_hof)면 `own`이 있고 이름 공개를 바꿀 수 있다. */
export interface LegendView {
  name: string;
  number: number | null;
  pos: Pos;
  /** T-10-091 세부 포지션 — 있으면 시즌 1 선수라 레전드 등급을 시즌 1 기준으로 가른다(T-11-018). */
  dpos: string | null | undefined;
  /** 국적 코드. 남긴 국적이 없는 옛 로컬 기록은 undefined — 국기를 그리지 않는다. */
  nation?: string | undefined;
  age: number;
  lastClub: string;
  /** T-10-066. 옛 기록에는 없다 — 엠블럼은 이름으로 찾는다. */
  lastClubId?: string | null | undefined;
  /** T-11-122 도트 선수 얼굴을 정하는 커리어 ID. 옛 로컬 기록처럼 ID가 없으면 null(그리지 않는다).
   * 모습(retiredAvatarSpec)은 화면에서 만든다 — 여기서 만들면 그림 모듈이 첫 화면 번들에 들어간다. */
  avatarId?: string | null | undefined;
  /** T-11-191 도트 선수 꾸미기 코드(game look.ts lookCode). 꾸미지 않았으면 없다. */
  avatarLook?: string | null | undefined;
  /** Local archive or server-confirmed owner; shared/public views remain read-only. */
  canEditLook?: boolean;
  score: number;
  peak: number;
  /** 시즌별 상세. 옛 기록(스냅샷 없음)은 null — 요약만 보여 준다. */
  d: LegendSource | null;
  totals: {
    apps: number;
    goals: number;
    assists: number;
    trophies: number;
    awards: number;
    caps: number;
    ballon: number;
  };
  own: HofEntry | null;
  /** T-10-069 공유 링크를 걸 커리어 id — 내 선수(이 기기·계정 기록) 중 명예의 전당에 오른 기록만. 아래 공유 바(ShareBar)를 띄운다. */
  shareId: string | null;
  /** 남의 공개 이름이면 이름 신고(앱스토어 UGC 정책)에 쓸 커리어 id. 내 선수·익명이면 null. */
  reportId: string | null;
  /** T-10-026 대표 칭호 id. */
  title: string | null;
  /** 은퇴 시점의 기록된 잠재력(반올림한 truePot). 값이 없는 옛 기록에는 표시하지 않는다. */
  pot?: { real: string; value: number } | undefined;
  /** T-11-141 이 기기에서 은퇴한 커리어만: 잠재력이 바뀐 과정과 시드·밸런스 버전. */
  flow?: PotentialFlow | undefined;
  /** T-10-076 영구결번 심사 결과. null = 자격 없음, undefined = 아직 모름(업로드 전·옛 기록). */
  rn?: RetiredNumberResult | null | undefined;
  /** Server-verified public retirement honor, even when the selected title differs. */
  wallOfHonor?: boolean | undefined;
  /** T-11-297 이 선수를 키운 구단주(서버 명예의 전당 기록만). 내 선수·익명·구단주 정보 없음은 null. */
  raiser?: HofRaiser | null | undefined;
  /** T-11-297 최고 시점 대표 능력치 6개. 서버 상세·이 기기의 기록에서 읽고, 없는 옛 기록은 null. */
  attrs?: Record<AttrKey, number> | null | undefined;
}

export interface AppState {
  G: GameState | null;
  screen: Screen;
  playersSeason: number | null;
  playersView: 'records' | 'manage';
  tab: Tab;
  lastRetired: HofEntry | null;
  legend: LegendView | null;
  C: DraftCharacter;
  createStep: CreateStep;
  /** T-10-002. 선수 생성 후보 카드 3장(같은 능력치 총합, 다른 분포) — 생성 화면을 벗어나면 null. */
  candidates: Candidate[] | null;
  candidatesOpen: boolean[];
  candidatePick: number | null;
  candidatePotentialOpen: boolean;
  /** T-10-011. 소식 화면에서 마지막으로 본 게시판. */
  board: BoardKey;
  /** 소식 화면에서 펼친 글(없으면 목록). 홈의 소식 섹션에서 누른 글을 바로 열 때도, 뒤로 가기로 되살릴 때도 쓴다. */
  boardOpenId: string | null;
  /** T-10-113 소식 화면에서 하단 '소식'을 다시 누른 횟수 — 바뀌면 글 상세를 닫고 목록으로 간다. */
  boardTop: number;
  /** T-10-013. 진행 중 커리어가 다른 계정 소유라 서버가 거절한 시즌 업로드(홈에서 처리를 고른다). */
  ownerConflict: OutboxItem[] | null;
  /** 기록실 화면의 탭(명예의 전당·영구결번)·페이지(1부터)·순위 유형. 선수 상세에서 돌아와도 그대로다. */
  hof: HofView;
  /** T-11-971 감독 엔딩 크레딧이 보여 줄 감독. */
  managerCredits: ManagerCredits | null;
  /** 선수 상세의 '← 이전으로'가 돌아갈 화면. */
  legendBack: 'home' | 'hof' | 'owner' | 'players';
  /** T-10-130 구단주 팀 안의 화면 — 뒤로 가기 기록에 남도록 appState에 둔다(history.svelte.ts). */
  teamView: TeamView;
  /** T-10-029. 공유 링크(/career/:id)로 들어온 은퇴 선수 id — 보기 전용 화면(SharedCareer)이 읽는다. */
  sharedCareer: string | null;
  /** T-10-024. 방금 끝난 구간 리포트(시즌 탭 맨 위). 저장하지 않는다 — 새로고침하면 사라진다. */
  report: PhaseReport | null;
  /** T-11-034 업적 탭에서 아직 보지 않은 새 업적 수 — 하단 '구단주'·내 팀 '업적' 탭의 점(achNudge.ts). */
  achNew: number;
  /** T-11-128 끝난 시즌 결산이 나왔는데 이 기기에서 아직 안 열어 봤는가 — 하단 '구단주' 탭의 점(recapUnseen). */
  recapNew: boolean;
  /** Local navigation state for the unified archive (not a career save). */
  honorsView: 'records' | 'titles';
  honorsSeason: number | null;
  /** T-11-618 남의 명예관을 볼 때 그 구단주의 팀 id. null이면 내 명예관. */
  honorsVisit: string | null;
  /** T-11-142 받은 친구 신청 수 — 하단 '구단주'·내 팀 '경기' 탭·'친구' 버튼의 점(friendPending). */
  friendReq: number;
  /** T-11-944 길드 채팅 안 읽음 수 — 구단주 화면 길드 칸 · 길드 채팅 탭의 배지(friendPending과 같은 조회). */
  guildChat: number;
}

/** 기기·브라우저 언어 태그(웹 navigator.languages, 앱은 Intl). 읽을 수 없으면 빈 목록. */
/** 선수 생성 국적 기본값 — 접속한 기기의 언어 지역을 따른다(T-11-140, ja-JP → 일본). */
const deviceNation = () => nationFromLocales(deviceLocales());

/** 앱을 열 때의 상태. */
export const initialAppState = (): AppState => ({
  G: null,
  screen: 'home',
  tab: 'season',
  lastRetired: null,
  legend: null,
  C: {
    ...draftIdentity(),
    pos: 'FW',
    dpos: null,
    foot: '오른발',
    focus: defaultFocus('FW'),
    trait: 'late',
    nation: deviceNation(),
    height: null,
    weight: null,
    look: {},
  },
  createStep: 'pos',
  candidates: null,
  candidatesOpen: [],
  candidatePick: null,
  candidatePotentialOpen: false,
  board: 'notice',
  boardOpenId: null,
  boardTop: 0,
  ownerConflict: null,
  hof: hofStart(),
  managerCredits: null,
  legendBack: 'home',
  playersSeason: null,
  playersView: 'records',
  teamView: 'team',
  sharedCareer: null,
  report: null,
  achNew: 0,
  recapNew: false,
  honorsView: 'records',
  honorsSeason: null,
  honorsVisit: null,
  friendReq: 0,
  guildChat: 0,
});
