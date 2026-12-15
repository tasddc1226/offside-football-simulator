import { leagueTitles } from '@offside/contracts/league-names';
import type { Translation } from '../core';
import type { LeagueMsgs } from '../ko/league';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const league: Translation<LeagueMsgs> = {
  cyclePitch:
    'Eight teams play one round a day, meeting each opponent four times over 28 rounds. Rewards and promotion or relegation are settled before the next league season opens.',
  cycleEntry:
    'When a league season ends, results stay up for a day, then entries open for one day and the draw is at 09:00 the next morning. Start at least eight of your retired players at the draw.',
  cycleLate:
    'Late entry opens once, 14 days after the draw. New groups play 14 home-and-away rounds and use the same placement rewards.',
  cycleMove: 'In each league, 1st place moves up a tier next league season; 7th and 8th move down.',
  cycleReward:
    'Standings and rewards are settled after the final match. Each league season uses the same reward table; the completion bonus requires no forfeits.',
  cycleForfeit:
    'With fewer than eight real cards in your starting XI, you forfeit 0:3. After three forfeits, all remaining matches are forfeited and you enter the bottom tier next league season.',
  cycleTeam: (p: { season: number }) =>
    `You play with your Season ${p.season} team. You can edit its lineup until this league ends, even if the service season changes.`,
  title: 'OFFSIDE League',
  seasonTitle: (p) =>
    p.season >= 3 ? `OFFSIDE League Season ${p.season}` : `Season ${p.season} OFFSIDE League`,
  open: 'View league',
  loadFail: "We couldn't load the league.",
  pitch:
    'Eight teams in a league play home and away, one round every day, for 28 rounds. Final standings decide your tier in the next league.',
  phaseSoon: 'Opening soon',
  phaseOpen: 'Entries open',
  phaseClosed: 'Awaiting draw',
  phaseRunning: 'In progress',
  phaseDone: 'Finished',
  soonLine: (p) => `Entries open ${p.at}.`,
  openLine: (p) => `${p.entries} teams entered · until ${p.until}`,
  closedLine: (p) => `Tiers and leagues are announced ${p.at}.`,
  runningLine: 'League matches are under way.',
  doneLine: 'This league has finished.',
  scheduleTitle: 'Schedule',
  scheduleEntry: 'Entries',
  scheduleSeason: (p) =>
    p.season >= 3 ? `League Season ${p.season} entry opens` : `Season ${p.season} opens`,
  scheduleDraw: 'Draw and fixtures',
  scheduleRounds: (p) => `Rounds 1–${p.n}`,
  date: (p) => `${MONTHS[p.month - 1]} ${p.day}`,
  range: (p) => `${p.from} – ${p.to}`,
  daily: (p) => `${p.from} – ${p.to}, daily from ${p.time}`,
  rulesTitle: 'Rules',
  ruleEntry:
    'You can enter until 5 days after a new season opens. At the draw, teams with fewer than 8 of your retired players in that season’s starting XI are left out.',
  ruleTiers:
    'Tier 1 has one league, tier 2 has two, and each tier below doubles. In the first season, tiers fill from the top by team OVR at the entry deadline. Some leagues have 7 teams depending on entries, and in those one team rests each round.',
  rulePoints:
    'The home team has a small advantage. A win is 3 points and a draw is 1. Ties are broken by goal difference, goals scored, then head-to-head.',
  ruleMove:
    'In every league, 1st place goes up a tier in the next league and 7th and 8th go down a tier.',
  ruleLock:
    "You can't change your squad from 1 hour before a match until it ends. The transfer market stays open.",
  ruleForfeit:
    'A team with fewer than 8 of your retired players in the starting XI forfeits 0–3. After 3 forfeits, every remaining match is a 0–3 loss and you start the next league in the bottom tier.',
  ruleReward: 'Rewards are trophies, titles and items, not club funds. They arrive after round 28.',
  entries: (p) => `${p.n} teams entered`,
  loginToEnter: 'Log in to enter the league.',
  enter: 'Enter league',
  entering: 'Entering…',
  entered: 'Entered',
  withdraw: 'Withdraw',
  withdrawing: 'Withdrawing…',
  withdrawConfirm: 'Withdraw from the league? You can enter again while entries are open.',
  toastEntered: "You've entered the league.",
  toastWithdrawn: "You've withdrawn from the league.",
  enteredNote: (p) => `The draw is ${p.at}. Your team OVR then decides your tier and league.`,
  myOvr: (p) => `Your team OVR now: ${p.ovr}`,
  presignNote: (p) =>
    `You can enter before Season ${p.season} opens. Season ${p.season} clubs can be built from the opening on ${p.at}.`,
  readyOk: (p) =>
    `Ready · ${p.filled} of your retired players in the starting XI (${p.min} needed)`,
  readyShort: (p) =>
    `You have ${p.filled}/${p.min} of your retired players in the starting XI. Fill ${p.min} before the draw to join the league.`,
  readyNoTeam: (p) =>
    `You don't have a Season ${p.season} club yet. Build one and start ${p.min} of your retired players before the draw to join the league.`,
  readyPresign: (p) =>
    `Your Season ${p.season} starting XI has ${p.filled} of your retired players. Build your Season ${p.next} club after the opening and start ${p.min} before the draw to join the league.`,
  entryRuleEligible: (p) =>
    `Eligibility: your Season ${p.season} starting XI needs ${p.min} of your retired players at the draw. With fewer, you're left out of the league.`,
  entryRuleForfeit: (p) =>
    `Forfeits: with fewer than ${p.min} of your retired players in the starting XI at kick-off, you lose 0:3. After ${p.limit} forfeits, every remaining match is a 0:3 loss and you start next season in the bottom tier.`,
  fixLineup: 'Fix starting XI',
  makeTeam: 'Build a club',
  notEntered: "You didn't enter this season's league.",
  drawPending: 'Tiers and fixtures appear here after the draw.',
  runningRounds: (p) => `${p.n} of ${p.total} rounds played.`,
  // T-11-640 리그 이름(1부 1리그부터 차례로). 이름표는 contracts league-names.
  leagueTitleAt: (p) => leagueTitles('en')[p.at] ?? '',
  weekday: (p) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][p.d] ?? '',
  fixtureDay: (p) => `${p.wd}, ${p.date}`,
  roundRange: (p) => `${p.date}, ${p.from} – ${p.to} KST`,
  tierGroup: (p) => `Tier ${p.tier} · ${p.n} leagues`,
  sheetClose: 'Close',
  fixtureOpen: 'Season fixtures',
  myMatchTitle: 'My matches',
  myMatchLast: 'Last match',
  myMatchNext: 'Next match',
  myMatchWatch: 'Watch match',
  myMatchOddsNote:
    'Calculated from both locked lineups, the same way the match is played. The result follows these odds.',
  myMatchOddsPending: 'Win, draw and loss odds appear 1 hour before kickoff, when lineups lock.',
  matchOdds: (p) => `${p.h}% · draw ${p.d}% · ${p.a}%`,
  matchOddsAria: (p) => `Odds: ${p.home} win ${p.h}%, draw ${p.d}%, ${p.away} win ${p.a}%`,
  fixtureTitle: 'Season fixtures',
  fixtureRest: 'Rest round',
  fixtureDone: 'Finished',
  fixtureLater: 'Upcoming',
  fixtureNow: 'This round',
  fixtureHome: 'H',
  fixtureAway: 'A',
  leaguePrev: 'Previous league',
  leagueNext: 'Next league',
  ruleKickoff:
    'Matches kick off at 13:00, 16:00, 19:00 and 21:00 KST. Times rotate each round, and all final round matches start together at 21:00.',
  leagueName: (p) => `Tier ${p.tier}, League ${p.league}`,
  tierTitle: (p) => `Tier ${p.tier}, ${p.title}`,
  tierName: (p) => `Tier ${p.tier}`,
  goMyLeague: 'My league',
  trophyTitle: 'League trophy',
  trophyNote: "The winning owner's name is engraved when the season ends.",
  honorsTitle: 'League titles',
  honorChampion: ({ title }: { title: string }) => `${title} champion`,
  placedLine: (p) => `Tier ${p.tier}, ${p.title} · Position ${p.rank}`,
  droppedLine: "You're not in this season's league. You can enter again next season.",
  droppedShortLine:
    "You didn't have enough of your retired players in the starting XI at the draw, so you're not in this season's league. You can enter again next season.",
  droppedCapacityLine:
    'You were eligible, but you were left out when the leagues were formed to fit the number of clubs. You can enter again next season.',
  droppedCancelledLine:
    "Not enough clubs entered, so this season's league isn't running. You can enter again next season.",
  forfeitedLine: 'After 3 forfeits, all remaining matches are recorded as 0:3 losses.',
  finalTitle: 'Season result',
  finalLine: (p) => `Tier ${p.tier}, ${p.title} · Final position ${p.rank}`,
  outcomeChampion: 'Champions',
  outcomePromoted: 'Promoted',
  outcomeStayed: 'Stayed up',
  outcomeRelegated: 'Relegated',
  outcomeForfeited: 'Removed for forfeits',
  finalChampionTitle: (p) =>
    p.season >= 3
      ? `You earned the title 'League Season ${p.season} Champion'.`
      : `You earned the title 'Season ${p.season} League Champion'.`,
  rewardReroll: (p) => `${p.n} reroll ticket(s)`,
  rewardScout: (p) => `${p.n} premium scout ticket(s)`,
  rewardBoost: (p) => `${p.n} potential boost ticket(s)`,
  rewardNone: 'No reward',
  finalNext: (p) => `Sign up for the next league to start in Tier ${p.tier}.`,
  finalNextBottom: 'Too many forfeits, so the next league starts in the bottom tier.',
  myLeague: 'My league',
  pickLeague: 'Choose a league',
  standingsTitle: 'Table',
  zoneUp: 'Promotion',
  zoneDown: 'Relegation',
  forfeitsTag: (p) => `Forfeits ${p.n}/${p.limit}`,
  roundsTitle: 'Rounds',
  roundName: (p) => `Round ${p.n}`,
  roundPrev: 'Previous round',
  roundNext: 'Next round',
  goThisRound: 'Current round',
  restTeam: (p) => `Bye · ${p.team}`,
  forfeitScore: 'Forfeit',
  tableFail: "We couldn't load the table.",
  detailTitle: (p) => `Tier ${p.tier}, League ${p.league} · Round ${p.round}`,
  detailBack: 'Back to the league',
  clinchChampion: 'Champions',
  clinchUp: 'Promoted',
  clinchSafe: 'Safe',
  clinchDown: 'Relegated',
  clinchNote: 'A badge appears once no result in the remaining matches can change that place.',
  recordsTitle: 'League records',
  topScorers: 'Top scorers',
  goalsN: (p) => `${p.n} goal${p.n === 1 ? '' : 's'}`,
  winStreak: 'Longest winning run',
  unbeatenRun: 'Longest unbeaten run',
  runValue: (p) => `${p.team} · ${p.n} matches`,
  finalLive: 'Final round, all matches live',
  finalLiveNote: 'Watch every match in the league at once. The table moves as the goals go in.',
  liveTable: 'Live table',
  liveSkip: 'Skip to results',
  liveReplay: 'Watch again',
  liveClose: 'Close',
  liveFullTime: 'Full time',
  liveClock: (p) => `${p.minute}'`,
  enterAskTitle: 'Enter the league?',
  enterAskDeadline: (p) => `You can cancel until ${p.until}. Once entries close, you can't cancel.`,
  askClose: 'Close',
  entryLocked: (p) =>
    `Entries are closed, so you can't cancel. Tiers and leagues are announced ${p.at}.`,
  meFail: "We couldn't load your entry.",
  kstNote: 'All times are Korea Standard Time (KST).',
  roundAt: (p) => `${p.when} KST`,
  lastFinalTitle: (p) =>
    p.season >= 3 ? `League Season ${p.season} results` : `Season ${p.season} result`,
  lastFinalNext: (p) => `Enter this season to start in Tier ${p.tier}.`,
  lastFinalNextBottom: 'Too many forfeits, so this season starts in the bottom tier.',
  termTier: 'Tier: the skill level. Tier 1 is the top.',
  termLeague: 'League: a group of 7 or 8 teams within a tier. Lower tiers have more leagues.',
  moveSolo: "There's only one tier, so no one moves up or down. 1st place wins the title.",
  moveTop: (p) => `1st place wins the title. 7th and 8th drop to Tier ${p.down} next season.`,
  moveBottom: (p) =>
    `1st place goes up to Tier ${p.up} next season. This is the bottom tier, so there's no relegation.`,
  moveMid: (p) =>
    `1st place goes up to Tier ${p.up} next season. 7th and 8th drop to Tier ${p.down}.`,
  ruleLate:
    'You can still enter after the league starts. Each week at placement time, late entries are grouped into new leagues of 7 or 8 clubs in the bottom tier. If there are too few clubs, they move to the next week.',
  lateEnterNote: (p) =>
    `Late entries are grouped into leagues on ${p.at}. They play every day from then until the league ends.`,
  lateWaiting: (p) => `Waiting for the ${p.at} placement.`,
  lateAskDeadline: (p) =>
    `You can cancel until the ${p.at} placement. If there are too few clubs to form a league, you move to the next week.`,
};
