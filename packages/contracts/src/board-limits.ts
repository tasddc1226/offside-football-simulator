/**
 * T-10-011. 게시판 키·길이 한도. zod가 없는 서브패스(`@offside/contracts/board-limits`)라 웹이 값으로
 * 가져와도 번들에 zod가 들어가지 않는다 — 웹 입력 제한과 서버 검증이 같은 숫자를 쓴다.
 */
export const BOARD_KEYS = ['notice', 'release'] as const;
export type BoardKey = (typeof BOARD_KEYS)[number];
/** 게시판 목록 한 페이지 기본 크기. 서버는 이 크기의 첫 페이지만 엣지에 담는다(T-10-047). */
export const BOARD_PAGE_LIMIT = 20;

export const POST_TITLE_MAX = 80;
export const POST_BODY_MAX = 5000;
/**
 * T-11-148 운영자 글의 영어·일본어 본문 한도. 영어는 같은 내용의 한국어보다 두 배 가까이 길어서(릴리즈 노트 실측
 * 1.9~2.1배) 한국어 한도를 그대로 쓰면 하루 릴리즈 노트가 한국어 2,500자 언저리에서 게시에 실패한다.
 */
export const TRANSLATED_BODY_MAX = 12000;
export const POST_VERSION_MAX = 20;
export const COMMENT_BODY_MAX = 500;
export const COMMENT_NICKNAME_MAX = 12;
/** T-10-028 관리자(ADMIN_EMAILS) 계정의 댓글 닉네임. 다른 사람은 이 이름을 쓸 수 없다. */
export const ADMIN_NICKNAME = '운영자';
/** 댓글 신고 사유(앱스토어 UGC 정책 — 신고·차단). 화면 라벨은 app-core/boardText REPORT_REASON_LABEL. */
export const COMMENT_REPORT_REASONS = ['spam', 'abuse', 'sexual', 'other'] as const;
export type CommentReportReason = (typeof COMMENT_REPORT_REASONS)[number];
/** 공개 이름 신고 대상 — 명예의 전당 선수 이름(career), 구단 이름·감독 이름(team), 업적 랭킹의 구단주 닉네임
 *  (owner, T-11-167 — id는 그 시즌 구단 id), 길드 이름 · 소개(guild, T-11-860 — id는 길드 id). */
export const NAME_REPORT_KINDS = ['career', 'team', 'owner', 'guild'] as const;
export type NameReportKind = (typeof NAME_REPORT_KINDS)[number];
/** 운영자가 가린 구단의 이름·감독 이름. */
export const HIDDEN_TEAM_NAME = '이름 가린 구단';
export const HIDDEN_MANAGER_NAME = '익명 감독';
