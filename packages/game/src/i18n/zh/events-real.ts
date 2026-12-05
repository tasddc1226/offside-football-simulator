// 이벤트 중국어(번체) 문구 — 정의 모듈의 이벤트 id → 문구(events-data.ts EventText).
import type { EventText } from '../../events-data';
import type { Pos } from '../../data';
import { isKorean } from '../../nation';
import { textPick } from '../../rng';
import { leagueOf } from '../../player';
import type { GameState } from '../../types';
import { tnBase as tn } from '../names'; // 진행 중 문장은 원래 이름(T-11-647)
import { derbyText } from '../../derby';

const byPos =
  <T>(m: Partial<Record<Pos | 'def', T>>) =>
  (s: GameState): T =>
    (m[s.pos] ?? m.def) as T;

// realevents.ts 의 CAMP 와 같은 조건에서 같은 개수의 후보 중 pick 한 번 — 한국어와 같은 난수를 같은 만큼 쓴다.
const camp = (s: GameState): string =>
  s.leagueId === 'mls'
    ? textPick(s, 'camp', ['美國佛羅里達', '美國亞利桑那', '墨西哥坎昆'])
    : s.leagueId === 'bra'
      ? textPick(s, 'camp', ['美國佛羅里達', '巴西阿蒂巴亞'])
      : leagueOf(s.leagueId).tier <= 3
        ? textPick(s, 'camp', ['土耳其安塔利亞', '泰國清邁', '日本鹿兒島', '濟州西歸浦'])
        : textPick(s, 'camp', ['西班牙馬貝拉', '阿聯杜拜', '美國佛羅里達']);

// releaseEvent(아시안게임·올림픽 차출 협상)의 공통 문구 틀.
function release(o: {
  title: string;
  text: string;
  mil: string;
  rest: string;
  blessing: string;
  refusal: string;
  missed: string;
}): EventText {
  return {
    title: o.title,
    text: (s) => (isKorean(s) ? [o.text, o.mil, o.rest] : [o.text, o.rest]).join(''),
    choices: [
      {
        label: '直接找俱樂部高層談判',
        ok: o.blessing,
        fail: o.refusal,
      },
      {
        label: '以延長合約換取放人',
        ok: '以薪資不變、合約延長一年為條件，俱樂部同意放人。',
        fail: o.missed,
      },
      {
        label: '留在球隊專心打賽季',
        ok: '總教練很感謝你的決定。',
      },
    ],
  };
}

export const events_real: Record<string, EventText> = {
  var: {
    title: 'VAR場邊回看',
    text: byPos<string>({
      FW: '看似致勝球的一腳射門。主裁手按耳機，跑向場邊螢幕。越位線已經畫了出來。',
      MF: '你的遠射晃動網窩。但主裁走向螢幕，確認進攻過程中是否手球。',
      DF: '禁區內，對手在你的鏟搶下倒地。主裁跑向螢幕進行場邊回看。',
      GK: '單刀時你飛身把球撲出，對手卻倒在地上。主裁透過螢幕確認是否判12碼。',
    }),
    choices: [
      {
        label: '強烈向主裁抗議',
        ok: byPos<string>({
          FW: '維持原判，進球有效！心理戰也贏了。隊友緊緊團結在你身邊。',
          MF: '維持原判，進球有效！心理戰也贏了。隊友緊緊團結在你身邊。',
          def: '不判12碼！裁定你先碰到球。心理戰也沒有退讓。',
        }),
        fail: byPos<string>({
          FW: '進球取消，還吃了一張黃牌。總教練在場邊搖頭。',
          MF: '進球取消，還吃了一張黃牌。總教練在場邊搖頭。',
          def: '判了12碼，抗議還換來一張黃牌。總教練在場邊搖頭。',
        }),
      },
      {
        label: '雙手合十等待',
        ok: byPos<string>({
          FW: '「GOAL!」電子看板打出VAR確認完畢。一顆可以開心兩次的進球。',
          MF: '「GOAL!」電子看板打出VAR確認完畢。一顆可以開心兩次的進球。',
          def: '看板打出「NO PENALTY」，主場觀眾沸騰了。一次乾淨的防守。',
        }),
        fail: byPos<string>({
          FW: '差一個肩膀的越位。你淡定地準備下一波進攻。',
          MF: '確認手球，進球取消。你淡定地準備下一波進攻。',
          DF: '判罰12碼。你垂下頭，但還是準備迎接下一波攻勢。',
          GK: '判罰12碼。接下來輪到你和主罰者對決。',
        }),
      },
    ],
  },
  racism: {
    title: '客隊看台的種族歧視',
    text: () => '客場比賽中，看台傳來貶低亞洲人的手勢與口號。隊友們聚到你身邊。',
    choices: [
      {
        label: '告知主裁，要求啟動反歧視程序',
        ok: '比賽一度中斷，場內播放警告廣播。俱樂部與聯賽發表正式聲明，力挺你。',
      },
      {
        label: '用表現回應',
        ok: byPos<string>({
          FW: '攻進一球後，靜靜指著胸前的隊徽。你的名字也在海外球迷間傳開。',
          MF: '送出致勝助攻後，靜靜指著胸前的隊徽。你的名字也在海外球迷間傳開。',
          DF: '零失球守完比賽，靜靜指著隊徽。你的名字也在海外球迷間傳開。',
          GK: '接連做出關鍵撲救，靜靜指著隊徽。你的名字也在海外球迷間傳開。',
        }),
        fail: '心情起伏中90分鐘過去了。隊友們一直陪在你身邊。',
      },
    ],
  },
  'winter-window': {
    title: '冬季轉會窗',
    text: (s) =>
      `1月轉會窗開啟。據報導，高一級聯賽的俱樂部已向${tn(s.club.name)}正式詢價。俱樂部的方針是「賽季中不放人」。`,
    choices: [
      {
        label: '向俱樂部直接要求轉會',
        ok: '俱樂部承諾夏天放人。這個賽季結束後，更大的舞台在等著你。',
        fail: '俱樂部拒絕了要求，求去的消息還走漏給媒體。主場球迷開始噓你。',
      },
      {
        label: '宣布留隊：「我要留下來拿冠軍」',
        ok: '球迷高喊著你的名字。總教練對你也更加信任。',
      },
    ],
  },
  'ag-release': release({
    title: '亞運徵召談判',
    text: '亞運代表隊想徵召你。',
    mil: '拿下金牌就能獲得兵役豁免。',
    rest: '但亞運不是具強制力的國際賽事，賽季中徵召需要所屬俱樂部同意。',
    blessing: '「拿面金牌回來。」俱樂部同意放人。',
    refusal: '俱樂部以賽季中不能少一名主力為由拒絕了。',
    missed: '談判破裂。這屆亞運只能守在電視機前觀看。',
  }),
  'oly-release': release({
    title: '奧運徵召談判',
    text: '奧運代表隊想徵召你。',
    mil: '銅牌以上就能獲得兵役豁免。',
    rest: '但奧運男足同樣不是具強制力的國際賽事，與季前準備期重疊的徵召需要所屬俱樂部同意。',
    blessing: '「掛著獎牌回來。」俱樂部同意放人。',
    refusal: '俱樂部以不能缺席新賽季備戰為由拒絕了。',
    missed: '談判破裂。這屆奧運只能守在電視機前觀看。',
  }),
  puskas: {
    title: '世界波，年度最佳進球獎候選',
    text: () =>
      '35公尺外的一記凌空抽射直鑽死角。這球入圍了年度最佳進球獎決選。得主將由球迷投票與專家投票決定。',
    choices: [
      {
        label: '在社群上呼籲球迷投票',
        ok: '榮獲年度最佳進球獎！你的進球被選為今年最美的一球。',
        fail: '與獎項擦身而過，過度拉票還招來批評。即便如此，進球影片的播放次數仍突破數百萬。',
      },
      {
        label: '「都是隊友的功勞。」',
        ok: '謙虛的發言成了話題。更衣室的氣氛也更好了。',
      },
    ],
  },
  'winter-camp': {
    title: '移地集訓',
    text: (s) => `在${camp(s)}展開為期三週的移地集訓。這是教練團確立賽季藍圖的時期。`,
    choices: [
      {
        label: '體能測驗衝第一',
        ok: '折返跑第一。教練團的評估表上寫下了「最高」兩個字。',
        fail: '太勉強，拉傷了小腿。集訓後段都在復健中度過。',
      },
      {
        label: '專心參加戰術會議',
        ok: '你比誰都更快理解新戰術。',
      },
    ],
  },
  'team-k': {
    title: '入選K聯賽明星隊',
    text: () =>
      '球迷投票選你進入K聯賽明星隊！盛夏時節，將在首爾上岩世界盃競技場與訪韓的歐洲豪門踢友誼賽。',
    choices: [
      {
        label: '在歐洲球探面前全力以赴',
        ok: byPos<string>({
          FW: '撕裂豪門防線的世界波。賽後，對方總教練打聽了你的名字。',
          MF: '在世界級中場之間上演擺脫逼搶秀。賽後，對方總教練打聽了你的名字。',
          DF: '把世界級前鋒完全封死。賽後，對方總教練打聽了你的名字。',
          GK: '接連擋下豪門攻擊線的射門。賽後，對方總教練打聽了你的名字。',
        }),
        fail: '親身體會到世界級的高牆。太過勉強，身體也沉甸甸的。',
      },
      {
        label: '享受這場嘉年華',
        ok: '一場和球迷近距離交流的盛夏友誼賽。你毫髮無傷地回到母隊，總教練也鬆了一口氣。',
      },
    ],
  },
  derby: {
    title: '宿敵德比',
    text: (s) => derbyText(s, tn),
    choices: [
      {
        label: byPos<string>({
          FW: '進球後在客隊看台前慶祝',
          MF: '主宰比賽後在客隊看台前慶祝',
          DF: '鎖死對方王牌，挑釁客隊看台',
          GK: '零封對手後在客隊看台前怒吼',
        }),
        ok: byPos<string>({
          FW: '德比致勝球！客隊看台一片死寂，主場球迷聲嘶力竭地喊著你的名字。',
          MF: '送出德比致勝助攻！主場球迷聲嘶力竭地喊著你的名字。',
          DF: '把對方王牌封鎖到零射門，完勝。主場球迷高喊著你的名字。',
          GK: '連12碼都撲出的德比完封！主場球迷高喊著你的名字。',
        }),
        fail: '輸球。宿敵球迷嘲笑你賽前的挑釁。',
      },
      {
        label: '專注掌控比賽',
        ok: '冷靜地踢完90分鐘。總教練看起來很滿意。',
      },
    ],
  },
  'asia-tour': {
    title: '季前亞洲行',
    text: (s) => `${tn(s.club.name)}的季前亞洲行來到首爾。六萬名觀眾大多穿著你的球衣。`,
    choices: [
      {
        label: '簽名會、活動全部參加',
        ok: '從機場到球場歡呼聲不斷。你登上俱樂部球衣銷售第一，高層也笑得合不攏嘴。',
      },
      {
        label: '專心調整狀態',
        ok: '只簡短打了招呼，專心訓練。',
      },
    ],
  },
};
