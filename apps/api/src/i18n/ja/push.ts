import { guildPushKo } from '../ko/guildPush.js';
import { RETIRED_NUMBER_SCOUTS } from '@offside/contracts/cup';
import { INVITE_REROLLS, INVITE_SCOUTS } from '@offside/contracts/owner-team';
import { XMAS_INVITE_MULT } from '@offside/contracts/xmas';

// T-11-244 전에 받은 친구 초대 알림 본문(리롤권 2장). 그때 저장된 알림을 계속 옮긴다(push/text.ts EN도 쓴다).
export const OLD_INVITEE = '커리어를 끝까지 마쳐 선수 후보 리롤권 2장을 받았어요.';
export const OLD_INVITER = '친구 초대 보상으로 선수 후보 리롤권 2장을 받았어요.';

// T-11-140 서버가 만든 알림 문구의 일본어. 키는 push/text.ts의 한국어 문구와 같다.
export const PUSH_JA: Record<string, string> = {
  // T-11-860e guild weekly mission result (keys: i18n/ko/guildPush.ts).
  [guildPushKo.weekTitle]: 'ギルドの週間ミッションの結果が出ました',
  [guildPushKo.weekBody[0]]:
    '先週のギルドミッションでステージ1を達成しました。マイクラブのギルドから報酬を受け取りましょう。',
  [guildPushKo.weekBody[1]]:
    '先週のギルドミッションでステージ2を達成しました。マイクラブのギルドから報酬を受け取りましょう。',
  [guildPushKo.weekBody[2]]:
    '先週のギルドミッションで3ステージすべてを達成しました。マイクラブのギルドから報酬を受け取りましょう。',
  // T-11-927 guild tidy.
  [guildPushKo.tidyTitle]: 'ギルドの枠が整理されました',
  [guildPushKo.tidyBody]:
    '長くログインしていなかったため、ギルドから外れました。再加入の制限はなく、30日以内に同じギルドに戻ると加入日はそのままです。',
  '오프사이드 공지': 'OFFSIDEのお知らせ',
  '오프사이드 릴리즈 노트': 'OFFSIDEアップデート情報',
  '오프사이드 알림 테스트': 'OFFSIDE通知テスト',
  '이 기기의 알림 연결을 확인하는 테스트예요.': 'この端末の通知の接続を確認するテストです。',
  '공지와 릴리즈 노트 알림이 연결됐어요.': 'お知らせとアップデート情報の通知が接続されました。',
  '다시 킥오프할까요?': 'もう一度キックオフしませんか？',
  '오프사이드에서 이어갈 커리어와 새 소식을 확인해요.':
    'OFFSIDEで続きのキャリアと新しいお知らせを確認しましょう。',
  '등록한 선수가 이적했어요': '出品した選手が移籍しました',
  '판매가 완료됐어요. 이적시장에서 판매 내역과 구단 자금을 확인해 주세요.':
    '販売が完了しました。移籍市場で販売履歴とクラブ資金を確認してください。',
  '친구 신청이 수락됐어요': 'フレンド申請が承認されました',
  '친구 목록에서 새 친구와 친선전을 즐겨요.':
    'フレンドリストから新しいフレンドと親善試合を楽しみましょう。',
  '새 친구 신청이 왔어요': '新しいフレンド申請が届きました',
  '친구 목록에서 받은 신청을 확인해 주세요.': 'フレンドリストで届いた申請を確認してください。',
  '친선전 결과가 도착했어요': '親善試合の結果が届きました',
  '내 팀에 새 경기 결과가 있어요': '自分のチームに新しい試合結果があります',
  '친구 초대 보상을 받았어요': 'フレンド招待の報酬を受け取りました',
  [`커리어를 끝까지 마쳐 선수 후보 리롤권 ${INVITE_REROLLS}장과 프리미엄 스카우트권 ${INVITE_SCOUTS}장을 받았어요.`]: `キャリアを最後まで終えて候補リロール券を${INVITE_REROLLS}枚とプレミアムスカウト券を${INVITE_SCOUTS}枚受け取りました。`,
  '초대한 친구가 커리어를 마쳤어요': '招待したフレンドがキャリアを終えました',
  [`친구 초대 보상으로 선수 후보 리롤권 ${INVITE_REROLLS}장과 프리미엄 스카우트권 ${INVITE_SCOUTS}장을 받았어요.`]: `フレンド招待の報酬で候補リロール券を${INVITE_REROLLS}枚とプレミアムスカウト券を${INVITE_SCOUTS}枚受け取りました。`,
  [`커리어를 끝까지 마쳐 선수 후보 리롤권 ${INVITE_REROLLS * XMAS_INVITE_MULT}장과 프리미엄 스카우트권 ${INVITE_SCOUTS * XMAS_INVITE_MULT}장을 받았어요.`]: `キャリアを最後まで終えて候補リロール券を${INVITE_REROLLS * XMAS_INVITE_MULT}枚とプレミアムスカウト券を${INVITE_SCOUTS * XMAS_INVITE_MULT}枚受け取りました。`,
  [`친구 초대 보상으로 선수 후보 리롤권 ${INVITE_REROLLS * XMAS_INVITE_MULT}장과 프리미엄 스카우트권 ${INVITE_SCOUTS * XMAS_INVITE_MULT}장을 받았어요.`]: `フレンド招待の報酬で候補リロール券を${INVITE_REROLLS * XMAS_INVITE_MULT}枚とプレミアムスカウト券を${INVITE_SCOUTS * XMAS_INVITE_MULT}枚受け取りました。`,
  '영구결번 보상을 받았어요': '永久欠番の報酬を受け取りました',
  [`영구결번 보상으로 프리미엄 스카우트권 ${RETIRED_NUMBER_SCOUTS}장을 받았어요.`]: `永久欠番の報酬でプレミアムスカウト券を${RETIRED_NUMBER_SCOUTS}枚受け取りました。`,
  [`영구결번을 받아 프리미엄 스카우트권 ${RETIRED_NUMBER_SCOUTS}장을 받았어요.`]: `永久欠番になり、プレミアムスカウト券を${RETIRED_NUMBER_SCOUTS}枚受け取りました。`,
  '커리어를 끝까지 마쳐 선수 후보 리롤권 2장을 받았어요.':
    'キャリアを最後まで終えて候補リロール券を2枚受け取りました。',
  '친구 초대 보상으로 선수 후보 리롤권 2장을 받았어요.':
    'フレンド招待の報酬で候補リロール券を2枚受け取りました。',
};

/** 팀 이름이 끼는 경기 결과 본문의 안내 꼬리. 정규식은 push/text.ts와 같은 순서다. */
export const PUSH_TAIL_JA = [
  'フレンドリストで試合結果を確認してください。',
  '最近の試合で結果を確認してください。',
] as const;
