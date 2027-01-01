// 선수 엔딩 문구(endings/table.ts). 이름은 id, 마지막 문장은 `${id}_l`이다.
// 은퇴 화면을 열 때만 쓰는 큰 사전이라 ns()로 감싸지 않고 언어 묶음(en · ja · zh/index.ts)에도 넣지 않는다.
// endings/load.ts가 지금 언어의 파일 하나만 불러온다. 네 언어의 짝은 endings/endings.test.ts가 검사한다.
// 문장에는 은퇴 기록에 있는 사실만 쓴다. 은퇴 이유 · 감정은 기록에 없으므로 말하지 않는다.
import { eunNeun, iGa, jongOf } from '../particles.js';

const eul = (w: string | number) => (jongOf(String(w)) > 0 ? '을' : '를');
const was = (w: string | number) => (jongOf(String(w)) > 0 ? '이었습니다' : '였습니다');
const eun = (w: string | number) => eunNeun(String(w));
/** '로/으로'. 한글 · 숫자로 끝나지 않는 이름(FC 등)은 '로'. */
const ro = (w: string) => (jongOf(w) <= 0 || jongOf(w) === 8 ? '로' : '으로');
/** 1은 '한 번', '한 곳'처럼 읽는 말로 쓴다. */
const cnt = (k: number, unit: string) => (k === 1 ? `한 ${unit}` : `${k}${unit}`);

export const gEndingsKo = {
  // ── 기본 문장(이름 없음) ──
  base_l: (p: { n: number; apps: number; club: string; k: number }) =>
    `프로 ${p.n}시즌, ${p.apps}경기를 뛰었습니다. 가장 오래 뛴 팀은 ${p.club}, ${p.k}시즌이었습니다.`,
  baseWin_l: (p: { t: string; n: number; apps: number }) =>
    `마지막 시즌을 ${p.t}으로 마쳤습니다. 프로 ${p.n}시즌, ${p.apps}경기를 뛰었습니다.`,
  baseOld_l: (p: { age: number; club: string }) =>
    `${p.age}세, ${p.club}에서 마지막 휘슬이 울렸습니다.`,

  // ── 확정 8개(2026-12-24 A안) ──
  one: '하나뿐인 홈팀',
  one_l: (p: { club: string; n: number; apps: number }) =>
    `프로 첫 팀도 마지막 팀도 ${p.club}입니다. ${p.n}시즌 동안 이 팀에서 ${p.apps}경기를 뛰었습니다.`,
  short: '이른 휘슬',
  short_l: (p: { age: number; n: number; apps: number }) =>
    `${p.age}세, 조금 일찍 축구화를 벗었습니다. 프로 ${p.n}시즌 동안 ${p.apps}경기를 뛰었습니다.`,
  rehab: '다시 선 그라운드',
  rehab_l: (p: { y: number; apps: number }) =>
    `${p.y}년에 재활을 마치고 돌아왔습니다. 이듬해부터 은퇴할 때까지 ${p.apps}경기를 더 뛰었습니다.`,
  notro: '우승 없이 끝까지',
  notro_l: (p: { n: number; apps: number }) =>
    `우승은 한 번도 없었습니다. 그래도 ${p.n}시즌 동안 ${p.apps}경기에 나섰습니다.`,
  late: '늦게 오른 정점',
  late_l: (p: { age: number; club: string; ovr: number; at20?: number | undefined }) =>
    `${p.age}세에 ${p.club}에서 최고 OVR ${p.ovr}${eul(p.ovr)} 찍었습니다.${p.at20 ? ` 스무 살 때는 ${p.at20}${was(p.at20)}.` : ''}`,
  climb: '3부에서 빅리그까지',
  climb_l: (p: { l1: string; c1: string; l2: string; c2: string; k: number }) =>
    `${p.l1} ${p.c1}에서 ${p.l2} ${p.c2}까지 ${p.k}년이 걸렸습니다.`,
  nomad: '여러 도시의 선수',
  nomad_l: (p: { first: string; k: number; club?: string | undefined; n: number }) =>
    `${p.first}에서 시작해 ${p.k}개 팀에서 뛰었습니다.${p.club ? ` 가장 오래 머문 곳은 ${p.club}, ${p.n}시즌이었습니다.` : ''}`,
  cap0: '소속팀의 이름으로',
  cap0_l: (p: { apps: number; k: number; club: string }) =>
    `A매치 기록은 없습니다. 소속팀에서 ${p.apps}경기를 뛰었고, 그중 ${p.k}경기가 ${p.club}에서였습니다.`,

  // ── 한 팀 · 돌아온 팀 ──
  oneCup: '한 팀에서만 든 우승컵',
  oneCup_l: (p: { club: string; n: number; k: number }) =>
    `${p.n}시즌을 모두 ${p.club}에서 뛰었습니다. 그동안 이 팀과 리그 우승을 ${p.k}번 했습니다.`,
  oneNat: '두 벌의 유니폼',
  oneNat_l: (p: { club: string; caps: number }) =>
    `소속팀 유니폼은 ${p.club} 하나였습니다. 다른 한 벌은 대표팀 유니폼, A매치 ${p.caps}경기였습니다.`,
  upTogether: '팀과 함께 올라간 길',
  upTogether_l: (p: { y: number; club: string; l1: string; l2: string; apps: number }) =>
    `${p.y}년 ${p.club}${iGa(p.club)} ${p.l1} 우승으로 승격했습니다. 팀에 남아 ${p.l2}에서도 ${p.apps}경기를 뛰었습니다.`,
  firstHome: '처음 그 라커룸',
  firstHome_l: (p: { club: string; k: number }) =>
    `프로 첫 팀 ${p.club}${eun(p.club)} 마지막 팀이기도 합니다. 그사이 다른 팀 ${cnt(p.k, '곳')}에서 뛰고 돌아왔습니다.`,
  again: '다시 입은 유니폼',
  again_l: (p: { club: string; y1: number; y2: number }) =>
    `${p.y1}년까지 ${p.club}에서 뛰었습니다. 다른 팀을 거쳐 ${p.y2}년에 같은 유니폼을 다시 입었습니다.`,
  homeLeague: '떠났던 리그로',
  homeLeague_l: (p: { l1: string; k: number; l2: string; club: string }) =>
    `${p.l1}에서 시작해 다른 나라에서 ${cnt(p.k, '시즌')}을 뛰었습니다. 마지막 팀은 다시 ${p.l2}, ${p.club}입니다.`,
  twoTeams: '둘로 나뉜 커리어',
  twoTeams_l: (p: { c1: string; a1: number; c2: string; a2: number }) =>
    `프로 팀은 두 곳뿐입니다. ${p.c1}에서 ${p.a1}경기, ${p.c2}에서 ${p.a2}경기를 뛰었습니다.`,
  decade: '열 시즌 쓴 라커',
  decade_l: (p: { club: string; n: number; apps: number; k: number }) =>
    `${p.club}에서 ${p.n}시즌을 보냈습니다. 프로 ${p.apps}경기 가운데 ${p.k}경기가 이 팀에서 나왔습니다.`,
  derby: '더비의 양쪽',
  derby_l: (p: { c1: string; a1: number; c2: string; a2: number }) =>
    `더비에서 맞붙는 두 팀의 유니폼을 모두 입었습니다. ${p.c1}에서 ${p.a1}경기, ${p.c2}에서 ${p.a2}경기입니다.`,
  yearly: '짐을 풀지 않은 선수',
  yearly_l: (p: { n: number; club: string }) =>
    `프로 ${p.n}시즌 동안 한 팀에서 두 시즌을 이어 뛴 적이 없습니다. 마지막 팀은 ${p.club}입니다.`,
  hundredHere: '한 팀에 남긴 백 골',
  hundredHere_l: (p: { club: string; g: number; k: number }) =>
    `${p.club}에서 ${p.g}골을 넣었습니다. 팀을 ${cnt(p.k, '번')} 옮겼지만 가장 많은 골은 이 팀에 있습니다.`,

  // ── 출발 ──
  uni: '대학을 거쳐서',
  uni_l: (p: { k: number; age: number; club: string; n: number }) =>
    `대학에서 ${p.k}시즌을 뛰고 ${p.age}세에 ${p.club}에서 프로가 됐습니다. 그 뒤로 ${cnt(p.n, '시즌')}을 보냈습니다.`,
  teen: '열아홉의 풀시즌',
  teen_l: (p: { club: string; a: number; apps: number }) =>
    `프로 첫해, 열아홉에 ${p.club}에서 ${p.a}경기를 뛰었습니다. 은퇴할 때는 ${p.apps}경기가 됐습니다.`,
  slowStart: '늦게 열린 문',
  slowStart_l: (p: { a: number; apps: number }) =>
    `프로 첫 두 시즌은 합쳐서 ${p.a}경기였습니다. 은퇴할 때는 ${p.apps}경기가 됐습니다.`,
  euroFirst: '첫 계약서는 유럽에서',
  euroFirst_l: (p: { l: string; club: string; k: number }) =>
    `학교를 떠나 들어간 첫 프로팀이 ${p.l} ${p.club}${was(p.club)}. 유럽 리그에서 모두 ${cnt(p.k, '시즌')}을 뛰었습니다.`,
  leap: '한 해 만에 건너뛴 계단',
  leap_l: (p: { y: number; l1: string; c1: string; l2: string; c2: string }) =>
    `${p.y}년에는 ${p.l1} ${p.c1} 선수였습니다. 이듬해에는 ${p.l2} ${p.c2}에서 뛰었습니다.`,
  steps: '한 계단씩',
  steps_l: (p: { l1: string; l2: string; l3: string; k: number }) =>
    `${p.l1}, ${p.l2}, ${p.l3}${eul(p.l3)} 차례로 밟았습니다. 맨 아래에서 맨 위까지 ${p.k}년이 걸렸습니다.`,
  bridge: '징검다리 리그',
  bridge_l: (p: { l1: string; c1: string; y: number; l2: string; c2: string }) =>
    `유럽 첫 팀은 ${p.l1} ${p.c1}${was(p.c1)}. ${p.y}년에는 ${p.l2} ${p.c2}에서 뛰었습니다.`,
  lower: '아래 리그를 지킨 선수',
  lower_l: (p: { ls: string; n: number; apps: number }) =>
    `${p.ls}에서만 ${cnt(p.n, '시즌')}을 뛰었습니다. 모두 ${p.apps}경기입니다.`,
  downMore: '내려가서 찾은 경기',
  downMore_l: (p: { y: number; c1: string; a: number; l: string; c2: string; b: number }) =>
    `${p.y}년 ${p.c1}에서는 ${p.a}경기였습니다. 이듬해 ${p.l} ${p.c2}${ro(p.c2)} 옮겨 ${p.b}경기를 뛰었습니다.`,
  smallAgain: '다시 작은 경기장으로',
  smallAgain_l: (p: { l1: string; c1: string; l2: string; c2: string }) =>
    `${p.l1} ${p.c1}에서 뛰던 선수가 ${p.l2} ${p.c2}에서 선수 생활을 마쳤습니다.`,

  // ── 세계 ──
  bigTour: '빅리그를 돈 선수',
  bigTour_l: (p: { ls: string; k: number }) =>
    `유럽 5대 리그 중 ${p.k}곳에서 뛰었습니다. ${p.ls}입니다.`,
  continents: '네 대륙의 유니폼',
  continents_l: (p: { ls: number; k: number }) =>
    `아시아, 유럽, 북미, 남미 팀에서 모두 뛰었습니다. 거쳐 간 리그는 ${p.ls}개, 팀은 ${p.k}개입니다.`,
  japan: '일본에서 보낸 세월',
  japan_l: (p: { l: string; n: number; apps: number; club: string }) =>
    `${p.l}에서 ${cnt(p.n, '시즌')}, ${p.apps}경기를 뛰었습니다. 그곳에서 가장 오래 뛴 팀은 ${p.club}입니다.`,
  mlsEnd: '북미에서 입은 마지막 유니폼',
  mlsEnd_l: (p: { l: string; club: string; n: number; apps: number }) =>
    `마지막 팀은 ${p.l} ${p.club}입니다. 이 리그에서 ${cnt(p.n, '시즌')}, ${p.apps}경기를 뛰고 마쳤습니다.`,
  saudiEnd: '사막에서 마친 커리어',
  saudiEnd_l: (p: { l: string; club: string; n: number; apps: number }) =>
    `마지막 유니폼은 ${p.l} ${p.club}${was(p.club)}. 이 리그에서 ${cnt(p.n, '시즌')} 동안 ${p.apps}경기를 뛰었습니다.`,
  brazil: '브라질에서 보낸 계절',
  brazil_l: (p: { l: string; n: number; club: string; g?: number; a?: number; cs?: number }) =>
    `${p.l}에서 ${cnt(p.n, '시즌')}을 뛰었습니다. ${p.club}에서 가장 오래 있었고, 이 리그에서 ${p.cs == null ? `${p.g}골 ${p.a}도움을` : `무실점 경기 ${p.cs}번을`} 남겼습니다.`,
  chinaEnd: '중국에서 맞은 마지막 시즌',
  chinaEnd_l: (p: { l: string; club: string; age: number; apps: number }) =>
    `${p.l} ${p.club}에서 마지막 시즌을 보냈습니다. 그해 ${p.age}세였고 ${p.apps}경기를 뛰었습니다.`,
  oneBig: '한 시즌의 빅리그',
  oneBig_l: (p: { y: number; l: string; club: string; apps: number }) =>
    `유럽 5대 리그에서 뛴 해는 ${p.y}년 한 번입니다. ${p.l} ${p.club}에서 ${p.apps}경기에 나섰습니다.`,
  stayMvp: '유럽에 가지 않은 MVP',
  stayMvp_l: (p: { y: number; t: string; n: number }) =>
    `${p.y}년 ${p.t}에 뽑혔습니다. 유럽 리그에서는 뛰지 않았고, 프로 ${p.n}시즌을 모두 그 밖에서 보냈습니다.`,
  homebody: '국경 안의 커리어',
  homebody_l: (p: { n: number; ls: string; k: number }) =>
    `프로 ${p.n}시즌 동안 다른 나라 리그로 나가지 않았습니다. ${p.ls}에서 ${p.k}개 팀을 거쳤습니다.`,
  oneLeague: '한 리그의 사람',
  oneLeague_l: (p: { k: number; l: string; apps: number }) =>
    `${p.k}개 팀을 옮겨 다녔지만 리그는 늘 ${p.l}${was(p.l)}. 모두 ${p.apps}경기입니다.`,
  bigEnd: '빅리그에서 맞은 마지막 날',
  bigEnd_l: (p: { age: number; l: string; club: string; apps: number }) =>
    `${p.age}세에 뛴 마지막 시즌도 ${p.l}${was(p.l)}. ${p.club}에서 ${p.apps}경기를 뛰고 마쳤습니다.`,

  // ── 우승 ──
  single: '단 하나의 우승컵',
  single_l: (p: { y: number; club: string; t: string; n: number }) =>
    `${p.n}시즌 동안 우승은 한 번이었습니다. ${p.y}년 ${p.club}에서 한 ${p.t}입니다.`,
  lastFirst: '마지막 해의 첫 우승',
  lastFirst_l: (p: { n: number; t: string }) =>
    `${p.n}시즌 동안 우승이 없었습니다. 마지막 시즌에 처음으로 ${p.t}을 했습니다.`,
  schoolCup: '학교에서 들었던 우승컵',
  schoolCup_l: (p: { y: number; t: string; n: number; apps: number }) =>
    `마지막 우승은 ${p.y}년 ${p.t}입니다. 프로에서는 우승 없이 ${p.n}시즌, ${p.apps}경기를 뛰었습니다.`,
  natOnly: '메달은 대표팀에서',
  natOnly_l: (p: { y: number; t: string; n: number }) =>
    `프로 팀에서는 ${p.n}시즌 동안 우승이 없었습니다. 대표팀에서는 ${p.y}년 ${p.t}이 있습니다.`,
  treble: '컵이 세 개였던 해',
  treble_l: (p: { y: number; club: string; k: number }) =>
    `${p.y}년 ${p.club}에서 리그, 국내 컵, 대륙 대회를 모두 우승했습니다. 프로 통산 우승은 ${p.k}번입니다.`,
  double: '리그와 컵을 함께 든 해',
  double_l: (p: { y: number; club: string; t1: string; t2: string }) =>
    `${p.y}년 ${p.club}에서 리그와 컵을 모두 들었습니다. ${p.t1}, 그리고 ${p.t2}입니다.`,
  threeInRow: '연달아 든 우승컵',
  threeInRow_l: (p: { y1: number; y2: number; club: string; l: string }) =>
    `${p.y1}년부터 ${p.y2}년까지 ${p.club}에서 ${p.l} 우승을 한 번도 놓치지 않았습니다.`,
  manyLands: '나라마다 하나씩',
  manyLands_l: (p: { ls: string; k: number }) =>
    `${p.ls}${p.k > 4 ? ' 등에서' : '에서'} 우승을 해 봤습니다. 서로 다른 ${p.k}개 나라의 리그입니다.`,
  lowHigh: '아래에서도 위에서도 우승',
  lowHigh_l: (p: { y1: number; t1: string; y2: number; t2: string }) =>
    `${p.y1}년 ${p.t1}, ${p.y2}년 ${p.t2}. 리그의 높이는 달랐지만 둘 다 우승이었습니다.`,
  ucl: '유럽 정상의 밤',
  ucl_l: (p: { y: number; club: string; t: string; age: number }) =>
    `${p.y}년 ${p.club}에서 ${p.t}을 했습니다. ${p.age}세 시즌이었습니다.`,
  acle: '아시아 정상의 밤',
  acle_l: (p: { y: number; club: string; t: string; apps: number }) =>
    `${p.y}년 ${p.club}에서 ${p.t}을 했습니다. 이 팀에서 모두 ${p.apps}경기를 뛰었습니다.`,
  americas: '아메리카에서 든 컵',
  americas_l: (p: { y: number; club: string; t: string; age: number }) =>
    `${p.y}년 ${p.club}에서 ${p.t}을 했습니다. ${p.age}세 시즌이었습니다.`,
  thursday: '유럽의 또 다른 컵',
  thursday_l: (p: { y: number; club: string; t: string }) =>
    `${p.y}년 ${p.club}에서 ${p.t}을 했습니다. UEFA 챔피언스리그 우승은 없었습니다.`,
  cupMan: '리그만 빼고',
  cupMan_l: (p: { k: number; n: number }) =>
    `프로에서 국내 컵은 ${p.k}번 들었습니다. 리그 우승은 ${p.n}시즌 동안 없었습니다.`,
  second: '2위로 끝난 해들',
  second_l: (p: { k: number }) =>
    `소속팀이 리그 2위로 마친 시즌이 ${p.k}번 있었습니다. 1위로 마친 시즌은 없었습니다.`,
  lateCup: '서른 넘어 든 첫 컵',
  lateCup_l: (p: { age: number; club: string; t: string; k: number }) =>
    `프로 첫 우승은 ${p.age}세, ${p.club}에서 한 ${p.t}입니다. 프로 ${p.k}번째 시즌이었습니다.`,
  oldCup: '가장 늦은 우승컵',
  oldCup_l: (p: { age: number; club: string; t: string }) =>
    `${p.age}세에 ${p.club}에서 ${p.t}을 했습니다. 마지막으로 든 우승컵입니다.`,
  clubWorld: '세계 대회에서 이긴 팀',
  clubWorld_l: (p: { y: number; club: string; t: string }) =>
    `${p.y}년 ${p.club} 소속으로 ${p.t}을 했습니다. 여러 대륙의 우승팀이 모인 대회였습니다.`,
  winMove: '우승하고 옮긴 팀',
  winMove_l: (p: { y: number; c1: string; c2: string; k: number }) =>
    `리그에서 우승한 다음 시즌에 팀을 옮긴 일이 ${p.k}번 있었습니다. 마지막은 ${p.y}년, ${p.c1}에서 ${p.c2}${ro(p.c2)} 옮긴 때입니다.`,
  oftenCup: '컵이 없는 해가 드물었다',
  oftenCup_l: (p: { n: number; k: number }) =>
    `프로 ${p.n}시즌 가운데 ${p.k}시즌에 우승이 있었습니다.`,

  // ── 대표팀 ──
  worldCup: '세계 정상에 선 해',
  worldCup_l: (p: { y: number; t: string; caps: number }) =>
    `${p.y}년 대표팀에서 ${p.t}을 했습니다. A매치는 모두 ${p.caps}경기였습니다.`,
  noWorldCup: '한 대회만 비어 있다',
  noWorldCup_l: (p: { caps: number; wc: string }) =>
    `A매치 ${p.caps}경기를 뛰었습니다. ${p.wc} 본선 출전 기록은 없습니다.`,
  wcGoal: '본선에서 넣은 골',
  wcGoal_l: (p: { y: number; wc: string; caps: number }) =>
    `${p.y}년 ${p.wc} 본선에서 골을 넣었습니다. A매치는 모두 ${p.caps}경기였습니다.`,
  fewCaps: '손에 꼽는 A매치',
  fewCaps_l: (p: { caps: number; apps: number }) =>
    `A매치는 ${p.caps}경기였습니다. 소속팀에서는 ${p.apps}경기를 뛰었습니다.`,
  lateCap: '늦게 온 첫 소집',
  lateCap_l: (p: { age: number; caps: number; club: string }) =>
    `${p.age}세, ${p.club}에서 뛰던 해에 A매치에 데뷔했습니다. A매치는 모두 ${p.caps}경기입니다.`,
  teenCap: '일찍 받은 대표팀 유니폼',
  teenCap_l: (p: { age: number; caps: number }) =>
    `${p.age}세에 A매치에 데뷔했습니다. 은퇴할 때까지 ${p.caps}경기를 뛰었습니다.`,
  captain: '완장을 받은 해',
  captain_l: (p: { y: number; caps: number; club: string }) =>
    `${p.y}년, ${p.club}에서 뛰던 해에 대표팀 주장이 됐습니다. A매치는 모두 ${p.caps}경기입니다.`,
  century: 'A매치 백 경기',
  century_l: (p: { caps: number; g: number }) =>
    `A매치 ${p.caps}경기를 뛰었습니다.${p.g ? ` 대표팀에서 넣은 골은 ${p.g}골입니다.` : ''}`,
  lowerCap: '2부에서 간 대표팀',
  lowerCap_l: (p: { y: number; l: string; club: string; caps: number }) =>
    `${p.y}년 ${p.l} ${p.club} 선수로 A매치에 데뷔했습니다. 모두 ${p.caps}경기를 뛰었습니다.`,
  natCup: '대표팀과 든 대륙의 컵',
  natCup_l: (p: { y: number; t: string; age: number }) =>
    `${p.y}년 대표팀에서 ${p.t}을 했습니다. ${p.age}세 시즌이었습니다.`,
  goldFlow: '금메달과 이어진 시즌',
  goldFlow_l: (p: { y: number; t: string; n: number }) =>
    `${p.y}년 ${p.t}을 땄습니다. 군 복무로 비운 시즌 없이 프로 ${p.n}시즌을 이어 뛰었습니다.`,
  olympic: '올림픽 시상대',
  olympic_l: (p: { y: number; t: string; age: number }) =>
    `${p.y}년, ${p.age}세 시즌에 ${p.t}을 목에 걸었습니다.`,
  natFarewell: '두 번의 은퇴 경기',
  natFarewell_l: (p: { caps: number; club: string }) =>
    `은퇴 경기를 두 번 치렀습니다. A매치 ${p.caps}경기를 뛴 대표팀에서 한 번, ${p.club} 홈구장에서 한 번입니다.`,
  natScorer: '대표팀에서 더 불린 이름',
  natScorer_l: (p: { g: number; caps: number }) =>
    `A매치 ${p.caps}경기에서 ${p.g}골을 넣었습니다. 두 경기에 한 골이 넘습니다.`,

  // ── 골키퍼 ──
  gk40: '마흔 넘긴 골문',
  gk40_l: (p: { age: number; club: string; apps: number; cs: number }) =>
    `${p.age}세에도 ${p.club} 골문에 섰습니다. 그 시즌 ${p.apps}경기 가운데 ${p.cs}경기를 무실점으로 마쳤습니다.`,
  gkWall: '가장 단단했던 골문',
  gkWall_l: (p: { y: number; club: string; apps: number; cs: number }) =>
    `${p.y}년 ${p.club}에서 ${p.apps}경기 중 ${p.cs}경기를 무실점으로 막았습니다.`,
  gkBallon: '골키퍼가 오른 후보 명단',
  gkBallon_l: (p: { y: number; r: number; cs: number }) =>
    `${p.y}년 발롱도르 후보 30인에 골키퍼로 올라 ${p.r}위를 했습니다. 통산 무실점은 ${p.cs}경기입니다.`,
  gkAssist: '골키퍼의 도움 기록',
  gkAssist_l: (p: { apps: number; a: number }) =>
    `골문을 지키며 ${p.apps}경기를 뛰었습니다. 기록지에는 도움 ${p.a}개도 있습니다.`,
  gkNoCap: '대표팀 밖의 골문',
  gkNoCap_l: (p: { cs: number; apps: number }) =>
    `소속팀에서 ${p.apps}경기를 뛰며 ${p.cs}경기를 무실점으로 막았습니다. A매치 출전은 없었습니다.`,
  gkWait: '차례를 기다린 골키퍼',
  gkWait_l: (p: { y: number; club: string; a: number; k: number }) =>
    `${p.y}년 ${p.club}에서는 ${p.a}경기에만 나섰습니다. 그 뒤로 골문에 선 경기는 ${p.k}경기입니다.`,
  gkAward: '상을 모은 골키퍼',
  gkAward_l: (p: { k: number; y: number; t: string }) =>
    `리그 최고 골키퍼 상을 ${p.k}번 받았습니다. 처음은 ${p.y}년 ${p.t}${was(p.t)}.`,
  gkMove: '골대를 옮겨 다닌 골키퍼',
  gkMove_l: (p: { k: number; ls: number; cs: number }) =>
    `${p.ls}개 리그, ${p.k}개 팀의 골문을 지켰습니다. 무실점 경기는 모두 ${p.cs}번입니다.`,
  gkNat: '대표팀의 뒷문',
  gkNat_l: (p: { caps: number; cs: number }) =>
    `골키퍼로 A매치 ${p.caps}경기를 뛰었습니다. 소속팀에서 남긴 무실점은 ${p.cs}경기입니다.`,

  gkYoung: '스무 살의 골문',
  gkYoung_l: (p: { age: number; club: string; a: number; cs: number }) =>
    `${p.age}세에 ${p.club} 골문을 ${p.a}경기 지켰습니다. 그해 무실점은 ${p.cs}경기입니다.`,
  gkLate: '서른넷 넘어 더 단단해진 골문',
  gkLate_l: (p: { age: number; club: string; cs: number }) =>
    `무실점 경기가 가장 많았던 해는 ${p.age}세 때입니다. ${p.club}에서 ${p.cs}번 골문을 잠갔습니다.`,
  gkHome: '한 팀의 골문을 오래 지키다',
  gkHome_l: (p: { club: string; n: number; apps: number }) =>
    `${p.club} 골문을 ${p.n}시즌, ${p.apps}경기 동안 지켰습니다.`,

  // ── 수비수 ──
  dfGoals: '골 넣는 수비수',
  dfGoals_l: (p: { apps: number; g: number; best: number; y: number }) =>
    `수비수로 ${p.apps}경기를 뛰며 ${p.g}골을 넣었습니다. ${p.y}년에는 한 시즌에 ${p.best}골이었습니다.`,
  dfNoGoal: '골이 드물었던 수비수',
  dfNoGoal_l: (p: { apps: number; g: number; cs: number }) =>
    `프로 ${p.apps}경기에서 넣은 골은 ${p.g ? `${p.g}골뿐입니다` : '없습니다'}. 무실점으로 끝난 경기는 ${p.cs}번입니다.`,
  dfWing: '옆줄에서 올린 도움',
  dfWing_l: (p: { a: number; y: number; best: number }) =>
    `측면 수비수로 도움 ${p.a}개를 남겼습니다. 가장 많았던 해는 ${p.y}년, ${p.best}개입니다.`,
  dfBallon: '수비수가 오른 후보 명단',
  dfBallon_l: (p: { y: number; r: number; club: string }) =>
    `${p.y}년 ${p.club}의 수비수로 발롱도르 후보 30인에 올랐습니다. 순위는 ${p.r}위였습니다.`,
  dfAward: '리그 최고의 수비수',
  dfAward_l: (p: { y: number; t: string; club: string }) =>
    `${p.y}년 ${p.club}에서 ${p.t} 상을 받았습니다.`,
  dfMvp: '수비수가 받은 MVP',
  dfMvp_l: (p: { y: number; t: string; g: number }) =>
    `${p.y}년 수비수로 ${p.t}에 뽑혔습니다. 그해 넣은 골은 ${p.g ? `${p.g}골이었습니다` : '없었습니다'}.`,
  dfOld: '서른여덟 넘긴 수비수',
  dfOld_l: (p: { age: number; club: string; apps: number }) =>
    `${p.age}세 시즌에도 ${p.club} 수비수로 ${p.apps}경기를 뛰었습니다.`,
  dfWall: '뒷문이 잠긴 해',
  dfWall_l: (p: { y: number; club: string; cs: number }) =>
    `${p.y}년 ${p.club} 수비수로 뛰며 무실점 경기를 ${p.cs}번 만들었습니다. 가장 많았던 해입니다.`,
  dfNatGoal: '수비수의 A매치 골',
  dfNatGoal_l: (p: { caps: number; g: number }) =>
    `대표팀 수비수로 ${p.caps}경기에 나서 ${p.g}골을 넣었습니다.`,

  dfYoung: '스무 살의 수비 라인',
  dfYoung_l: (p: { age: number; club: string; a: number; apps: number }) =>
    `${p.age}세에 ${p.club} 수비수로 한 시즌 ${p.a}경기를 뛰었습니다. 프로 통산은 ${p.apps}경기까지 갔습니다.`,
  dfFirstGoal: '첫 골까지 백 경기',
  dfFirstGoal_l: (p: { y: number; k: number; club: string }) =>
    `프로 첫 골은 ${p.y}년 ${p.club}에서 나왔습니다. 그 전까지 ${p.k}경기를 골 없이 뛴 수비수였습니다.`,
  dfBothWays: '골도 도움도 남긴 수비수',
  dfBothWays_l: (p: { y: number; club: string; g: number; a: number }) =>
    `${p.y}년 ${p.club} 수비수로 ${p.g}골 ${p.a}도움을 올렸습니다. 한 시즌 기록입니다.`,

  // ── 미드필더 ──
  mfPass: '골보다 패스',
  mfPass_l: (p: { a: number; g: number }) =>
    `미드필더로 도움 ${p.a}개를 남겼습니다. 넣은 골 ${p.g}골의 두 배가 넘습니다.`,
  mfGoals: '백 골을 넣은 미드필더',
  mfGoals_l: (p: { g: number; best: number; y: number }) =>
    `미드필더로 뛰며 프로에서 ${p.g}골을 넣었습니다. 가장 많이 넣은 해는 ${p.y}년, ${p.best}골입니다.`,
  mfQuiet: '기록지에 작게 남은 미드필더',
  mfQuiet_l: (p: { apps: number; g: number; a: number }) =>
    `프로 ${p.apps}경기에서 ${p.g}골 ${p.a}도움을 남겼습니다. 골과 도움을 합쳐도 일곱 경기에 하나가 안 됩니다.`,
  mfTenTen: '열 골과 열 도움의 해',
  mfTenTen_l: (p: { y: number; club: string; g: number; a: number }) =>
    `${p.y}년 ${p.club} 중원에서 ${p.g}골 ${p.a}도움을 올렸습니다.`,
  mfAward: '허리에서 받은 상',
  mfAward_l: (p: { y: number; t: string; k: number }) =>
    `${p.y}년 ${p.t} 상을 받았습니다. 프로에서 받은 개인상은 모두 ${cnt(p.k, '개')}입니다.`,
  dmGoals: '뒤에서 올라온 골',
  dmGoals_l: (p: { apps: number; g: number }) =>
    `수비형 미드필더로 ${p.apps}경기를 뛰며 ${p.g}골을 넣었습니다.`,
  mfRating: '평점이 말해 주는 선수',
  mfRating_l: (p: { r: string; k: number; n: number }) =>
    `프로 ${p.n}시즌 중 ${p.k}시즌의 평점이 7.5 이상이었습니다. 가장 높았던 해는 ${p.r}점입니다.`,

  mfScorer: '미드필더 득점왕',
  mfScorer_l: (p: { y: number; t: string; g: number }) =>
    `${p.y}년 미드필더로 ${p.g}골을 넣고 ${p.t}에 올랐습니다.`,
  mfEven: '골과 도움이 나란한 선수',
  mfEven_l: (p: { g: number; a: number }) =>
    `미드필더로 ${p.g}골을 넣고 ${p.a}골을 도왔습니다. 두 숫자가 거의 같습니다.`,
  mfTenAssists: '해마다 열 도움',
  mfTenAssists_l: (p: { y1: number; y2: number; k: number }) =>
    `${p.y1}년부터 ${p.y2}년까지 ${p.k}시즌을 이어서 도움 열 개를 채웠습니다.`,
  mfNat: '대표팀의 허리',
  mfNat_l: (p: { caps: number; club: string }) =>
    `미드필더로 A매치 ${p.caps}경기를 뛰었습니다. 소속팀에서는 ${p.club}에서 가장 오래 뛰었습니다.`,

  // ── 공격수 ──
  fwNoTitle: '우승하지 못한 득점왕',
  fwNoTitle_l: (p: { y: number; t: string; g: number }) =>
    `${p.y}년 ${p.g}골로 ${p.t}에 올랐습니다. 프로 리그 우승은 한 번도 없었습니다.`,
  fwDrought: '골이 멈췄던 해',
  fwDrought_l: (p: { y1: number; g1: number; y2: number; g2: number }) =>
    `${p.y1}년에는 ${p.g1 ? `${p.g1}골에 그쳤습니다` : '한 골도 넣지 못했습니다'}. ${p.y2}년에는 ${p.g2}골을 넣었습니다.`,
  fwLeagues: '리그마다 넣은 골',
  fwLeagues_l: (p: { k: number; g: number }) =>
    `서로 다른 ${p.k}개 리그 팀에서 골을 넣었습니다. 프로 통산 ${p.g}골입니다.`,
  fwLateBest: '서른셋 이후의 최다 골',
  fwLateBest_l: (p: { age: number; club: string; g: number }) =>
    `한 시즌 최다 골은 ${p.age}세에 나왔습니다. ${p.club}에서 넣은 ${p.g}골입니다.`,
  fwYoung: '스무 살의 두 자릿수 골',
  fwYoung_l: (p: { age: number; club: string; g: number; total: number }) =>
    `${p.age}세에 ${p.club}에서 ${p.g}골을 넣었습니다. 그렇게 시작한 골은 프로 ${p.total}골까지 갔습니다.`,
  fwEuro: '유럽에서 가장 많이 넣은 해',
  fwEuro_l: (p: { y: number; club: string; g: number; t: string }) =>
    `${p.y}년 ${p.club}에서 ${p.g}골을 넣고 ${p.t}${eul(p.t)} 받았습니다.`,
  fwTwoBoots: '두 리그의 득점왕',
  fwTwoBoots_l: (p: { t1: string; y1: number; t2: string; y2: number }) =>
    `${p.y1}년 ${p.t1}, ${p.y2}년 ${p.t2}. 서로 다른 두 리그에서 골을 가장 많이 넣었습니다.`,
  fwOld: '서른여덟 넘어 넣은 골',
  fwOld_l: (p: { age: number; club: string; g: number }) =>
    `${p.age}세 시즌에 ${p.club}에서 ${p.g}골을 넣었습니다. 통산 기록에 마지막으로 더한 두 자릿수 골입니다.`,
  fwTen: '해마다 두 자릿수 골',
  fwTen_l: (p: { y1: number; y2: number; k: number }) =>
    `${p.y1}년부터 ${p.y2}년까지 ${p.k}시즌을 이어서 열 골 이상 넣었습니다.`,

  fwHelper: '도움이 골보다 많았던 해',
  fwHelper_l: (p: { y: number; club: string; g: number; a: number }) =>
    `${p.y}년 공격수로 ${p.club}에서 ${p.g}골 ${p.a}도움을 올렸습니다. 도움이 골보다 많았던 시즌입니다.`,

  // ── 개인상 ──
  ballon: '발롱도르를 받은 해',
  ballon_l: (p: { y: number; club: string; age: number }) =>
    `${p.y}년 ${p.club}에서 뛰며 발롱도르를 받았습니다. ${p.age}세 시즌이었습니다.`,
  ballonNear: '한 걸음 앞의 발롱도르',
  ballonNear_l: (p: { y: number; r: number }) =>
    `${p.y}년 발롱도르 ${p.r}위에 올랐습니다. 1위에 오른 해는 없었습니다.`,
  nominee: '후보 서른 명에 든 해',
  nominee_l: (p: { y: number; r: number; k: number }) =>
    `발롱도르 후보 30인에 ${cnt(p.k, '번')} 들었습니다. 순위는 ${p.y}년 ${p.r}위가 가장 높았습니다.`,
  bestXi: '베스트 11의 단골',
  bestXi_l: (p: { k: number }) =>
    `시즌 베스트 11에 ${p.k}번 뽑혔습니다. 리그 MVP는 한 번도 받지 않았습니다.`,
  mvpMove: 'MVP를 받고 옮긴 팀',
  mvpMove_l: (p: { y: number; t: string; c1: string; c2: string }) =>
    `${p.y}년 ${p.c1}에서 ${p.t}에 뽑혔습니다. 다음 시즌에는 ${p.c2} 선수였습니다.`,
  noAward: '개인상 없이 뛴 선수',
  noAward_l: (p: { n: number; apps: number }) =>
    `개인상은 하나도 없습니다. 프로 ${p.n}시즌 동안 ${p.apps}경기를 뛰었습니다.`,
  schoolAward: '상은 학교에 남았다',
  schoolAward_l: (p: { t: string; y: number; apps: number }) =>
    `개인상은 ${p.y}년 학교 때의 ${p.t}${iGa(p.t)} 마지막입니다. 프로에서는 상 없이 ${p.apps}경기를 뛰었습니다.`,
  oldAward: '서른다섯 넘어 받은 상',
  oldAward_l: (p: { age: number; club: string; t: string }) =>
    `${p.age}세에 ${p.club}에서도 개인상을 받았습니다. 마지막 상은 ${p.t}입니다.`,
  puskas: '상이 된 한 골',
  puskas_l: (p: { y: number; club: string; t: string }) =>
    `${p.y}년 ${p.club}에서 넣은 골로 ${p.t} 상을 받았습니다.`,
  twoMvp: '두 리그의 MVP',
  twoMvp_l: (p: { t1: string; y1: number; t2: string; y2: number }) =>
    `${p.y1}년 ${p.t1}, ${p.y2}년 ${p.t2}. 서로 다른 두 리그에서 최고 선수 상을 받았습니다.`,
  young: '신인상 다음의 시간',
  young_l: (p: { y: number; t: string; k: number }) =>
    `${p.y}년 ${p.t}${eul(p.t)} 받았습니다. 그 뒤로 ${p.k}경기를 더 뛰었습니다.`,
  assistKing: '도움왕이 익숙한 선수',
  assistKing_l: (p: { k: number; a: number }) =>
    `리그 도움왕을 ${p.k}번 했습니다. 프로 통산 도움은 ${p.a}개입니다.`,

  // ── 시간의 모양 ──
  early: '일찍 온 정점',
  early_l: (p: { ovr: number; age: number; k: number }) =>
    `최고 OVR ${p.ovr}${eun(p.ovr)} ${p.age}세에 나왔습니다. 그 뒤로 ${p.k}시즌을 더 뛰었습니다.`,
  stopTop: '가장 높은 곳에서 멈추다',
  stopTop_l: (p: { ovr: number; age: number }) =>
    `마지막 시즌의 OVR ${p.ovr}${iGa(String(p.ovr))} 가장 높은 숫자였습니다. ${p.age}세에 은퇴했습니다.`,
  shortCups: '짧게 뛰고 많이 든 선수',
  shortCups_l: (p: { age: number; n: number; k: number }) =>
    `${p.age}세에 은퇴했습니다. 프로는 ${p.n}시즌, 우승은 ${p.k}번이었습니다.`,
  shortNat: '일찍 벗은 대표팀 유니폼',
  shortNat_l: (p: { age: number; caps: number }) =>
    `${p.age}세에 은퇴했습니다. 그때 이미 A매치 ${p.caps}경기를 뛴 선수였습니다.`,
  flat: '같은 높이로 십 년',
  flat_l: (p: { y1: number; y2: number; lo: number; hi: number }) =>
    `${p.y1}년부터 ${p.y2}년까지 OVR은 ${p.lo}에서 ${p.hi} 사이였습니다. 크게 오르지도 내리지도 않았습니다.`,
  gapYear: '거의 비어 있던 한 해',
  gapYear_l: (p: { y: number; a: number; b: number }) =>
    `${p.y}년에는 ${p.a}경기에만 나섰습니다. 이듬해에는 ${p.b}경기를 뛰었습니다.`,
  iron: '한 해도 비우지 않은 선수',
  iron_l: (p: { n: number; lo: number }) =>
    `프로 ${p.n}시즌 가운데 가장 적게 뛴 해가 ${p.lo}경기였습니다.`,
  growth: '가장 멀리 온 선수',
  growth_l: (p: { a: number; b: number; k: number }) =>
    `첫 시즌의 OVR은 ${p.a}${was(p.a)}. 가장 높았을 때는 ${p.b}, 모두 ${p.k}만큼 올랐습니다.`,
  humble: '숫자보다 오래',
  humble_l: (p: { ovr: number; n: number; apps: number }) =>
    `OVR은 ${p.ovr}${eul(p.ovr)} 넘은 적이 없습니다. 그래도 프로에서 ${p.n}시즌, ${p.apps}경기를 뛰었습니다.`,
  lastBest: '마지막이 가장 좋았다',
  lastBest_l: (p: { r: string; apps: number; club: string }) =>
    `마지막 시즌 ${p.club}에서 ${p.apps}경기, 평점 ${p.r}점. 프로에서 가장 높은 평점이었습니다.`,
  lastQuiet: '조용한 마지막 시즌',
  lastQuiet_l: (p: { club: string; a: number; apps: number }) =>
    `마지막 시즌은 ${p.club}에서 ${p.a}경기였습니다. 프로 통산은 ${p.apps}경기입니다.`,
  lastFull: '마지막까지 풀시즌',
  lastFull_l: (p: { age: number; club: string; a: number }) =>
    `${p.age}세에 맞은 마지막 시즌에도 ${p.club}에서 ${p.a}경기를 뛰었습니다.`,
  oldest: '마흔넷을 넘긴 그라운드',
  oldest_l: (p: { age: number; y1: number; y2: number }) =>
    `${p.y1}년에 시작한 프로 생활을 ${p.y2}년까지 이어 갔습니다. 은퇴한 나이는 ${p.age}세입니다.`,
  secondWind: '서른넷 넘어 쓴 최고 평점',
  secondWind_l: (p: { age: number; club: string; r: string }) =>
    `가장 높은 시즌 평점은 ${p.age}세에 나왔습니다. ${p.club}에서 받은 ${p.r}점입니다.`,

  // ── 짧은 커리어(서른 전후까지) ──
  yOneClub: '첫 팀이 전부였던 몇 해',
  yOneClub_l: (p: { club: string; n: number; age: number }) =>
    `프로 팀은 ${p.club} 한 곳입니다. ${cnt(p.n, '시즌')}을 뛰고 ${p.age}세에 은퇴했습니다.`,
  yHurry: '바쁘게 옮긴 몇 해',
  yHurry_l: (p: { n: number; k: number; club: string }) =>
    `프로 ${p.n}시즌 동안 ${p.k}개 팀에서 뛰었습니다. 마지막은 ${p.club}입니다.`,
  yBig: '젊은 날의 빅리그',
  yBig_l: (p: { y: number; l: string; club: string; age: number }) =>
    `${p.y}년 ${p.l} ${p.club}에서 빅리그를 밟았습니다. 은퇴한 나이는 ${p.age}세입니다.`,
  yCupless: '첫 우승컵을 들기 전에',
  yCupless_l: (p: { n: number; age: number }) =>
    `프로에서 ${cnt(p.n, '시즌')}을 뛰었습니다. 프로 우승 없이 ${p.age}세에 은퇴했습니다.`,
  yCup: '젊은 날의 우승컵',
  yCup_l: (p: { y: number; club: string; t: string; age: number }) =>
    `${p.y}년 ${p.club}에서 ${p.t}을 했습니다. ${p.age}세에 은퇴하기 전에 든 프로 첫 우승컵입니다.`,
  yClimb: '오르막에서 멈춘 길',
  yClimb_l: (p: { l1: string; l2: string; club: string; age: number }) =>
    `${p.l1}에서 시작해 ${p.l2}까지 올라갔습니다. ${p.age}세, ${p.club}에서 은퇴했습니다.`,
  ySchool: '학교에서 더 오래 뛴 선수',
  ySchool_l: (p: { s: number; n: number }) =>
    `학교에서 ${p.s}시즌, 프로에서 ${cnt(p.n, '시즌')}을 뛰었습니다. 학교 운동장에서 보낸 시간이 더 깁니다.`,
  yLow: '아래 리그에서 보낸 젊은 날',
  yLow_l: (p: { ls: string; n: number; apps: number }) =>
    `${p.ls}에서 ${cnt(p.n, '시즌')}을 뛰었습니다. 1부 리그 기록 없이 ${p.apps}경기로 마쳤습니다.`,
  yGrow: '짧은 동안 훌쩍 자란 선수',
  yGrow_l: (p: { a: number; b: number; age: number }) =>
    `첫 시즌의 OVR은 ${p.a}${was(p.a)}. ${p.age}세에 은퇴할 때까지 최고 ${p.b}${jongOf(String(p.b)) > 0 && jongOf(String(p.b)) !== 8 ? '으로' : '로'} 올랐습니다.`,
  yAward: '상을 받고 일찍 떠난 선수',
  yAward_l: (p: { y: number; t: string; k: number; age: number }) =>
    `${p.y}년 ${p.t}${eul(p.t)} 포함해 개인상이 ${cnt(p.k, '개')} 있습니다. 은퇴한 나이는 ${p.age}세입니다.`,
  yBusy: '몇 해에 몰아 뛴 경기',
  yBusy_l: (p: { n: number; apps: number; avg: number }) =>
    `프로는 ${p.n}시즌뿐이지만 ${p.apps}경기를 뛰었습니다. 한 시즌에 ${p.avg}경기꼴입니다.`,
  yBench: '자리를 기다린 몇 해',
  yBench_l: (p: { n: number; apps: number; best: number }) =>
    `프로 ${p.n}시즌 동안 ${p.apps}경기에 나섰습니다. 가장 많이 뛴 해가 ${p.best}경기였습니다.`,
  yAbroad: '국경을 넘어 본 젊은 날',
  yAbroad_l: (p: { l1: string; y: number; l2: string; club: string }) =>
    `${p.l1}에서 시작해 ${p.y}년에 ${p.l2} ${p.club}에서 뛰었습니다. 처음 나간 다른 나라 리그였습니다.`,
  yReturn: '일찍 돌아온 선수',
  yReturn_l: (p: { l: string; club: string; k: number }) =>
    `다른 나라에서 ${cnt(p.k, '시즌')}을 뛰었습니다. 그리고 ${p.l} ${p.club}에서 선수 생활을 마쳤습니다.`,
  yService: '전역하고 얼마 뒤',
  yService_l: (p: { y: number; k: number; apps: number }) =>
    `군 복무는 ${p.y}년에 끝났습니다. 그 뒤로 ${cnt(p.k, '시즌')}, ${p.apps}경기를 더 뛰고 은퇴했습니다.`,
  yGoals: '짧게 뛰고 많이 넣은 선수',
  yGoals_l: (p: { age: number; g: number; apps: number }) =>
    `${p.age}세에 은퇴할 때까지 ${p.apps}경기에서 ${p.g}골을 넣었습니다.`,
  yMakers: '짧게 뛰고 많이 도운 선수',
  yMakers_l: (p: { age: number; a: number; apps: number }) =>
    `${p.age}세에 은퇴할 때까지 ${p.apps}경기에서 도움 ${p.a}개를 남겼습니다.`,
  yLocks: '짧은 시간에 잠근 골문',
  yLocks_l: (p: { age: number; cs: number; apps: number }) =>
    `${p.age}세에 은퇴할 때까지 ${p.apps}경기 가운데 ${p.cs}경기를 무실점으로 끝냈습니다.`,
  yBack: '젊은 수비수의 무실점',
  yBack_l: (p: { age: number; cs: number; club: string }) =>
    `수비수로 뛰며 무실점 경기를 ${p.cs}번 치렀습니다. ${p.age}세, ${p.club}에서 은퇴했습니다.`,

  // ── 군 복무 ──
  sangmuAward: '상무에서 받은 상',
  sangmuAward_l: (p: { y: number; t: string; k: number }) =>
    `${p.y}년 상무에서 뛰며 받은 상은 ${p.t}입니다. 전역한 뒤에는 ${p.k}경기를 더 뛰었습니다.`,
  serve: '군 복무로 비운 시즌',
  serve_l: (p: { y: number; k: number; apps: number }) =>
    `${p.y}년부터 현역 복무로 ${cnt(p.k, '시즌')}을 비웠습니다. 돌아와서 ${p.apps}경기를 더 뛰었습니다.`,
  sangmuBest: '상무에서 나온 최고 평점',
  sangmuBest_l: (p: { y: number; r: string }) =>
    `가장 높은 시즌 평점은 상무에서 나왔습니다. ${p.y}년 ${p.r}점입니다.`,

  // ── 이야기 ──
  rehabShort: '재활 뒤의 짧은 시간',
  rehabShort_l: (p: { y: number; apps: number }) =>
    `${p.y}년에 재활을 마치고 돌아왔습니다. 이듬해부터 뛴 경기는 ${p.apps}경기입니다.`,
  rivalWin: '라이벌과 다툰 한 자리',
  rivalWin_l: (p: { y: number; caps: number }) =>
    `${p.y}년, 라이벌과 다투던 대표팀 자리를 얻었습니다. A매치는 모두 ${p.caps}경기입니다.`,
  rivalMate: '라이벌이 룸메이트가 됐다',
  rivalMate_l: (p: { y: number; k: number }) =>
    `${p.y}년, 라이벌에게 먼저 손을 내밀어 대표팀 룸메이트가 됐습니다. 그 뒤로 프로에서 ${p.k}경기를 더 뛰었습니다.`,
  letter: '꼬마 팬에게 쓴 답장',
  letter_l: (p: { y: number; apps: number }) =>
    `${p.y}년, 첫 경기를 앞둔 꼬마 팬에게 답장을 썼습니다. 그 뒤로 ${p.apps}경기를 더 뛰었습니다.`,
  scandalOver: '소문이 가라앉은 뒤',
  scandalOver_l: (p: { y: number; apps: number }) =>
    `사생활 논란은 ${p.y}년에 가라앉았습니다. 그 뒤로 ${p.apps}경기를 더 뛰었습니다.`,
  scandalTag: '꼬리표를 달고 뛴 경기',
  scandalTag_l: (p: { y: number; apps: number }) =>
    `${p.y}년에는 사생활 탓이라는 꼬리표가 붙었습니다. 그 뒤로도 ${p.apps}경기를 뛰었습니다.`,
  mentorGo: '은사의 전화를 받은 해',
  mentorGo_l: (p: { y: number; k: number }) =>
    `${p.y}년, 팀을 옮기는 은사가 같이 가자고 했고 그러겠다고 답했습니다. 그 뒤로 프로에서 ${cnt(p.k, '시즌')}을 더 뛰었습니다.`,
  mentorStay: '은사를 보내고 남은 선수',
  mentorStay_l: (p: { y: number; club: string; apps: number }) =>
    `${p.y}년, 떠나는 은사를 따라가지 않고 ${p.club}에 남았습니다. 이 팀에서 모두 ${p.apps}경기를 뛰었습니다.`,
  euroSick: '고향 음식이 생각나던 밤',
  euroSick_l: (p: { y: number; club: string; k: number }) =>
    `${p.y}년 ${p.club}에서 향수병을 겪었습니다. 그래도 유럽 리그에서 ${cnt(p.k, '시즌')}을 뛰었습니다.`,
  euroTalk: '라커룸 농담을 알아듣기까지',
  euroTalk_l: (p: { y: number; club: string; k: number }) =>
    `${p.y}년 ${p.club}에서 현지 말부터 배웠습니다. 유럽 리그에서 모두 ${cnt(p.k, '시즌')}을 뛰었습니다.`,
  euroNever: '떠나지 못한 비행기',
  euroNever_l: (p: { n: number; club: string }) =>
    `유럽 이적을 준비한 적이 있지만 유럽 리그에서 뛰지는 않았습니다. 프로 ${p.n}시즌 중 가장 오래 뛴 팀은 ${p.club}입니다.`,

  // ── 선택과 유산 ──
  academy: '운동장을 남긴 선수',
  academy_l: (p: { apps: number }) =>
    `은퇴하며 모은 돈으로 유소년 아카데미를 세웠습니다. 프로 ${p.apps}경기를 뛰고 남긴 일입니다.`,
  charity: '재단을 세운 선수',
  charity_l: (p: { n: number }) =>
    `은퇴하며 모은 돈으로 자선 재단을 세웠습니다. 프로에서 보낸 시간은 ${p.n}시즌입니다.`,
  backClub: '첫 구단에 보낸 후원금',
  backClub_l: (p: { club: string; y: number }) =>
    `은퇴하며 모은 돈을 프로 첫 구단에 후원했습니다. ${p.y}년에 처음 유니폼을 입은 ${p.club}입니다.`,
  collector: '진열장에 남은 물건',
  collector_l: (p: { ls: string; n: number }) =>
    `프로 ${p.n}시즌을 마친 진열장에는 경매로 모은 ${p.ls}${iGa(p.ls)} 있습니다.`,
  snub: '윗 리그의 제안을 접어 둔 선수',
  snub_l: (p: { k: number; club: string; n: number }) =>
    `더 높은 리그의 제안을 받고도 팀에 남은 일이 ${p.k}번 있었습니다. 가장 오래 뛴 팀은 ${p.club}, ${p.n}시즌입니다.`,
  longShot: '낮은 확률에 건 한 번',
  longShot_l: (p: { p: number; k: number }) =>
    `성공 확률 ${p.p}%였던 선택이 통했습니다. 커리어에서 확률을 걸고 고른 일은 모두 ${p.k}번입니다.`,
  pay: '계약서를 따라간 이적',
  pay_l: (p: { k: number; m: number }) =>
    `더 높은 리그가 아닌 곳으로 연봉을 크게 올려 옮긴 일이 ${p.k}번 있었습니다. 팀을 옮긴 횟수는 모두 ${p.m}번입니다.`,
};
export type GEndingsMsgs = typeof gEndingsKo;
