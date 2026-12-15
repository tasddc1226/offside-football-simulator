import { guildPushKo } from '../ko/guildPush.js';
import { RETIRED_NUMBER_SCOUTS } from '@offside/contracts/cup';
import { INVITE_REROLLS, INVITE_SCOUTS } from '@offside/contracts/owner-team';
import { XMAS_INVITE_MULT } from '@offside/contracts/xmas';

// T-11-553 서버가 만든 알림 문구의 번체 중국어. 키는 push/text.ts의 한국어 문구와 같다.
export const PUSH_ZH: Record<string, string> = {
  // T-11-860e guild weekly mission result (keys: i18n/ko/guildPush.ts).
  [guildPushKo.weekTitle]: '公會每週任務結果出爐了',
  [guildPushKo.weekBody[0]]: '上週公會任務達成第 1 階段。到我的俱樂部的公會領取獎勵吧。',
  [guildPushKo.weekBody[1]]: '上週公會任務達成第 2 階段。到我的俱樂部的公會領取獎勵吧。',
  [guildPushKo.weekBody[2]]: '上週公會任務三個階段全部達成。到我的俱樂部的公會領取獎勵吧。',
  // T-11-927 guild tidy.
  [guildPushKo.tidyTitle]: '公會名額已整理',
  [guildPushKo.tidyBody]:
    '因為很久沒有上線，你已離開公會。重新加入沒有限制，30 天內回到同一個公會，加入日期會保持不變。',
  '오프사이드 공지': 'OFFSIDE 公告',
  '오프사이드 릴리즈 노트': 'OFFSIDE 更新資訊',
  '오프사이드 알림 테스트': 'OFFSIDE 通知測試',
  '이 기기의 알림 연결을 확인하는 테스트예요.': '這是確認此裝置通知連線的測試。',
  '공지와 릴리즈 노트 알림이 연결됐어요.': '公告與更新資訊通知已連線。',
  '다시 킥오프할까요?': '再來一次開球吧？',
  '오프사이드에서 이어갈 커리어와 새 소식을 확인해요.': '來 OFFSIDE 看看可以繼續的生涯和最新消息。',
  '등록한 선수가 이적했어요': '你上架的球員轉會了',
  '판매가 완료됐어요. 이적시장에서 판매 내역과 구단 자금을 확인해 주세요.':
    '已售出。請到轉會市場查看售出紀錄與球隊資金。',
  '친구 신청이 수락됐어요': '好友邀請已被接受',
  '친구 목록에서 새 친구와 친선전을 즐겨요.': '到好友列表和新朋友踢場友誼賽吧。',
  '새 친구 신청이 왔어요': '收到新的好友邀請',
  '친구 목록에서 받은 신청을 확인해 주세요.': '請到好友列表查看收到的邀請。',
  '친선전 결과가 도착했어요': '友誼賽結果出爐了',
  '내 팀에 새 경기 결과가 있어요': '我的球隊有新的比賽結果',
  '친구 초대 보상을 받았어요': '已領取好友邀請獎勵',
  [`커리어를 끝까지 마쳐 선수 후보 리롤권 ${INVITE_REROLLS}장과 프리미엄 스카우트권 ${INVITE_SCOUTS}장을 받았어요.`]: `完成整段生涯，獲得 ${INVITE_REROLLS} 張球員候選重抽券和 ${INVITE_SCOUTS} 張高級球探券。`,
  '초대한 친구가 커리어를 마쳤어요': '你邀請的好友完成了生涯',
  [`친구 초대 보상으로 선수 후보 리롤권 ${INVITE_REROLLS}장과 프리미엄 스카우트권 ${INVITE_SCOUTS}장을 받았어요.`]: `好友邀請獎勵：獲得 ${INVITE_REROLLS} 張球員候選重抽券和 ${INVITE_SCOUTS} 張高級球探券。`,
  [`커리어를 끝까지 마쳐 선수 후보 리롤권 ${INVITE_REROLLS * XMAS_INVITE_MULT}장과 프리미엄 스카우트권 ${INVITE_SCOUTS * XMAS_INVITE_MULT}장을 받았어요.`]: `完成整段生涯，獲得 ${INVITE_REROLLS * XMAS_INVITE_MULT} 張球員候選重抽券和 ${INVITE_SCOUTS * XMAS_INVITE_MULT} 張高級球探券。`,
  [`친구 초대 보상으로 선수 후보 리롤권 ${INVITE_REROLLS * XMAS_INVITE_MULT}장과 프리미엄 스카우트권 ${INVITE_SCOUTS * XMAS_INVITE_MULT}장을 받았어요.`]: `好友邀請獎勵：獲得 ${INVITE_REROLLS * XMAS_INVITE_MULT} 張球員候選重抽券和 ${INVITE_SCOUTS * XMAS_INVITE_MULT} 張高級球探券。`,
  '영구결번 보상을 받았어요': '已領取退休背號獎勵',
  [`영구결번 보상으로 프리미엄 스카우트권 ${RETIRED_NUMBER_SCOUTS}장을 받았어요.`]: `退休背號獎勵：獲得 ${RETIRED_NUMBER_SCOUTS} 張高級球探券。`,
  [`영구결번을 받아 프리미엄 스카우트권 ${RETIRED_NUMBER_SCOUTS}장을 받았어요.`]: `背號獲得退休，拿到 ${RETIRED_NUMBER_SCOUTS} 張高級球探券。`,
  '커리어를 끝까지 마쳐 선수 후보 리롤권 2장을 받았어요.':
    '完成整段生涯，獲得 2 張球員候選重抽券。',
  '친구 초대 보상으로 선수 후보 리롤권 2장을 받았어요.': '好友邀請獎勵：獲得 2 張球員候選重抽券。',
};

/** 팀 이름이 끼는 경기 결과 본문의 안내 꼬리. 정규식은 push/text.ts와 같은 순서다. */
export const PUSH_TAIL_ZH = ['請到好友列表查看比賽結果。', '請到近期比賽查看結果。'] as const;
