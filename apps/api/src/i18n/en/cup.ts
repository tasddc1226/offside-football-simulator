import type { CupTextKey } from '../ko/cup.js';

// T-11-145 오프사이드 컵 서버 문구(영어).
export const CUP_EN: Record<CupTextKey, string> = {
  leaguePlacedTitleCycle: 'League Season {season} OFFSIDE League placement',
  leagueDroppedTitleCycle: 'Your League Season {season} OFFSIDE League entry was cancelled',
  leagueCancelledTitleCycle: "The League Season {season} OFFSIDE League won't take place",
  leagueEndTitleCycle: 'Your League Season {season} OFFSIDE League is over',
  leagueChampionTitleCycle:
    'League Season {season} OFFSIDE League Tier {tier}, {title}: Champions!',
  leagueEndBodyChampionCycle:
    'Tier 1 champions! You earned the League Season {season} League Champion title, {n} player reroll ticket(s), {s} premium scout ticket(s) and {b} potential boost ticket(s).',
  leagueFillBodyCycle:
    'A spot opened up above, so you play in Tier {tier} in League Season {season}. You received {s} premium scout ticket(s).',
  completeTitle: '{cup} has ended',
  completeBody: 'Check the cup results and your reward rerolls.',
  predictionRewardBody: 'Check the cup results and the rerolls earned from your predictions.',
  predictionResultBody: 'Check the cup results and how your predictions did.',
  predictionNotFinished: 'Only finished matches can be settled.',
  predictionClosed: 'This match has started or is not available for predictions.',
  title: 'Season {season} OFFSIDE Cup #{edition}',
  titleDivision: 'Season {season} OFFSIDE Cup #{edition} {division}',
  junior: 'Junior',
  senior: 'Senior',
  master: 'Master',
  overCap: "Your team OVR is above this division's cap ({n}). Enter a higher division.",
  enteredOther:
    'You already entered another division of this cup. Withdraw that entry first to switch.',
  ovrCap: "While you are in the OFFSIDE Cup {division}, your lineup can't go above team OVR {n}.",
  movedTitle: 'Moved to {cup}',
  movedUpBody:
    'At the draw your team OVR was above the cap of the division you entered, so you moved up a division.',
  sortedBody:
    'At the draw, divisions were re-split by the OVR of all entered teams. Your team (OVR {ovr}) plays in the division that fits it.',
  mergedBody:
    'Your division had fewer than {n} teams, so it plays together with the division above.',
  adminCapOpen: "Entries are open, so the cap can't change.",
  adminCapMaster: 'Master and single-division cups have no cap.',
  g1: 'Group matchday 1',
  g2: 'Group matchday 2',
  g3: 'Group matchday 3',
  r64: 'Round of 64',
  r32: 'Round of 32',
  r16: 'Round of 16',
  qf: 'Quarter-final',
  sf: 'Semi-final',
  f: 'Final',
  win: 'You won',
  draw: 'It was a draw',
  loss: 'You lost',
  notFound: "We couldn't find that cup.",
  matchNotFound: "We couldn't find that match.",
  closed: "Entries aren't open right now.",
  noTeam: 'You need a Season {season} club to enter.',
  notEnough: 'You need at least {n} of your retired players in your starting XI.',
  listed: 'Take listed players out of your starting XI or cancel their listings.',
  full: 'The cup is full.',
  withdrawClosed: "Entries have closed, so you can't withdraw.",
  noReroll: "You don't have any rerolls.",
  noBoost: "You don't have any boost tickets.",
  noScout: "You don't have any premium scout tickets.",
  noRename: "You don't have any player rename tickets.",
  renameNotMine: 'You can only rename your own players.',
  renameHidden: "A player hidden after a report can't be renamed.",
  renameName: "That name can't be used. Try another one.",
  renameSame: 'That is already the current name.',
  giftClaimed: 'You have already claimed this gift.',
  attendanceChecked: 'You have already checked in today.',
  attendanceAdNotChecked: 'Check in first to get the extra reward.',
  attendanceAdTaken: 'You already got the extra reward today.',
  xmasClosed: 'The Christmas event is not running right now.',
  xmasNotReady: 'Not ready yet. Finish the goal first.',
  xmasClaimed: 'You already got this.',
  iapInvalid: "We couldn't verify this purchase.",
  iapPending: "The payment hasn't finished yet. You'll get it automatically once it does.",
  iapOtherAccount: 'This purchase was made on a different account. Log in with that account.',
  iapUnavailable: "We can't verify purchases right now. Reopen the app in a moment to get it.",
  // T-11-511 Season pass.
  passMissing: "You don't have a pass for this season.",
  webPayUnavailable:
    "We can't verify the payment right now. Reopen this page in a moment to get it.",
  shopClosed: "Reroll tickets aren't on sale right now.",
  shopDaily:
    'You can buy up to {n} reroll ticket(s) a day. You can buy more from 00:00 (KST) tomorrow.',
  shopWeekly:
    'You can buy up to {n} premium scout ticket(s) a week. You can buy more from 00:00 (KST) next Monday.',
  scoutClosed: "Premium scout tickets aren't on sale right now.",
  rewardClosed: "You can't use club funds for this right now.",
  rewardDaily:
    'You can use club funds for this up to {n} time(s) a day. You can use them again from 00:00 (KST) tomorrow.',
  rewardPriceChanged: 'The club funds price has changed. Please check it again.',
  shopPriceChanged: 'The reroll ticket price has changed. Please check it again.',
  lineupLocked:
    "You can't change your lineup from 1 hour before an OFFSIDE Cup match until it ends.",
  minFilled:
    'While in the OFFSIDE Cup, keep at least {n} of your retired players in your starting XI.',
  cardListed: "While in the OFFSIDE Cup, you can't start a player listed on the transfer market.",
  cardLocked: "You can't list a starting player while your club is in the OFFSIDE Cup.",
  cardReleaseLocked: "You can't release a starting player while your club is in the OFFSIDE Cup.",
  cardManager:
    "A starting player can't begin a manager career while your club is in the OFFSIDE Cup.",
  // T-11-1001 집중 훈련(훈련 중인 카드 · 본 상태가 다름 · 방식이 바뀜)
  focusTraining: 'This player is in training. Stop the training and try again.',
  focusStale: 'The training status changed. Please check again.',
  focusClosed: 'Card enhance has changed. Please reopen the screen.',
  cardEnhance:
    "You can't enhance cup lineup players from 1 hour before an OFFSIDE Cup match until it ends.",
  pastCards:
    'This OFFSIDE Cup is for season {season} players only. Take past-season players out of your cup lineup.',
  enhanceCap:
    'If this enhancement succeeds, your cup lineup OVR would go over the {division} cap of {n}. Change your cup lineup and try again.',
  leagueEnhance:
    "You can't enhance a starting player from 1 hour before an OFFSIDE League match until it ends.",
  droppedTitle: 'Your {cup} entry was cancelled',
  droppedBody: 'You had fewer than {n} starting players at the draw, so you couldn’t take part.',
  cancelledTitle: "The {cup} won't take place",
  cancelledBody: 'Too few clubs entered, so this cup was cancelled.',
  drawTitle: '{cup} groups are set',
  drawBody: '{team} is in Group {group}. The first match kicks off today at {time}.',
  matchTitle: 'OFFSIDE Cup {round}: {result}',
  champion: 'Champions',
  runnerup: 'Runners-up',
  group: 'Group stage',
  championTitle: '{cup}: Champions!',
  outTitle: '{cup}: your run is over',
  titleNotOwned: "You haven't earned that title.",
  adminPast: 'Entries must open in the future.',
  adminSeason: 'The whole cup must fall within one season.',
  adminOverlap: 'Overlaps with cup #{edition}.',
  adminStarted: 'A cup that has opened for entries cannot be deleted.',
  earlyTitle: '{cup} is full, so the schedule moved up',
  earlyBody: 'Group draw {draw}, first match {first} (KST).',
  rewardBody: 'Final result: {stage}. You received {n} player reroll ticket(s).',
  openTitle: '{cup} registration is open',
  openBodyDivision:
    'Pick the division that fits your team OVR (Junior, Senior or Master). Up to {n} teams per division.',
  openBody: 'First come, first served for {n} teams. Enter from the cup banner on Home.',
  rewardBodyBoost:
    'Final result: {stage}. You received {n} player reroll ticket(s), {s} premium scout ticket(s) and {b} potential boost ticket(s).',
  rewardBodyScout:
    'Final result: {stage}. You received {n} player reroll ticket(s) and {s} premium scout ticket(s).',
  grantTitle: 'Items have arrived',
  grantReroll: 'The OFFSIDE team sent you {n} player reroll ticket(s).',
  grantBoost: 'The OFFSIDE team sent you {n} potential boost ticket(s).',
  grantScout: 'The OFFSIDE team sent you {n} premium scout ticket(s).',
  grantRename: 'The OFFSIDE team sent you {n} player rename ticket(s).',
  // T-11-418b OFFSIDE League.
  leagueDrawn: "You can't delay a league after placement.",
  leagueLocked:
    "You can't change your lineup from 1 hour before an OFFSIDE League match until it ends.",
  leagueRemindTitle: 'The OFFSIDE League placement is tomorrow',
  leagueRemindBody:
    'You need {n} players in your Season {season} starting XI at placement to take part. You have {filled} now.',
  leagueLineupTitle: 'Your league lineup locks in 1 hour',
  leagueLineupBody:
    "Your Round {round} match starts at {time}. You can't change your starting XI from {lock} until it ends, so check it now.",
  leagueLineupShortBody:
    'Your Round {round} match starts at {time}. Your lineup locks at {lock} and your starting XI has {filled}/11 players, so youth players fill the gaps.',
  // T-11-801 App push bodies are cut at 160 characters (push/personal.ts), so these stay within 160.
  leagueLineupForfeitBody:
    'Only {filled} starters: Round {round} at {time} will be a 0:3 forfeit. Get {min}+ in by {lock}. Forfeit {n}/{limit}: {left} more and every remaining match is a 0:3 loss.',
  leagueLineupLastBody:
    'Only {filled} starters: Round {round} at {time} will be a 0:3 forfeit. Get {min}+ in by {lock}. Forfeit {limit}/{limit}: all remaining matches lost, no reward, bottom tier next league.',
  leaguePlacedTitle: 'Season {season} OFFSIDE League placement',
  leaguePlacedBody: '{team} is in Tier {tier}, {title}. Round 1 starts today from {time}.',
  leagueLatePlacedBody: '{team} is in Tier {tier}, {title}. Your matches start today from {time}.',
  leagueLateDroppedBody:
    'At the last placement, your Season {season} starting XI had fewer than {n} players. You can enter again next season.',
  leagueLateLeftBody:
    "There weren't enough clubs to form a league at the last placement. You can enter again next season.",
  leagueDroppedTitle: 'Your Season {season} OFFSIDE League entry was cancelled',
  leagueDroppedBody:
    'At placement, your Season {season} starting XI had fewer than {n} players. You can enter again next season.',
  leagueLeftBody:
    "The number of clubs didn't fit into leagues, so the {n} lowest-OVR clubs were left out. You can enter again next season.",
  leagueCancelledTitle: "The Season {season} OFFSIDE League won't take place",
  leagueRoundTitle: 'OFFSIDE League Round {round}: {result}',
  leagueRoundBody: '{score} · Position {rank}',
  leagueRoundForfeitBody:
    '{score} · Forfeited: not enough players in your starting XI. Forfeits {n}/{limit}. {left} more and every remaining match is a 0:3 loss.',
  leagueRoundDailyBody: '{line}\nToday’s paper: {head}',
  leagueRoundMineBody: '{line}\nYour team made the paper: {head}',
  dailyUpset: '{team} overturn a {gap}-point OVR gap',
  dailyComeback: '{team} come from {n} down to win',
  dailyLate: '{team} win it in the {n}th minute',
  dailyHattrick: 'A hat-trick for {team}',
  dailyDerby: '{team} win the table clash',
  dailyDerbyDraw: '{team} draw the table clash',
  dailyGoalfest: 'A {n}-goal thriller involving {team}',
  dailyFirstWin: '{team} get their first win after {n} games',
  dailyStreak: '{team} make it {n} in a row',
  dailyRout: '{team} win by {n}',
  dailyLeaderNew: '{team} go top of tier {n}',
  dailyLeaderKeep: '{team} stay top of tier {n}',
  leagueRest: 'Bye',
  leagueRestBody: 'Bye this round · Position {rank}',
  leagueEndTitle: 'Your Season {season} OFFSIDE League is over',
  leagueEndBody: 'Tier {tier}, {title}: finished in position {rank}.',
  leagueChampionTitle: 'Season {season} OFFSIDE League Tier {tier}, {title}: Champions!',
  leagueEndBodyChampion:
    'Tier 1 champions! You earned the Season {season} League Champion title, {n} player reroll ticket(s), {s} premium scout ticket(s) and {b} potential boost ticket(s).',
  leagueEndBodyAll:
    'Tier {tier}, {title}: finished in position {rank}. You received {n} player reroll ticket(s), {s} premium scout ticket(s) and {b} potential boost ticket(s). The next league takes entries on {date} only. Sign up to start in Tier {next}.',
  leagueEndBodyReroll:
    'Tier {tier}, {title}: finished in position {rank}. You received {n} player reroll ticket(s). The next league takes entries on {date} only. Sign up to start in Tier {next}.',
  leagueEndBodyNext:
    'Tier {tier}, {title}: finished in position {rank}. The next league takes entries on {date} only. Sign up to start in Tier {next}.',
  leagueEndBodyForfeited:
    'Tier {tier}, {title}: finished in position {rank}. Too many forfeits, so there is no reward and the next league, open for entries on {date}, starts you in the bottom tier.',
  leagueFillTitle: 'Promoted in the OFFSIDE League!',
  leagueFillBody:
    'A spot opened up above, so you play in Tier {tier} in Season {season}. You received {s} premium scout ticket(s).',
  leagueForfeitedTitle: 'Your remaining OFFSIDE League matches will be forfeited',
  leagueForfeitedBody:
    'Your club missed {n} matches. All remaining matches will be recorded as 0:3 losses.',
  best11RewardTitle: 'You made the Season {season} BEST 11',
  best11RewardBody:
    '{name} is confirmed in the Season {season} BEST 11. You received {n} player reroll ticket(s), {s} premium scout ticket(s) and {b} potential boost ticket(s).',
  dailyRankTitle: 'You finished #{rank} in yesterday’s Daily Ranking',
  dailyRankBodyBoth:
    'Your retired player’s card now carries the #{rank} mark. You received {s} premium scout ticket(s) and {n} player reroll ticket(s).',
  dailyRankBodyReroll:
    'Your retired player’s card now carries the #{rank} mark. You received {n} player reroll ticket(s).',
  dailyRankBodyMark:
    'Your retired player’s card now carries the #{rank} mark. Items are given once a week, so this time you received the mark only.',
};
