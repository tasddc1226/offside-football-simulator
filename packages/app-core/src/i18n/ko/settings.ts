// 환경설정 화면(웹 Settings.svelte · 앱 screens/settings/Settings.tsx). 웹·앱 문구가 다른 줄은 Web/App 접미사로 나눈다.
import { ns } from '../core';

const ko = {
  textSizeTitle: '글자 크기',
  textSizeBody: '선택하면 바로 적용돼요. 이 기기에 저장돼요.',
  textSizeSmall: '작게',
  textSizeStandard: '보통',
  textSizeLarge: '크게',
  textSizeExtraLarge: '아주 크게',
  title: '환경설정',
  darkTitle: '다크 모드',
  darkBodyWeb: '어두운 화면으로 바꿔요. 이 기기에 저장돼요.',
  darkBodyApp: '어두운 화면으로 봐요. 이 기기에 저장돼요.',
  barAutoHideTitleApp: '하단 메뉴 자동 숨김',
  barAutoHideBodyApp:
    '아래로 스크롤하면 하단 메뉴가 숨고, 위로 올리면 다시 나타나요. 이 기기에 저장돼요.',
  hapticsTitleApp: '진동',
  hapticsBodyApp: '선택·결과 순간에 짧게 진동해요. 이 기기에 저장돼요.',
  sfxBodyApp: '강화 · 보상 · 경기 결과가 나올 때 짧은 소리를 내요. 무음 모드에서는 나지 않아요.',
  langTitle: '언어',
  langBody: '게임 화면과 이벤트 문구의 언어를 바꿔요. 이 기기에 저장돼요.',
  sheetTitle: '업무 모드',
  sheetBodyBefore: '게임 화면을 스프레드시트로 바꾸고 소리를 꺼요. ',
  sheetBodyAfter: '(숫자 1 왼쪽 키)로 켜고 꺼요. PC 브라우저 전용이며 이 기기에 저장돼요.',
  sfxTitle: '효과음',
  sfxBody: '버튼 클릭음과 강화 · 보상 · 경기 결과 소리를 내요.',
  bgmTitle: '배경음악',
  bgmBody: '기록실·선수 상세에서는 다른 곡이 나와요. 화면 위 스피커 버튼으로도 켜고 꺼요.',
  bgmVolume: '배경음악 음량',
  bgmVolumeNote: '이 기기에서는 배경음악 음량을 기기 음량 버튼으로 조절해요.',
  musicCredit: '음악:',
  namePublicTitle: '선수 이름 공개',
  namePublicBody:
    "홈 라이브 현황·명예의 전당·서버 최초 업적에 선수 이름이 보여요. 끄면 '익명의 공격수'처럼 표시되고, 다음 시즌 기록부터 반영돼요. 실명은 쓰지 않는 게 좋아요.",
  analyticsTitle: '앱 이용 분석 동의 (선택)',
  analyticsBodyIos:
    '동의하면 Google Analytics로 화면 방문과 커리어 시작·진행·은퇴, 기기·앱 버전·세션 정보를 분석해요. 다른 회사의 앱이나 웹사이트에서 이용자를 추적하는 데 쓰지 않아요. 선수 이름·계정 정보·저장 파일은 보내지 않아요. 언제든 끌 수 있고, 동의 전 활동은 전송하지 않아요.',
  analyticsBody:
    '동의하면 Google Analytics로 화면 방문과 커리어 시작·진행·은퇴, 기기·앱 버전·세션 정보를 분석해요. 안드로이드 앱은 광고를 보고 설치했는지 재려고 앱 설치·실행 사실을 Meta에도 보내요. 선수 이름·계정 정보·저장 파일은 보내지 않아요. 언제든 끌 수 있고, 동의 전 활동은 전송하지 않아요.',
  help: '도움말',
  installGuide: '홈 화면에 추가하기',
  guide: '게임 가이드',
  faq: '자주 묻는 질문',
  fairness: '확률과 공정성',
  legal: '서비스 정책',
  terms: '이용약관',
  privacy: '개인정보 처리방침',
  tapToChange: '눌러서 바꿔요',
  close: '닫기',
  consentCardTitle: '이용 분석과 측정 동의',
  consentAll: '모두 동의',
  consentPick: '선택한 항목만 동의',
  consentSave: '선택한 대로 저장',
  consentFailToast: '유입·결제 연결을 서버에 반영하지 못했어요. 환경설정에서 다시 골라 주세요.',
  consentAria: '선택적 이용 분석',
  consentTitle: '게임 개선을 위한 이용 분석',
  consentOptional: '(선택)',
  consentBody1:
    '동의하면 Google Analytics가 방문 경로, 화면 이동과 커리어 시작·시즌 완료·은퇴·공유 버튼 이용을 쿠키로 분석해요. 이름과 커리어 ID는 보내지 않아요. 동의하지 않아도 게임은 똑같이 이용할 수 있어요.',
  consentMeta:
    '광고로 들어온 방문을 재기 위해 Meta(페이스북·인스타그램) 픽셀도 함께 써요. 쿠키로 방문과 커리어 시작·첫 시즌 완료·앱 스토어 버튼 이용만 Meta에 보내요.',
  consentBody2:
    '분석 정보는 Google의 해외 서버에서 처리되며, 사용자·이벤트 데이터는 2개월 보관해요. 환경설정에서 언제든 바꿀 수 있어요.',
  acquisitionTitle: '유입과 앱 결제 연결',
  acquisitionBody:
    '동의하면 방문한 광고, 게임 시작, 앱 이동을 오프사이드 서버에 기록해요. 같은 Google·Apple 계정으로 로그인하면 30일 안의 유입과 검증된 앱 결제를 연결해요. 로그인은 선택이고, 90일이 지난 유입 기록은 매일 순차 삭제해요. 광고 회사나 Google Analytics에는 계정 정보를 보내지 않아요. 철회하면 연결 기록을 삭제해요. 오래된 동의 요청을 막는 철회 표식은 계정 삭제까지 보관해요. 앱 결제 전송 대기는 7일이 지나면 다음 앱 활동 때 지워요.',
  acquisitionRetry:
    '서버에 반영하지 못했어요. 다시 눌러 주세요. 철회 중에는 이 기기에서 새 기록을 보내지 않아요. 원래 계정에서 환경설정의 이 버튼으로 다시 철회해 주세요. 계정이 바뀐 경우 원래 계정에 먼저 로그인해 주세요.',
  consentMore: '자세히 보기',
  consentNow: '현재:',
  consentGranted: '동의',
  consentDenied: '동의 안 함',
  consentUnset: '선택 전',
  consentAgree: '분석에 동의',
  consentDefaultNote:
    '이 지역에서는 처음부터 켜져 있어요. 원하지 않으면 체크를 풀고 저장하면 돼요.',
  consentRevokeNote:
    '철회하면 이후 수집이 중단되고 이 브라우저의 분석용 쿠키·기록을 지워요. 이미 전송된 정보가 자동 삭제되지는 않아요.',
  reviewTitle: '스토어 리뷰',
  reviewBody: '플레이하면서 느낀 점을 스토어에 남겨 주세요.',
  reviewOpening: '스토어 여는 중…',
  reviewBtn: '스토어에 리뷰 남기기',
  reviewFail: '스토어를 열지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  appVersion: (p: { version: string; build: string }) => `앱 버전 ${p.version} (${p.build})`,
  updateId: (p: { id: string }) => `업데이트 ${p.id}`,
  updateEmbedded: '업데이트 없음 (설치한 그대로)',
};

export type SettingsMsgs = typeof ko;
export const settingsText = ns('settings', ko);
