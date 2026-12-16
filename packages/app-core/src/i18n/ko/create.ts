// 선수 생성 화면(웹 Create.svelte·NationPicker.svelte·ScoutScan.svelte · 앱 screens/create/*)과 그 표시 로직
// (create-view.ts·nationSearch.ts). 웹·앱 문구가 같아서 키를 함께 쓴다.
import type { AttrKey, Pos } from '@offside/game/data';
import { iGa, withRo } from '../../format.js';
import { ns } from '../core';

// 가장 높은 능력치 하나로 스카우트가 붙이는 선수 유형 이름.
const ARCHETYPE: Record<Pos, Record<AttrKey, string>> = {
  FW: {
    sho: '골잡이',
    pac: '침투형 공격수',
    dri: '테크니션',
    phy: '타깃형 공격수',
    pas: '연계형 공격수',
    def: '전방 압박형 공격수',
  },
  MF: {
    pas: '플레이메이커',
    dri: '드리블러',
    def: '홀딩 미드필더',
    sho: '공격형 미드필더',
    pac: '박스 투 박스',
    phy: '박스 투 박스',
  },
  DF: {
    def: '스토퍼',
    phy: '파이터형 수비수',
    pac: '커버형 수비수',
    pas: '빌드업 수비수',
    dri: '볼 플레잉 수비수',
    sho: '세트피스 헌터',
  },
  GK: {
    def: '슈퍼 세이버',
    pac: '반사 신경형 수문장',
    phy: '안정형 수문장',
    pas: '스위퍼 키퍼',
    dri: '포지셔닝형 키퍼',
    sho: '스위퍼 키퍼',
  },
};

const ko = {
  ovrFocusTitle: (p: { role: string }) => `${p.role} OVR 주요 능력치`,
  ovrFocusSubs: (p: { list: string }) => `주요 세부 능력치: ${p.list}`,
  ovrHeadingGroup: '수비(헤딩)',
  ovrHeadingNote:
    '헤딩은 수비 항목에 있어요. 이 포지션은 수비 항목 중 헤딩 정확도만 OVR에 반영돼요.',
  ovrFocusNote: 'OVR은 선택한 포지션의 세부 능력치를 반영해요. OVR 비중과 훈련 성장률은 달라요.',
  ovrStartNote: '시작 OVR은 카드 능력치로 맞춰요. 육성할 때는 선택한 포지션 기준으로 평가해요.',
  ovrCore: '밑줄 친 능력치는 이 포지션의 OVR 주요 항목이에요.',

  // 제목·라이브 카드
  titleForm: '고교 3학년, 나는 어떤 선수인가',
  titleCandidates: '스카우트 리포트를 비교해 보세요',
  previewLabel: '내 선수 미리보기',
  noName: '이름 미정',
  focusTag: (p: { list: string }) => `주력 ${p.list}`,
  ovrStart: '시작',
  ovrEst: '예상 OVR',
  /** 주발 저장값(오른발·왼발·양발)을 화면 문구로. */
  foot: (p: { v: string }) => p.v,
  // 입력 칸
  name: '이름',
  randomName: '이름 랜덤으로 바꾸기',
  number: '등번호',
  academy: (p: { nation: string }) =>
    `${p.nation} 유스 시절의 주력을 골라 보세요. 선택하면 주력 두 가지가 바뀌어요.`,
  nation: '국적',
  nationForeign: (p: { nation: string; cup: string }) =>
    `한국 고교로 축구 유학을 온 선수로 시작해요. ${p.nation} 대표팀에 뽑히고, 대륙컵은 ${p.cup}에 나가요. 병역은 없어요.`,
  nationHome:
    '대표팀 대륙컵은 AFC 아시안컵이에요. 병역(상무·현역)이 있고, 아시안게임 금메달·올림픽 금·은·동메달로 체육요원 특례를 받을 수 있어요.',
  nationSame: '대표팀 발탁 기준은 어느 나라든 같아요.',
  body: '체격',
  height: '키',
  weight: '몸무게',
  bodyNote: (p: { bmi: string; note: string }) =>
    `BMI ${p.bmi}${p.note ? ` · ${p.note}` : ' · 포지션 평균 체격'}. 시작 OVR은 같고, 세부 능력치 분포만 조금 달라져요.`,
  position: '포지션',
  detailPosition: '세부 포지션',
  detailNote:
    '세부 포지션은 은퇴까지 바뀌지 않아요. 같은 계열 포지션끼리는 성장과 골 · 도움 비중이 같아요.',
  footLabel: '주발',
  focusTitle: (p: { n: number }) => `주력 능력치 · ${p.n}개 선택`,
  focusUp: (p: { d: number; pct: number }) => `시작 +${p.d} · 성장 +${p.pct}%`,
  /** T-11-437 비주력은 훈련 성장이 OFF_FOCUS_GROWTH만큼 느리다. pct는 줄어드는 비율(양수). */
  focusDown: (p: { d: number; pct: number }) => `시작 ${p.d} · 성장 -${p.pct}%`,
  focusNone: (p: { pct: number }) => `시작 변화 없음 · 성장 -${p.pct}%`,
  trait: '성장 특성',
  potentialNote:
    '실제 잠재력은 은퇴할 때 공개돼요. 후보를 고를 때는 초기 등급 범위만 미리 볼 수 있어요.',
  // 하단 버튼
  cancel: '취소',
  checkBody: '키·몸무게를 확인해 주세요',
  focusMore: (p: { n: number }) => `주력 능력치를 ${p.n}개 더 골라 주세요`,
  seeCandidates: '후보 3명 보기 →',
  back: '← 다시 입력',
  pickOne: '후보를 한 명 골라 주세요',
  kickoff: (p: { n: number }) => `${withRo(`후보 ${p.n}`)} 킥오프 →`,
  // 후보 카드
  potentialRange: (p: { min: string; max: string }) =>
    `초기 잠재력 ${p.min === p.max ? p.min : `${p.min}–${p.max}`}등급`,
  potentialLocked: '잠재력 비공개',
  potentialAd: '광고 보고 후보 3명 잠재력 보기',
  potentialFree: '후보 3명 잠재력 보기',
  /** T-11-848 웹: 클럽 멤버는 후보 잠재력을 구단 자금 없이 본다. */
  potentialMember: '클럽 멤버십 혜택으로 구단 자금 없이 볼 수 있어요.',
  /** T-11-221 후보 화면 반폭 톤 버튼 글자(전체 문구는 potentialAd · potentialFree). */
  potentialShort: '잠재력 보기',
  potentialBusy: '광고를 불러오는 중이에요…',
  potentialWatch:
    '광고를 끝까지 보면 후보 3명의 잠재력 등급 범위가 열려요. 광고는 범위를 보여 줄 뿐 잠재력을 바꾸지 않아요.',
  potentialHelp:
    '초기 잠재력이 들어 있는 10점 구간이에요. B–A는 80~89라는 뜻이에요. 잠재력은 25세까지 무작위로 오르내리고, 잠재력 강화와 이벤트로 오르기도 해요. 모든 유저에게 같은 확률로 정해지고, S 등급은 아주 드물어요.',
  potentialWeb: '앱에서 보상형 광고를 보면 후보 3명의 초기 잠재력 등급 범위를 볼 수 있어요.',
  potentialLogin:
    '세 후보는 능력치 총합이 같고 분포가 달라요. 초기 잠재력 등급 범위는 구단 자금이나 앱 광고로 볼 수 있어요.',
  potentialLoginGo: '로그인',
  potentialClubShort: (p: { price: string; balance: string }) =>
    `후보 잠재력을 보려면 구단 자금 ${p.price}이 필요해요. 지금은 ${p.balance} 있어요.`,
  potentialClubCapped:
    '오늘은 구단 자금으로 후보 잠재력을 더 볼 수 없어요. 내일 다시 볼 수 있어요.',
  potentialSaveFailed: '공개 결과를 저장하지 못했어요. 저장 공간을 확인해 주세요.',
  candIntro:
    '세 후보는 능력치 총합이 같고 분포가 달라요. 이 포지션의 주요 능력치가 높을수록 OVR도 높아요.',
  // T-11-437 웹 비로그인 후보 단계 · 도구 접기
  loginTools:
    '로그인하면 리롤권 · 프리미엄 스카우트권으로 후보를 다시 뽑고, 구단 자금으로 잠재력을 볼 수 있어요.',
  loginToolsGo: '로그인하러 가기',
  moreTools: '상점 · 능력치 안내 더 보기',
  toolsPicked: '고른 후보',
  toolsChange: '다른 후보 찾기',
  toolsPotential: '후보 잠재력 확인',
  openAll: '모두 열기',
  candNo: (p: { n: number }) => `후보 ${p.n}`,
  picked: '✓ 선택',
  // T-11-225 후보 킵
  kept: '킵',
  keepBtn: (p: { n: number }) => `후보 ${p.n} 킵하기`,
  unkeepBtn: (p: { n: number }) => `후보 ${p.n} 킵 풀기`,
  keepHelp:
    '킵한 후보는 같은 포지션 · 주력으로 다시 뽑으면 그 자리에 남아요. 한 명만 킵할 수 있어요.',
  // T-11-294 킵한 후보가 지금 입력으로는 나오지 않을 때
  keptElsewhere: (p: { pos: string; focus: string }) =>
    `킵한 후보가 있어요. ${p.pos} · 주력 ${p.focus}로 뽑으면 나와요. 다른 후보를 킵하면 이 후보는 사라져요.`,
  keptRestore: '킵한 후보 조건으로 맞추기',
  scoutMemo: (p: { k: string }) => `스카우트 메모: 숨은 무기는 ${p.k}`,
  tapToOpen: '열고 고르기',
  candOpenA11y: (p: { n: number; ovr: number; line: string }) =>
    `후보 ${p.n}, OVR ${p.ovr}, ${p.line}`,
  candClosedA11y: (p: { n: number; k: string }) =>
    `후보 ${p.n}, 스카우트 메모: 숨은 무기는 ${p.k}. 눌러서 열기`,
  // 스카우트 한 줄과 선수 유형
  archetype: (p: { pos: Pos; k: AttrKey }) => ARCHETYPE[p.pos][p.k],
  scoutBoth: (p: { a: string; b: string; kind: string }) =>
    `${p.a}·${p.b}${iGa(p.b)} 고루 좋은 ${p.kind}`,
  scoutOne: (p: { a: string; kind: string }) => `${p.a}${iGa(p.a)} 특출난 ${p.kind}`,
  // 스카우트 연출 단계
  stepVideo: (p: { nation: string }) => `${p.nation} 고교 경기 영상 분석`,
  stepPool: (p: { pos: string }) => `${p.pos} 후보군 추리기`,
  stepFocus: (p: { list: string }) => `주력 ${p.list} 대조`,
  stepBody: (p: { h: number; w: number }) => `체격 ${p.h}cm · ${p.w}kg 비교`,
  stepDone: '능력치 확인 · 후보 3명 확정',
  // 스카우트 연출 화면
  scanTitle: '스카우트가 후보를 추리는 중',
  scanSkipLabel: '스카우트 연출 건너뛰기',
  scannedBefore: '분석한 선수',
  scannedAfter: '명',
  scanCand: '후보',
  scanDone: '후보 3명 선정 완료!',
  scanSkip: '누르면 건너뛰기',
  // 국적 고르기
  nationSearchPlaceholder: '나라 이름이나 초성(ㅂㄹㅈ)',
  nationListLabel: '국적',
  nationEmpty: '찾는 나라가 없어요',
  nationA11y: (p: { name: string }) => `국적 ${p.name}`,
  nationHint: '누르면 나라를 검색해서 고를 수 있어요',
  nationCloseLabel: '국적 고르기 닫기',
  nationSearchLabel: '국적 검색',
  close: '닫기',
  groupBase: '기본',
  groupHits: (p: { n: number }) => `검색 결과 ${p.n}`,
  // 입력 칸 접근성
  invalidHint: '입력값을 확인해 주세요',
  // T-11-545 외형 고르기
  lookTitle: '외형',
  lookAuto: '기본',
  lookAutoAria: (p: { item: string }) => `${p.item} 기본`,
  lookNote:
    '고르지 않은 항목은 선수마다 정해지는 기본 모습이에요. 고른 항목은 커리어 중 꾸미기에서 무료로 다시 바꿀 수 있어요.',
  lookPreview: '외형 미리보기',
  // T-11-605 단계별 선수 만들기
  blurbCF: '등지고 버티며 공격의 중심을 잡아요',
  blurbSS: '최전방 뒤를 파고드는 두 번째 공격수',
  blurbLW: '왼쪽에서 안으로 파고드는 윙어',
  blurbRW: '오른쪽 측면을 돌파하는 윙어',
  blurbLM: '왼쪽 측면에서 공수를 오가요',
  blurbRM: '오른쪽 측면에서 공수를 오가요',
  blurbLB: '왼쪽을 막고 오버래핑해요',
  blurbRB: '오른쪽을 막고 오버래핑해요',
  blurbLWB: '더 높은 곳에서 왼쪽을 오르내려요',
  blurbRWB: '더 높은 곳에서 오른쪽을 오르내려요',
  blurbSW: '수비 뒤를 쓸어 담아요',
  navPos: '포지션',
  navFocus: '주력',
  navTrait: '특성',
  navInfo: '정보',
  navCand: '후보',
  stepNav: '선수 만들기 단계',
  titlePos: '어떤 자리에서 뛸까요',
  titleFocus: '무엇을 무기로 키울까요',
  titleTrait: '어떻게 성장할까요',
  titleInfo: '어떤 선수로 불릴까요',
  titleExtra: '더 꾸미기',
  next: '다음 →',
  prev: '← 이전',
  quickCandidates: '기본값으로 후보 보기 →',
  quickNote: '남은 항목은 기본값으로 시작해도 돼요.',
  moreCustomize: '체격 · 주발 · 외형 더 꾸미기',
  /** T-11-804 첫 시즌 동안 고칠 수 있다는 안내로 바꿈(360×780 한 화면에 들어가게 한 줄 길이 유지). */
  extraNote: '바꾸지 않아도 돼요. 첫 시즌 동안 선수 탭에서 고칠 수 있어요.',
  /** T-11-804 '더 꾸미기' 아래 한 줄과 후보 화면의 주발 · 체격 줄. 라벨에는 ' · '를 쓰지 않아 값과 섞이지 않게 한다. */
  extraEdit: '첫 시즌 동안 선수 탭에서 고칠 수 있어요.',
  candBody: (p: { foot: string; h: number; w: number }) => `${p.foot} · ${p.h}cm · ${p.w}kg`,
  candBodyLabel: '주발과 체격',
  focusMeaning: '시작은 처음 능력치 변화, 성장은 같은 훈련에서 오르는 속도예요.',
  focusTypeLine: (p: { name: string; desc: string }) =>
    `이 조합의 유형: ${p.name} (${p.desc}). 능력치를 나중에 올려도 유형은 바뀌지 않아요.`,
  ovrWhy:
    '예상 OVR은 포지션마다 중요하게 보는 능력치로 계산해요. 그래서 포지션이나 주력을 바꾸면 달라져요.',
  tendencyLine: (p: { goal: string; assist: string }) =>
    `골 비중 ${p.goal} · 도움 비중 ${p.assist}`,
  levelHigh: '높음',
  levelMid: '보통',
  levelLow: '낮음',
  tendencyGk: '골과 도움 기록은 거의 없어요.',
  randomNameShort: '랜덤',
  nameHint: '비워 두면 랜덤 이름으로 시작해요.',
  numberHint: '번호를 비워 두면 랜덤으로 정해요.',
  numberErr: '등번호는 1~99로 적어 주세요.',
  checkNumber: '등번호를 확인해 주세요',
  candNote:
    '밑줄은 이 포지션의 OVR 주요 능력치예요. 능력치는 기본 분포라 킥오프 때 조금 달라질 수 있어요.',
  candEdge: (p: { k: string }) => `세 후보 중 ${p.k}${iGa(p.k)} 가장 높아요`,
  candEdgeEven: '다른 후보보다 크게 앞서는 능력치는 없어요',
  sameCandidates: '포지션과 주력이 같으면 후보도 같아요. 둘 중 하나를 바꾸면 새 후보가 나와요.',
  // T-11-654 지금 시작하면 이 시즌 선수 — 기록실 · 시즌 업적으로 이어진다.
  seasonNote: (p: { season: string }) =>
    `지금 시작하면 ${p.season} 선수예요. 은퇴하면 ${p.season} 기록실과 구단주 시즌 업적에 들어가요.`,
};

export type CreateMsgs = typeof ko;
export const createText = ns('create', ko);
