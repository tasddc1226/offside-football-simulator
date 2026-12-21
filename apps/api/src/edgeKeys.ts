import { dailyDayOf } from '@offside/contracts/daily-challenge';
import { SERVICE_SEASONS } from '@offside/contracts/service-seasons';
import { BOARD_KEYS, BOARD_PAGE_LIMIT } from '@offside/contracts/board-limits';

// T-10-047. 엣지에 담는 공개 조회의 경로(= 캐시 키)와, 쓰기가 낡게 만드는 키를 한곳에 둔다.
// 새 조회를 엣지에 담으면 EDGE에 키를 더하고, 그 데이터를 바꾸는 쓰기를 STALE에 적는다. 와일드카드 퍼지는
// 없다 — 지울 키를 정확히 알 수 없는 조회(명예의 전당 목록처럼 쿼리가 여러 가지)는 TTL로만 새로 읽는다.

export const EDGE = {
  cupHome: '/v1/cups/home',
  /** T-11-618 남의 명예관(기록 배지 · 받은 칭호). 팀마다 하나, 버튼을 누를 때만 찬다. TTL로만 새로 읽는다. */
  ownerHall: (teamId: string) => `/v1/owners/by-team/${teamId}/hall`,
  cupCurrent: '/v1/cups/current',
  /** T-11-418 오프사이드 리그(일정 · 신청 수). TTL로만 새로 읽는다. */
  leagueCurrent: '/v1/leagues/current',
  /** T-11-418b 리그 하나(순위표 · 경기). 부 · 리그 번호는 배치 결과 안에서만 받는다. TTL로만 새로 읽는다. */
  /** T-11-652 오프사이드 데일리(끝난 라운드 신문). 끝난 라운드는 바뀌지 않아 TTL로만 새로 읽는다. */
  leagueNews: (season: number, round: number) => `/v1/leagues/${season}/news/${round}`,
  /** T-11-652 빅매치 예측 수. 예측을 바꾸면 지운다. */
  leaguePredictions: (season: number, matchId: string) =>
    `/v1/leagues/${season}/matches/${matchId}/predictions`,
  leagueTable: (season: number, tier: number, league: number) =>
    `/v1/leagues/${season}/tables/${tier}/${league}`,
  /** T-11-410 구간 대회 한 개(회차마다 3개). */
  cupById: (id: string) => `/v1/cups/${id}`,
  balance: '/v1/balance',
  /** T-11-865 오늘의 커리어(그날 챌린지 · 참여 인원). 날짜마다 키가 바뀐다. 밸런스를 활성화하면 지운다. */
  dailyToday: (day: string) => `/v1/daily/today?day=${day}`,
  dailyBoard: (day: string) => `/v1/daily/${day}/board`,
  /** T-11-758 강화 실제 결과(표시 확률별 성공 수). 하루에 몇 번만 새로 집계하고 TTL로만 새로 읽는다. */
  enhanceStats: '/v1/card-enhance/stats',
  /** T-11-141 공개 밸런스 이력. */
  balanceHistory: '/v1/balance/history',
  adminStats: '/v1/admin/stats',
  /** T-11-494 무거운 운영 도구 집계. 관리자 확인 뒤에만 읽고, 여러 번 누르거나 새로고침해도 1분 안에는 D1에 다시 가지 않는다. */
  adminFunds: '/v1/admin/funds',
  adminAutomation: (hours: number) => `/v1/admin/automation?hours=${hours}`,
  /** T-11-693 기본 보기(첫 쪽 · 거르기 없음)만 기간별로 1분 동안 다시 쓴다. */
  adminPushPerformance: (days: string) => `/v1/admin/push-performance?days=${days}`,
  /** T-11-029 서버 최초 기록·서버 기록은 시즌마다 따로다(시즌 id를 푼 경로). */
  firsts: (season: number) => `/v1/firsts?season=${season}`,
  /** T-11-029 영구결번은 시즌마다 따로다(시즌 id를 푼 경로). */
  rnOwners: '/internal/rn-owners-v1',
  retiredNumbers: (season: number) => `/v1/retired-numbers?season=${season}`,
  /** T-11-101 벽 첫 화면(구단별 수·최근 결번), 한 구단, 최신순 페이지. */
  retiredNumbersSummary: (season: number) => `/v1/retired-numbers/summary?season=${season}`,
  retiredNumbersClub: (season: number, clubId: string) =>
    `/v1/retired-numbers?season=${season}&club=${clubId}`,
  retiredNumbersPage: (season: number, before: number) =>
    `/v1/retired-numbers?season=${season}&before=${before}`,
  live: '/v1/live',
  /** T-11-321 서버 상태 화면. TTL로만 새로 읽는다. */
  serverStatus: '/v1/status',
  /** T-10-122 홈 전광판(이적·최초 기록). TTL로만 새로 읽는다. */
  ticker: '/v1/ticker',
  /** 시즌 진행 게이지(홈). TTL로만 새로 읽는다. */
  seasonGauge: '/v1/season/gauge',
  hofDetail: (careerId: string) => `/v1/hof/${careerId}`,
  /** T-11-463 시즌 BEST 11(시즌 id를 푼 경로). 자리 주인이 바뀌면 지운다. */
  /** T-11-825 원정 투어 주간 순위(주마다 하나). 이긴 경기가 마감되면 지운다. */
  tourRanking: (week: string) => `/v1/tour/ranking?week=${week}`,
  /** T-11-860 길드 목록 첫 쪽(언어 · 신규 환영별, 키 10개). 가입 · 탈퇴로 지우지 않고 TTL로만 새로 읽는다. */
  guildList: (lang: string | null, welcome: boolean) =>
    `/v1/guilds?lang=${lang ?? ''}&welcome=${welcome ? 1 : 0}`,
  /** T-11-860 공개 길드 페이지. 길드원 · 역할 · 이름이 바뀌면 지운다. */
  guild: (id: string) => `/v1/guilds/${id}`,
  /** T-11-928 지난주 길드 순위(키 하나). 마감 cron이 정산을 끝내면 지운다. */
  guildRanking: '/v1/guilds/ranking',
  best11: (season: number) => `/v1/best11?season=${season}`,
  hofList: (
    limit: number,
    page: number,
    sort: string,
    season?: number,
    q?: string,
    pos?: string,
    dpos?: string,
  ) =>
    `/v1/hof?limit=${limit}&page=${page}&sort=${sort}${season !== undefined ? `&season=${season}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}${pos ? `&pos=${pos}` : ''}${dpos ? `&dpos=${dpos}` : ''}`,
  /** T-11-723 오늘의 랭킹. 날짜마다 한 벌이고 TTL로만 새로 읽는다(은퇴마다 지우지 않는다). */
  dailyRank: (day: string) => `/v1/hof/daily?day=${day}`,
  /** T-11-257 명예의 전당 전체 인원. 페이지·목록 크기와 상관없어 목록 캐시와 따로 둔다(검색은 담지 않는다). */
  hofCount: (sort: string, season?: number, pos?: string, dpos?: string) =>
    `/_count/hof?sort=${sort}${season !== undefined ? `&season=${season}` : ''}${pos ? `&pos=${pos}` : ''}${dpos ? `&dpos=${dpos}` : ''}`,
  /** T-10-092 라이브 랭킹(팀 랭킹). TTL로만 새로 읽는다(원작처럼 5분마다 갱신). */
  teamRank: (season: number, sort: string, page: number, division?: number, group?: string) =>
    `/v1/teams?season=${season}&sort=${sort}&page=${page}&form=5&logo=1${sort === 'value' ? '&value-cache=2' : ''}${division !== undefined ? `&division=${division}` : ''}${group !== undefined ? `&group=${group}` : ''}`,
  teamRankTotal: (season: number) => `/_count/team-ranked?season=${season}`,
  /** T-11-375 디비전별 팀 수 · 경계. TTL로만 새로 읽는다(경기마다 지우지 않는다). */
  teamDivisions: (season: number) => `/v1/teams/divisions?season=${season}`,
  /** T-11-262 업적 랭킹에 오른 구단주 수(클럽하우스 순위의 분모). 모두에게 같다. */
  achRanked: (season: number) => `/_count/ach-ranked?season=${season}`,
  /** T-11-358 한 팀의 경기 통계(팀 프로필). 언어와 상관없이 한 벌만 담는다. */
  teamStats: (teamId: string) => `/v1/teams/${teamId}/stats`,
  /** T-11-028 업적 랭킹(기록실). TTL로만 새로 읽는다. */
  achRank: (season: number, page: number) =>
    `/v1/achievements/ranking?season=${season}&page=${page}&logo=1`,
  /** T-11-080f 시세 차트(시즌 · 기간 · 묶음별). */
  marketChart: (season: number, range: string, group?: { pos: string; band: number }) =>
    `/v1/market/chart?season=${season}&range=${range}${group ? `&pos=${group.pos}&band=${group.band}` : ''}`,
  /** T-11-080 이적시장 목록은 첫 페이지만 담는다(시즌 · 정렬 · 포지션 · T-11-474 세부 포지션 · 유형 · T-11-596 카드 시즌별). */
  marketList: (
    season: number,
    sort: string,
    f: {
      pos?: string | undefined;
      dpos?: string | undefined;
      type?: string | undefined;
      cardSeason?: number | undefined;
    } = {},
  ) =>
    `/v1/market?season=${season}&sort=${sort}${f.pos ? `&pos=${f.pos}` : ''}${f.dpos ? `&dpos=${f.dpos}` : ''}${f.type ? `&type=${f.type}` : ''}${f.cardSeason === undefined ? '' : `&cardSeason=${f.cardSeason}`}`,
  /** T-11-500 열린 매물의 국적 · 리그 · 클럽별 수(시즌별). TTL로만 새로 읽는다. */
  marketFacets: (season: number) => `/v1/market/facets?season=${season}`,
  /** 게시판 목록은 첫 페이지(웹 기본 limit)만 담는다. */
  publicNews: (board: string) => `/v1/public-news/${board}`,
  boardFirstPage: (board: string) => `/v1/boards/${board}/posts?limit=${BOARD_PAGE_LIMIT}`,
} as const;

/** 기록이 어느 시즌 것인지 쓰기에서 따지지 않고 모든 시즌(프리시즌 + 시즌들)의 키를 지운다. */
const allFirsts = () => [0, ...SERVICE_SEASONS.map((s) => s.id)].map(EDGE.firsts);
const allBoardLists = () => BOARD_KEYS.map(EDGE.boardFirstPage);

/** 쓰기 → 지울 엣지 키. */
export const STALE = {
  cupChanged: () => [EDGE.cupHome, EDGE.cupCurrent],
  /**
   * T-11-865 오늘의 커리어 열기(dailyOpen)도 밸런스라 오늘 키를 함께 지운다. T-11-928 주간 길드 순위 열기(guildRank)도 밸런스라
   * 순위 키를 지운다.
   */
  balanceActivated: (now = new Date().toISOString()) => [
    EDGE.balance,
    EDGE.balanceHistory,
    EDGE.dailyToday(dailyDayOf(now)),
    EDGE.guildRanking,
  ],
  /** T-11-333 코드 배포 밸런스 패치가 이력에 쌓였다 — 지금 값은 그대로라 이력만 지운다. */
  balancePatched: () => [EDGE.balanceHistory],
  firstsChanged: allFirsts,
  /** 새 결번·이름 공개 토글 — 그 시즌 전체 목록·요약·그 구단·최신순 첫 페이지(뒤 페이지는 TTL로만). */
  retiredNumbersChanged: (season: number, clubId: string) => [
    EDGE.rnOwners,
    EDGE.retiredNumbers(season),
    EDGE.retiredNumbersSummary(season),
    EDGE.retiredNumbersClub(season, clubId),
    EDGE.retiredNumbersPage(season, 0),
  ],
  /** T-11-121 명예의 벽을 받았거나 그 선수가 이름 공개를 바꿨다 — 은퇴 상세와 그 시즌 요약, T-11-234 그 구단. */
  wallOfHonorChanged: (season: number, careerId: string, clubId: string) => [
    EDGE.hofDetail(careerId),
    EDGE.retiredNumbersSummary(season),
    EDGE.retiredNumbersClub(season, clubId),
  ],
  /** 이름 공개 토글이 바로 보이게(최초 기록의 이름 포함). */
  retirementPut: (careerId: string) => [EDGE.rnOwners, EDGE.hofDetail(careerId), ...allFirsts()],
  /** 글·댓글 쓰기/지우기 — 목록의 글과 댓글 수가 바뀐다. */
  boardChanged: (board: string) => [EDGE.boardFirstPage(board), EDGE.publicNews(board)],
  commentsPurged: allBoardLists,
  /** 팀 등록·편성 저장 — 새 팀이 라이브 랭킹 첫 페이지에 바로 보이게(경기 결과는 TTL로만). */
  teamSaved: (season: number) => [
    EDGE.cupHome,
    EDGE.cupCurrent,
    EDGE.teamRankTotal(season),
    EDGE.teamRank(season, 'rating', 1),
    EDGE.teamRank(season, 'ovr', 1),
    EDGE.achRank(season, 1),
  ],
  /** T-11-358 랭크 경기 · 친선전을 치렀다 — 두 팀의 경기 통계(컵 경기는 TTL로만). */
  teamMatchPlayed: (homeTeamId: string, awayTeamId: string) => [
    EDGE.teamStats(homeTeamId),
    EDGE.teamStats(awayTeamId),
  ],
  profileDeleted: (careerIds: string[], hadComments: boolean) => [
    EDGE.rnOwners,
    EDGE.cupHome,
    EDGE.cupCurrent,
    ...careerIds.map(EDGE.hofDetail),
    ...(hadComments ? allBoardLists() : []),
  ],
} as const;
