// 번체 중국어 사전 묶음 — 파일 이름 = ns() 이름 = export 이름 = 여기 키. 번체 중국어 사용자에게만 불러온다(웹은 지연 청크).
// 직접 고치지 않는다: node tooling/scripts/i18n-index.mjs
import { zh as gameEngine } from '@offside/game/i18n/zh/index';
import { account } from './account';
import { ad } from './ad';
import { adminPush } from './adminPush';
import { appFlight } from './appFlight';
import { appFormat } from './appFormat';
import { appScout } from './appScout';
import { attendance } from './attendance';
import { automationModeration } from './automationModeration';
import { avatarLook } from './avatarLook';
import { avatarRecord } from './avatarRecord';
import { backup } from './backup';
import { balanceKeys } from './balanceKeys';
import { best11 } from './best11';
import { bizInfo } from './bizInfo';
import { board } from './board';
import { boardLabel } from './boardLabel';
import { cardEnhance } from './cardEnhance';
import { careerGuide } from './careerGuide';
import { careerMoment } from './careerMoment';
import { careerOverview } from './careerOverview';
import { chat } from './chat';
import { chatReject } from './chatReject';
import { club } from './club';
import { clubStrength } from './clubStrength';
import { clubSync } from './clubSync';
import { compIcons } from './compIcons';
import { create } from './create';
import { cup } from './cup';
import { cupApp } from './cupApp';
import { cupPush } from './cupPush';
import { customNames } from './customNames';
import { dailyChallenge } from './dailyChallenge';
import { dex } from './dex';
import { editFile } from './editFile';
import { era } from './era';
import { exchange } from './exchange';
import { fairness } from './fairness';
import { firstGuide } from './firstGuide';
import { firsts } from './firsts';
import { firstsTab } from './firstsTab';
import { friend } from './friend';
import { fundsHistory } from './fundsHistory';
import { game } from './game';
import { gameActions } from './gameActions';
import { gameAttr } from './gameAttr';
import { gameAuction } from './gameAuction';
import { gameBoost } from './gameBoost';
import { gameCare } from './gameCare';
import { gameCareer } from './gameCareer';
import { gameCenter } from './gameCenter';
import { gameLeague } from './gameLeague';
import { gameLegacy } from './gameLegacy';
import { gameMySeason } from './gameMySeason';
import { gamePlayer } from './gamePlayer';
import { gamePotential } from './gamePotential';
import { gamePotentialNote } from './gamePotentialNote';
import { gamePrime } from './gamePrime';
import { gameReport } from './gameReport';
import { gameSeason } from './gameSeason';
import { gameTrophy } from './gameTrophy';
import { gift } from './gift';
import { glossary } from './glossary';
import { guild } from './guild';
import { hof } from './hof';
import { hofOwn } from './hofOwn';
import { hofRn } from './hofRn';
import { home } from './home';
import { homeLive } from './homeLive';
import { homeMore } from './homeMore';
import { iap } from './iap';
import { inbox } from './inbox';
import { keyMoment } from './keyMoment';
import { league } from './league';
import { leagueNews } from './leagueNews';
import { legend } from './legend';
import { legendRn } from './legendRn';
import { legendStyle } from './legendStyle';
import { legendToast } from './legendToast';
import { lostSave } from './lostSave';
import { manager } from './manager';
import { manager3 } from './manager3';
import { managerCredits } from './managerCredits';
import { market } from './market';
import { marketChart } from './marketChart';
import { marketValueChart } from './marketValueChart';
import { matchReport } from './matchReport';
import { membership } from './membership';
import { onboarding } from './onboarding';
import { owner } from './owner';
import { ownerConflict } from './ownerConflict';
import { ownerPlayers } from './ownerPlayers';
import { ownerProfile } from './ownerProfile';
import { partner } from './partner';
import { playerEdit } from './playerEdit';
import { playerNudge } from './playerNudge';
import { playerStyle } from './playerStyle';
import { publicLegends } from './publicLegends';
import { push } from './push';
import { ratingReport } from './ratingReport';
import { rename } from './rename';
import { resultState } from './resultState';
import { retention } from './retention';
import { retireExp } from './retireExp';
import { retired } from './retired';
import { retiredLook } from './retiredLook';
import { reveal } from './reveal';
import { scout } from './scout';
import { seasonGauge } from './seasonGauge';
import { seasonPass } from './seasonPass';
import { seasonPick } from './seasonPick';
import { seasonRecap } from './seasonRecap';
import { serverStatus } from './serverStatus';
import { settings } from './settings';
import { settingsApi } from './settingsApi';
import { share } from './share';
import { shareMeta } from './shareMeta';
import { sheetAchieve } from './sheetAchieve';
import { sheetChrome } from './sheetChrome';
import { sheetContract } from './sheetContract';
import { sheetCore } from './sheetCore';
import { sheetMinigame } from './sheetMinigame';
import { sheetPlay } from './sheetPlay';
import { shell } from './shell';
import { shellInstall } from './shellInstall';
import { shellInstallGuide } from './shellInstallGuide';
import { shellLogin } from './shellLogin';
import { shellMore } from './shellMore';
import { starterPack } from './starterPack';
import { supporter } from './supporter';
import { teamAch } from './teamAch';
import { teamCore } from './teamCore';
import { teamDivision } from './teamDivision';
import { teamHome } from './teamHome';
import { teamLive } from './teamLive';
import { teamMatch } from './teamMatch';
import { teamMoments } from './teamMoments';
import { teamRankGroup } from './teamRankGroup';
import { teamSynergy } from './teamSynergy';
import { title } from './title';
import { titleTag } from './titleTag';
import { tour } from './tour';
import { translate } from './translate';
import { tutorial } from './tutorial';
import { voice } from './voice';
import { webPay } from './webPay';
import { wingerPath } from './wingerPath';
import { xmas } from './xmas';

export const zh = {
  ...gameEngine,
  account,
  ad,
  adminPush,
  appFlight,
  appFormat,
  appScout,
  attendance,
  automationModeration,
  avatarLook,
  avatarRecord,
  backup,
  balanceKeys,
  best11,
  bizInfo,
  board,
  boardLabel,
  cardEnhance,
  careerGuide,
  careerMoment,
  careerOverview,
  chat,
  chatReject,
  club,
  clubStrength,
  clubSync,
  compIcons,
  create,
  cup,
  cupApp,
  cupPush,
  customNames,
  dailyChallenge,
  dex,
  editFile,
  era,
  exchange,
  fairness,
  firstGuide,
  firsts,
  firstsTab,
  friend,
  fundsHistory,
  game,
  gameActions,
  gameAttr,
  gameAuction,
  gameBoost,
  gameCare,
  gameCareer,
  gameCenter,
  gameLeague,
  gameLegacy,
  gameMySeason,
  gamePlayer,
  gamePotential,
  gamePotentialNote,
  gamePrime,
  gameReport,
  gameSeason,
  gameTrophy,
  gift,
  glossary,
  guild,
  hof,
  hofOwn,
  hofRn,
  home,
  homeLive,
  homeMore,
  iap,
  inbox,
  keyMoment,
  league,
  leagueNews,
  legend,
  legendRn,
  legendStyle,
  legendToast,
  lostSave,
  manager,
  manager3,
  managerCredits,
  market,
  marketChart,
  marketValueChart,
  matchReport,
  membership,
  onboarding,
  owner,
  ownerConflict,
  ownerPlayers,
  ownerProfile,
  partner,
  playerEdit,
  playerNudge,
  playerStyle,
  publicLegends,
  push,
  ratingReport,
  rename,
  resultState,
  retention,
  retireExp,
  retired,
  retiredLook,
  reveal,
  scout,
  seasonGauge,
  seasonPass,
  seasonPick,
  seasonRecap,
  serverStatus,
  settings,
  settingsApi,
  share,
  shareMeta,
  sheetAchieve,
  sheetChrome,
  sheetContract,
  sheetCore,
  sheetMinigame,
  sheetPlay,
  shell,
  shellInstall,
  shellInstallGuide,
  shellLogin,
  shellMore,
  starterPack,
  supporter,
  teamAch,
  teamCore,
  teamDivision,
  teamHome,
  teamLive,
  teamMatch,
  teamMoments,
  teamRankGroup,
  teamSynergy,
  title,
  titleTag,
  tour,
  translate,
  tutorial,
  voice,
  webPay,
  wingerPath,
  xmas,
};
