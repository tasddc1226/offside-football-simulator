/**
 * T-11-792 로그인 · 이번 시즌 팀 저장 · 첫 커리어 따라가기 안내 계측 계약(웹 · 앱 공용). 이벤트 이름과 값의 허용 목록을 한곳에 둔다.
 * 사용자 ID · 닉네임 · 팀 이름 · 서버 문자열 원문은 싣지 않는다. 목록 밖 값은 other로 접거나 이벤트를 버린다.
 *
 * - login_attempt: 로그인 버튼을 누른 한 번의 시도. outcome=start(누름)로 시작해 cancel(사용자가 닫음) · fail(reason 코드) ·
 *   linked(지금 프로필에 연결) · switched(기존 계정으로 전환) 중 하나로 끝난다. place는 버튼이 있던 곳이다.
 *   웹은 로그인하러 페이지를 떠났다 돌아오므로 끝 이벤트의 place를 탭 저장소에 적어 둔 값으로 읽는다(없으면 other).
 * - team_create_view: 팀이 아직 없는 구단주가 이번 시즌 팀 화면을 받았을 때(실행마다 한 번). players는 넣을 수 있는 선수 수 구간.
 * - team_create_done: 이번 시즌 팀이 없던 상태에서 저장 성공. starters는 채운 선발 자리 수 구간.
 *   서버는 시즌마다 새 팀을 만들게 하므로 team_create_view · team_create_done은 신규 구단주만이 아니라 시즌이 바뀐 뒤의
 *   기존 구단주도 다시 잡힌다(생애 첫 팀이 아니다). 응답에 지난 시즌 팀 유무가 없어 둘을 가르지 않는다.
 * - team_save_fail: 팀 저장이 실패함. reason은 서버 거절 사유 코드의 허용 목록이고, 요청이 서버에 닿지 않았거나 응답을 읽지
 *   못했으면 network다. mode는 이번 시즌 팀이 없던 때의 저장(create)인지 그 밖(edit: 고치기 · 지난 시즌 · 프리시즌 팀)인지.
 *   T-11-796 create · team_create_done은 team_create_view와 같은 조건(보고 있는 시즌이 이번 시즌)일 때만이다.
 * - rank_group_view: T-11-864a 팀 랭킹의 구간 · 루키 탭을 고름(group = rookie · ovr0 · ovr90 · ovr95 · ovr100, 실행마다 탭별 한 번).
 *   group_rank_click: 홈 · 팀 화면의 '구간 n위' 줄을 눌러 랭킹을 엶(group = 연 탭, place = home · team).
 * - T-11-864b team_create_done의 signup_days(가입부터 지난 날 구간, 계정을 모르면 없음) · first_team(1 = 지난 시즌 팀도 없던 생애 첫 팀,
 *   0 = 그 밖, 모르면 없음)로 '가입 7일 안 팀 생성률'과 첫 팀 구단주의 D7(GA4 코호트: first_team=1 뒤 재방문)을 본다.
 * - rank_match_start: T-11-864b 랭크 경기를 걸어 시작함(ovr_group = 내 팀 OVR 구간 ovr0 · ovr90 · ovr95 · ovr100). OVR 90 미만 팀의
 *   랭크 경기 수를 본다.
 * - onboard_view · onboard_click · onboard_close · onboard_done: T-11-864b 가입 3일 안 홈 '오늘 할 3가지' 카드가 보임(실행마다 한 번,
 *   done_n = 끝낸 단계 수) · 다음 단계 버튼(step) · 닫기(done_n) · 3단계를 다 끝낸 카드가 보임(실행마다 한 번).
 * - tutorial_step · tutorial_skip · tutorial_done: 따라가기 안내의 단계가 실제로 보임(실행마다 단계별 한 번) · 건너뛰기 ·
 *   마지막 단계의 완료. 설정의 다시 보기로 연 안내는 보내지 않는다(부르는 쪽이 tutorial.coachReplaying으로 거른다).
 * - T-11-860f guild_view · guild_join · guild_create · guild_leave · guild_chat_send · guild_mission_claim: 길드 화면 열기(실행마다
 *   한 번) · 가입(state joined) · 만들기 · 나가기 · 채팅 보내기 · 지난주 보상 받기. guild_exposure: 길드 추천 카드 실험에 든
 *   구단주(실행마다 한 번, group a · b, exp_id). guild_promo_click · guild_promo_dismiss: A군 카드 누름 · 닫음.
 * - T-11-950 guild_welcome_view · guild_welcome_click · guild_welcome_dismiss: 새 구단주 신규 환영 길드 추천 카드 노출(홈에
 *   카드가 뜰 때마다) · 누름 · 닫음(밸런스 guildWelcome). guild 행동 목록에 둔다.
 * - T-11-981 guildWelcome 2(추천 길드 한 곳 + 바로 가입): guild_welcome_view는 기기에서 하루 한 번만, guild_welcome_click은
 *   '다른 길드 보기'를 누름, guild_welcome_join은 카드에서 바로 가입 성공(guild_join도 함께 보낸다), guild_welcome_join_fail은
 *   가입 실패(reason = 허용 목록으로 접은 사유).
 * - T-11-970 오늘의 커리어: daily_tile_view(홈 칸이 보임, 실행마다 한 번. 웹은 절반 넘게
 *   화면에 들어왔을 때, 앱은 칸이 그려질 때) · daily_tile_press(칸을 누름) · daily_intro_view(소개 화면,
 *   실행마다 한 번) · daily_start(도전권을 새로 받아 시작) · daily_resume(이어 하기) · daily_finish(은퇴까지 끝냄). 칸 이벤트의
 *   daily_state는 그때 이 기기의 오늘 판 상태(none · playing · done)다.
 * - T-11-987 recap_view_{auto|pick}_s{시즌} · recap_end_{auto|pick}_s{시즌}: 명예관 '기록' 칸의 시즌 결산. view는 결산 기록이 화면에
 *   실제로 보임, end는 맨 아래 공유 버튼까지 닿음이다. auto는 화면이 고른 시즌이 저절로 펼쳐진 것, pick은 시즌 버튼을 눌러 연
 *   것이다(결산이 혼자 뜨는 창은 없고, 둘 다 명예관에 들어와 기록 칸을 연 뒤다). 명예관을 한 번 여는 동안 시즌 · 단계마다 한 번
 *   (ownerArchive.seen). 맞춤 측정기준 없이 보이게 값을 이름에 싣는다.
 * - T-11-1005 recap_story_{행동}_s{시즌}: 이야기로 보는 결산(storyActions.ts의 허용 목록). page_{장}은 1초 넘게 본 장, end는 마지막 장,
 *   quiz_{right|wrong|skip}은 첫 답, card_{카드} · from_{카드}는 고른 카드 · 보던 장에서 연 카드, shared_ · saved_{카드}는 공유 · 저장을
 *   마친 카드, react_{fun|soso|bad}는 마지막 장의 답이다. 이야기를 한 번 여는 동안 행동마다 한 번이고 이름 · 기록 값은 싣지 않는다.
 */
import { TEAM_RANK_GROUPS, type TeamRankGroup } from '@offside/contracts/owner-team';
import { STORY_ACTIONS } from './storyActions.js';
import { COACH_STEPS, type CoachId } from './tutorial.js';

/** T-11-864b 첫 3일 안내 단계와 카드 행동. */
export const ONBOARD_STEPS = ['retire', 'team', 'ranked'] as const;
export type OnboardStep = (typeof ONBOARD_STEPS)[number];
export type OnboardAction = 'view' | 'click' | 'close' | 'done';

export const LOGIN_EVENT = 'login_attempt';
/** 로그인 버튼이 있는 곳. retire = 은퇴 화면의 선수 지키기 카드, packs = 앱 상품 묶음, other = 웹에서 돌아왔는데 곳을 모름. */
export const LOGIN_PLACES = [
  'owner',
  'settings',
  'home',
  'retire',
  'chat',
  'board',
  'team_comments',
  'league',
  'cup',
  'market',
  'shop',
  'packs',
  'manager',
  'team',
  'rename',
  'guild',
  // T-11-898 은퇴 화면 첫 카드 '이 선수로 내 팀 만들기'.
  'retire_team',
  'other',
] as const;
export type LoginPlace = (typeof LOGIN_PLACES)[number];
export type LoginProvider = 'google' | 'apple';
export type LoginOutcome = 'start' | 'cancel' | 'fail' | 'linked' | 'switched';
/**
 * 실패 사유. 서버가 돌려보낸 코드(session · rate_limited · unavailable · exchange · state)와 클라이언트 단계
 * (offline 세션 · 프로필을 못 받음, start 시작 요청 실패, provider 로그인 창 오류, token 신원 토큰 없음, finish 토큰 교환 실패,
 * inapp 인앱 브라우저라 막음)다. 그 밖은 other.
 */
export const LOGIN_REASONS = [
  'session',
  'rate_limited',
  'unavailable',
  'exchange',
  'state',
  'offline',
  'start',
  'provider',
  'token',
  'finish',
  'inapp',
  'other',
] as const;
export type LoginReason = (typeof LOGIN_REASONS)[number];

/**
 * 팀 저장 실패 사유. 서버 거절(details.reason)은 코드 그대로, CUP_로 시작하는 컵 검사 사유는 CUP 하나로 묶는다.
 * T-11-796 network는 서버 거절이 아니라 요청이 닿지 않았거나(연결 끊김 · 시간 초과) 응답을 읽지 못한 경우다.
 * 목록은 팀 저장(PUT /v1/owner-team)이 실제로 내는 사유다(apps/api team/saveOwnerTeam · competitionLineup). T-11-792의 목록에 있던
 * SEASON_NOT_OPEN은 조회(?season=)에서만 나오는 값이라 뺐고, 저장이 내는 SEASON_CLOSED(휴식기 · 지난 시즌) ·
 * COACH_NOT_ELIGIBLE(감독 칸) · LEAGUE_LINEUP_LOCKED(리그 경기 앞뒤 명단 잠금)를 넣었다.
 */
export const TEAM_FAIL_REASONS = [
  'RESERVED_NAME',
  'BLOCKED_WORD',
  'DUPLICATE_PLAYER',
  'PLAYER_NOT_ELIGIBLE',
  'COACH_NOT_ELIGIBLE',
  'SEASON_CLOSED',
  'LEAGUE_LINEUP_LOCKED',
  'CUP',
  'network',
  'other',
] as const;
export type TeamFailReason = (typeof TEAM_FAIL_REASONS)[number];
/** 서버 답을 받지 못한 실패의 클라이언트 코드(api/transport의 failure 코드). */
const NO_ANSWER_CODES: readonly unknown[] = ['NETWORK_ERROR', 'INVALID_RESPONSE'];

const wingerActions = [
  'trial_start',
  'control_start',
  'direction',
  'opportunity',
  'redraw',
  'trial_move',
  'skip',
  // T-11-889 시트를 바깥 탭 · 뒤로 가기로 닫아 건너뛴 것(건너뛰기 버튼과 구분).
  'dismiss',
  'drill',
  'keep',
  'trial_finish',
  'control_finish',
] as const;
export type WingerAction = (typeof wingerActions)[number];

const impactActions = [
  'create_pos',
  'create_focus',
  'create_trait',
  'create_info',
  'create_candidates',
  'create_start',
  'goal_offer',
  'goal_pick',
  'academy_offer',
  'academy_pick',
  'goal_view',
  'goal_met',
  'goal_checked',
  'goal_enroll_pick',
  'goal_enroll_skip',
] as const;
export type ImpactAction = (typeof impactActions)[number];
export function impactOnce(send: (e: FunnelEvent) => void) {
  const seen = new Set<ImpactAction>();
  const record = (action: ImpactAction) => {
    if (seen.has(action)) return;
    seen.add(action);
    send({ kind: 'impact', action });
  };
  return Object.assign(record, {
    started(matches: boolean) {
      record('create_start');
      if (seen.has('goal_offer'))
        record(matches && seen.has('goal_pick') ? 'goal_enroll_pick' : 'goal_enroll_skip');
    },
  });
}
export type RecapAction = 'view' | 'end';
export type RecapVia = 'auto' | 'pick';
export type FunnelEvent =
  | { kind: 'recap'; action: RecapAction; via: RecapVia; season: number }
  | { kind: 'story'; action: string; season: number }
  | { kind: 'impact'; action: ImpactAction }
  | { kind: 'winger'; action: WingerAction }
  | {
      kind: 'login';
      outcome: LoginOutcome;
      place: LoginPlace;
      provider: LoginProvider;
      /** fail일 때만 쓴다. 서버 reason 원문을 넘겨도 허용 목록으로 접는다. */
      reason?: unknown;
    }
  | { kind: 'team_view'; players: number }
  | {
      kind: 'team_done';
      starters: number;
      /** T-11-864b 가입부터 지난 날(계정 createdAt 기준). 모르면 없다. */
      signupDays?: number;
      /** T-11-864b 지난 시즌 팀도 없던 생애 첫 팀인가. 모르면 없다. */
      firstTeam?: boolean;
    }
  | { kind: 'rank_match'; ovr: number }
  | { kind: 'onboard'; action: OnboardAction; step?: OnboardStep; doneN?: number }
  | { kind: 'team_fail'; reason: unknown; created: boolean }
  | { kind: 'tutorial'; action: 'step' | 'skip' | 'done'; step: CoachId }
  | { kind: 'rank_group'; group: TeamRankGroup; from: 'tab' | 'home' | 'team' }
  | { kind: 'guild'; action: GuildAction }
  | { kind: 'daily'; action: 'tile_view' | 'tile_press'; state: DailyTileState }
  | { kind: 'daily'; action: DailyAction }
  | { kind: 'guild_exposure'; group: 'a' | 'b' }
  | { kind: 'guild_promo'; action: 'click' | 'dismiss' }
  /** T-11-981 신규 환영 카드 바로 가입 실패. reason은 서버 사유(없으면 실패 코드) 원문을 넘겨도 허용 목록으로 접는다. */
  | { kind: 'guild_welcome_fail'; reason: unknown };

/** T-11-970 오늘의 커리어 홈 칸이 보일 때 이 기기의 오늘 판 상태와, 칸 밖 단계. */
const DAILY_TILE_STATES = ['none', 'playing', 'done'] as const;
export type DailyTileState = (typeof DAILY_TILE_STATES)[number];
const DAILY_ACTIONS = [
  'intro_view',
  'start',
  'resume',
  'finish',
  'phase_one',
  'season_one',
  'season_five',
  'submitted',
  'submit_failed',
  'submit_late',
] as const;
export type DailyAction = (typeof DAILY_ACTIONS)[number];

/** T-11-860f 길드 추천 카드 실험 이름(guildPromo.ts가 다시 내보낸다). 첫 화면 번들에 배정 코드가 실리지 않게 여기 둔다. */
export const GUILD_PROMO_ID = 'guild_promo_v1';
export const GUILD_ACTIONS = [
  'view',
  'join',
  'create',
  'leave',
  'chat_send',
  'mission_claim',
  // T-11-950 신규 환영 길드 추천 카드 노출 · 누름 · 닫음.
  'welcome_view',
  'welcome_click',
  'welcome_dismiss',
  // T-11-981 카드에서 바로 가입 성공.
  'welcome_join',
] as const;
export type GuildAction = (typeof GUILD_ACTIONS)[number];

/**
 * T-11-981 신규 환영 카드의 바로 가입 실패 사유. 서버 거절 코드를 짧은 이름으로 접는다. applied는 그사이 길드가 승인제로 바뀌어
 * 가입 대신 신청이 들어간 경우, network는 서버 답을 받지 못한 경우다.
 */
export const GUILD_WELCOME_FAIL_REASONS = [
  'full',
  'cooldown',
  'banned',
  'joined',
  'login',
  'closed',
  'gone',
  'invite',
  'applied',
  'network',
  'other',
] as const;
export type GuildWelcomeFailReason = (typeof GUILD_WELCOME_FAIL_REASONS)[number];
const GUILD_WELCOME_FAIL_CODES: Record<string, GuildWelcomeFailReason> = {
  GUILD_FULL: 'full',
  GUILD_COOLDOWN: 'cooldown',
  GUILD_BANNED: 'banned',
  GUILD_JOINED: 'joined',
  GOOGLE_LOGIN_REQUIRED: 'login',
  GUILD_CLOSED: 'closed',
  GUILD_NOT_FOUND: 'gone',
  GUILD_INVITE_ONLY: 'invite',
  applied: 'applied',
};

const OUTCOMES: readonly unknown[] = ['start', 'cancel', 'fail', 'linked', 'switched'];
const fold = <T extends string>(list: readonly T[], raw: unknown): T =>
  (list as readonly unknown[]).includes(raw) ? (raw as T) : ('other' as T);

/** 서버 · 클라이언트 실패 사유를 허용 목록으로 접는다. */
export const loginReason = (raw: unknown): LoginReason => fold(LOGIN_REASONS, raw);
export const teamFailReason = (raw: unknown): TeamFailReason =>
  NO_ANSWER_CODES.includes(raw)
    ? 'network'
    : typeof raw === 'string' && raw.startsWith('CUP_')
      ? 'CUP'
      : fold(TEAM_FAIL_REASONS, raw);

export const guildWelcomeFailReason = (raw: unknown): GuildWelcomeFailReason =>
  NO_ANSWER_CODES.includes(raw)
    ? 'network'
    : ((typeof raw === 'string' && Object.hasOwn(GUILD_WELCOME_FAIL_CODES, raw)
        ? GUILD_WELCOME_FAIL_CODES[raw]
        : undefined) ?? 'other');

/** 다시 눌러 볼 만한 실패인가(연결 문제 · 모르는 오류). 그 밖의 사유는 다시 눌러도 같아서 버튼을 잠근다. */
export const guildWelcomeRetryable = (raw: unknown): boolean => {
  const reason = guildWelcomeFailReason(raw);
  return reason === 'network' || reason === 'other';
};

/** 넣을 수 있는 은퇴 선수 수 구간. */
export const playersBucket = (n: number): string =>
  !(n > 0) ? '0' : n < 5 ? '1_4' : n < 11 ? '5_10' : '11_plus';
/** 채운 선발 자리 수 구간. */
export const startersBucket = (n: number): string =>
  !(n > 0) ? '0' : n < 6 ? '1_5' : n < 11 ? '6_10' : '11';

/** T-11-864b 가입부터 지난 날 구간. */
export const signupDaysBucket = (d: number): string =>
  !(d >= 0)
    ? 'other'
    : d < 1
      ? '0'
      : d < 2
        ? '1'
        : d < 4
          ? '2_3'
          : d < 8
            ? '4_7'
            : d < 31
              ? '8_30'
              : '31_plus';
/**
 * T-11-864b team_done에 붙일 가입 경과 · 생애 첫 팀. lastTeamName은 팀 화면 응답 값(null = 팀을 만든 적 없음, undefined = 옛 응답),
 * createdAt은 계정(프로필) 만든 시각이다. 모르는 값은 싣지 않는다.
 */
export function teamDoneContext(
  lastTeamName: string | null | undefined,
  createdAt: string | null | undefined,
  now = Date.now(),
): { signupDays?: number; firstTeam?: boolean } {
  const t = createdAt ? Date.parse(createdAt) : NaN;
  return {
    ...(Number.isFinite(t) ? { signupDays: Math.floor((now - t) / 86_400_000) } : {}),
    ...(lastTeamName === undefined ? {} : { firstTeam: lastTeamName === null }),
  };
}
/** T-11-864b 팀 OVR 구간(팀 랭킹 구간 탭과 같은 경계: 90 · 95 · 100). */
export const ovrGroupBucket = (ovr: number): string =>
  !(ovr >= 0)
    ? 'other'
    : ovr >= 100
      ? 'ovr100'
      : ovr >= 95
        ? 'ovr95'
        : ovr >= 90
          ? 'ovr90'
          : 'ovr0';

/**
 * 보낼 이벤트 이름과 매개변수. 허용 목록 밖이면 null(보내지 않는다).
 * once가 있으면 보내는 쪽이 실행마다 그 키로 한 번만 보낸다.
 */
export function funnelParams(
  e: FunnelEvent,
): { name: string; params: Record<string, string>; once?: string } | null {
  switch (e.kind) {
    case 'recap':
      if (e.action !== 'view' && e.action !== 'end') return null;
      if (e.via !== 'auto' && e.via !== 'pick') return null;
      if (!Number.isInteger(e.season) || e.season < 0 || e.season > 99) return null;
      return { name: `recap_${e.action}_${e.via}_s${e.season}`, params: {} };
    case 'story':
      if (!STORY_ACTIONS.has(e.action)) return null;
      if (!Number.isInteger(e.season) || e.season < 0 || e.season > 99) return null;
      return { name: `recap_story_${e.action}_s${e.season}`, params: {} };
    case 'impact':
      return impactActions.includes(e.action) ? { name: 'impact_' + e.action, params: {} } : null;
    case 'winger':
      return wingerActions.includes(e.action)
        ? { name: 'winger_' + e.action, params: { exp_id: 'winger_v1' } }
        : null;
    case 'login': {
      if (!(LOGIN_PLACES as readonly unknown[]).includes(e.place)) return null;
      if (e.provider !== 'google' && e.provider !== 'apple') return null;
      if (!OUTCOMES.includes(e.outcome)) return null;
      return {
        name: LOGIN_EVENT,
        params: {
          place: e.place,
          provider: e.provider,
          outcome: e.outcome,
          ...(e.outcome === 'fail' ? { reason: loginReason(e.reason) } : {}),
        },
      };
    }
    case 'team_view':
      return {
        name: 'team_create_view',
        params: { players: playersBucket(e.players) },
        once: 'team_view',
      };
    case 'team_done':
      return {
        name: 'team_create_done',
        params: {
          starters: startersBucket(e.starters),
          ...(e.signupDays === undefined ? {} : { signup_days: signupDaysBucket(e.signupDays) }),
          ...(e.firstTeam === undefined ? {} : { first_team: e.firstTeam ? '1' : '0' }),
        },
      };
    case 'rank_match':
      return { name: 'rank_match_start', params: { ovr_group: ovrGroupBucket(e.ovr) } };
    case 'onboard': {
      const done = { done_n: String(Math.max(0, Math.min(3, Math.floor(e.doneN ?? 0)))) };
      if (e.action === 'view') return { name: 'onboard_view', params: done, once: 'onboard_view' };
      if (e.action === 'done') return { name: 'onboard_done', params: {}, once: 'onboard_done' };
      if (e.action === 'close') return { name: 'onboard_close', params: done };
      if (e.action === 'click' && (ONBOARD_STEPS as readonly unknown[]).includes(e.step))
        return { name: 'onboard_click', params: { step: e.step! } };
      return null;
    }
    case 'team_fail':
      return {
        name: 'team_save_fail',
        params: { reason: teamFailReason(e.reason), mode: e.created ? 'create' : 'edit' },
      };
    case 'rank_group':
      if (!(TEAM_RANK_GROUPS as readonly unknown[]).includes(e.group)) return null;
      return e.from !== 'tab'
        ? { name: 'group_rank_click', params: { group: e.group, place: e.from } }
        : {
            name: 'rank_group_view',
            params: { group: e.group },
            once: 'rank_group:' + e.group,
          };
    case 'tutorial': {
      if (!COACH_STEPS.some((s) => s.id === e.step)) return null;
      if (e.action !== 'step' && e.action !== 'skip' && e.action !== 'done') return null;
      return {
        name: 'tutorial_' + e.action,
        params: { step: e.step },
        ...(e.action === 'step' ? { once: 'tutorial:' + e.step } : {}),
      };
    }
    case 'guild':
      if (!(GUILD_ACTIONS as readonly unknown[]).includes(e.action)) return null;
      return {
        name: 'guild_' + e.action,
        params: {},
        ...(e.action === 'view' ? { once: 'guild:view' } : {}),
      };
    case 'daily':
      if (e.action === 'tile_view' || e.action === 'tile_press')
        return DAILY_TILE_STATES.includes(e.state)
          ? {
              name: 'daily_' + e.action,
              params: { daily_state: e.state },
              ...(e.action === 'tile_view' ? { once: 'daily:tile' } : {}),
            }
          : null;
      if (!DAILY_ACTIONS.includes(e.action)) return null;
      return {
        name: 'daily_' + e.action,
        params: {},
        ...(e.action === 'intro_view' ? { once: 'daily:intro' } : {}),
      };
    case 'guild_exposure':
      if (e.group !== 'a' && e.group !== 'b') return null;
      return {
        name: 'guild_exposure',
        params: { exp_id: GUILD_PROMO_ID, group: e.group },
        once: 'guild:exposure',
      };
    case 'guild_promo':
      if (e.action !== 'click' && e.action !== 'dismiss') return null;
      return { name: 'guild_promo_' + e.action, params: { exp_id: GUILD_PROMO_ID } };
    case 'guild_welcome_fail':
      return {
        name: 'guild_welcome_join_fail',
        params: { reason: guildWelcomeFailReason(e.reason) },
      };
    default:
      return null;
  }
}
