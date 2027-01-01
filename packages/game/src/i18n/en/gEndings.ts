// 선수 엔딩 문구(영어). 은퇴 화면을 열 때만 불러오므로 en/index.ts 묶음에 넣지 않는다(endings/load.ts).
// 남의 선수 기록에도 그대로 나오므로 you를 쓰지 않고 기록처럼 짧게 적는다.
import type { Translation } from '@offside/contracts/i18n';
import type { GEndingsMsgs } from '../ko/gEndings.js';
import { ordinal, plural, theLeague as withThe } from './_gUtil.js';

const n = (k: number, one: string, many = `${one}s`) => `${k} ${plural(k, one, many)}`;
const matches = (k: number) => n(k, 'match', 'matches');
const seasons = (k: number) => n(k, 'season');
const goals = (k: number) => n(k, 'goal');
const assists = (k: number) => n(k, 'assist');
const caps = (k: number) => n(k, 'cap');
const sheets = (k: number) => n(k, 'clean sheet');
const clubs = (k: number) => n(k, 'club');
const theLeague = (l: string) => (/^MLS/.test(l) ? l : withThe(l));
/** 저장된 우승 이름(X champions · X winners · X medal)을 문장에 넣는 말로 바꾼다: the X title · the X · an X medal. */
const cup = (t: string) =>
  / champions$/.test(t)
    ? `the ${t.replace(/ champions$/, '').replace(/^High/, 'high')} title`
    : / medal$/.test(t)
      ? `an ${t}`
      : `the ${t.replace(/ winners$/, '')}`;
/** 상 이름: the X Award · a place in the X Best XI · the X MVP award. */
const prize = (t: string) =>
  /(Award|Trophy|Boot|Shoe|Capocannoniere|Torjägerkanone|Ballon d’Or)$/.test(t)
    ? `the ${t}`
    : /(XI|Team of the Year)$/.test(t)
      ? `a place in the ${t}`
      : `the ${t} award`;
/** 득점왕: finished as X top scorer · won the X Golden Boot. */
const boot = (t: string) => (/top scorer$/i.test(t) ? `finished as ${t}` : `won ${prize(t)}`);
const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const times = (k: number) => (k === 1 ? 'once' : k === 2 ? 'twice' : `${k} times`);

export const gEndings: Translation<GEndingsMsgs> = {
  base_l: (p) =>
    `${seasons(p.n)} and ${matches(p.apps)} as a pro. The longest stay was ${seasons(p.k)} at ${p.club}.`,
  baseWin_l: (p) =>
    `Won ${cup(p.t)} in the final season. ${seasons(p.n)} and ${matches(p.apps)} as a pro.`,
  baseOld_l: (p) => `The final whistle came at ${p.club}, aged ${p.age}.`,

  one: 'The only home team',
  one_l: (p) =>
    `First pro club and last: ${p.club}. ${seasons(p.n)} there, ${matches(p.apps)} played.`,
  short: 'An early whistle',
  short_l: (p) =>
    `Hung up the boots a little early, at ${p.age}, after ${seasons(p.n)} and ${matches(p.apps)} as a pro.`,
  rehab: 'Back on the pitch',
  rehab_l: (p) =>
    `Came back from rehab in ${p.y}. Played ${p.apps} more ${plural(p.apps, 'match', 'matches')} from the next year until retirement.`,
  notro: 'No trophies, no quitting',
  notro_l: (p) => `Never won a trophy. Still turned out ${times(p.apps)} over ${seasons(p.n)}.`,
  late: 'A late peak',
  late_l: (p) =>
    `Reached a career-best OVR of ${p.ovr} at ${p.club}, aged ${p.age}.${p.at20 ? ` At 20 it was ${p.at20}.` : ''}`,
  climb: 'From the third tier to the big leagues',
  climb_l: (p) =>
    `From ${p.c1} in ${theLeague(p.l1)} to ${p.c2} in ${theLeague(p.l2)}. It took ${n(p.k, 'year')}.`,
  nomad: 'A player of many cities',
  nomad_l: (p) =>
    `Started at ${p.first} and played for ${clubs(p.k)}.${p.club ? ` The longest stop was ${p.club}, ${seasons(p.n)}.` : ''}`,
  cap0: 'Known by the club shirt',
  cap0_l: (p) =>
    `No international caps. ${matches(p.apps)} at club level, ${p.k} of them for ${p.club}.`,

  oneCup: 'Every league title at one club',
  oneCup_l: (p) => `Spent all ${seasons(p.n)} at ${p.club} and won the league ${times(p.k)} there.`,
  oneNat: 'Two shirts',
  oneNat_l: (p) =>
    `Only one club shirt: ${p.club}. The other was the national team’s, worn for ${caps(p.caps)}.`,
  upTogether: 'Going up together',
  upTogether_l: (p) =>
    `${p.club} won ${theLeague(p.l1)} in ${p.y} and went up. Stayed on for ${matches(p.apps)} in ${theLeague(p.l2)}.`,
  firstHome: 'The first dressing room',
  firstHome_l: (p) =>
    `${p.club} was the first pro club and also the last. In between came ${n(p.k, 'other club')}.`,
  again: 'The same shirt again',
  again_l: (p) =>
    `Played for ${p.club} until ${p.y1}. After time elsewhere, put the same shirt back on in ${p.y2}.`,
  homeLeague: 'Back where it started',
  homeLeague_l: (p) =>
    `Started in ${theLeague(p.l1)}, then spent ${seasons(p.k)} abroad. The last club was back home: ${p.club} in ${theLeague(p.l2)}.`,
  twoTeams: 'A career in two halves',
  twoTeams_l: (p) => `Only two pro clubs: ${matches(p.a1)} for ${p.c1} and ${p.a2} for ${p.c2}.`,
  decade: 'The same locker for ten seasons',
  decade_l: (p) =>
    `${seasons(p.n)} at ${p.club}. Of ${matches(p.apps)} as a pro, ${p.k} were for this club.`,
  derby: 'Both sides of the derby',
  derby_l: (p) =>
    `Wore both shirts in the same derby: ${matches(p.a1)} for ${p.c1}, ${p.a2} for ${p.c2}.`,
  yearly: 'Never unpacked',
  yearly_l: (p) =>
    `Never spent two seasons in a row at one club in ${seasons(p.n)} as a pro. The last was ${p.club}.`,
  hundredHere: 'A hundred for one club',
  hundredHere_l: (p) =>
    `Scored ${goals(p.g)} for ${p.club}. Changed clubs ${times(p.k)}, but most of the goals came here.`,

  uni: 'By way of university',
  uni_l: (p) =>
    `Played ${seasons(p.k)} at university and turned pro with ${p.club} at ${p.age}. ${cap1(seasons(p.n))} followed.`,
  teen: 'A full season at nineteen',
  teen_l: (p) =>
    `Played ${matches(p.a)} for ${p.club} at 19, in the first year as a pro. It was ${p.apps} by retirement.`,
  slowStart: 'A door that opened late',
  slowStart_l: (p) =>
    `The first two pro seasons brought ${matches(p.a)} in total. By retirement it was ${p.apps}.`,
  euroFirst: 'A first contract in Europe',
  euroFirst_l: (p) =>
    `Left school straight for ${p.club} in ${theLeague(p.l)}. Played ${seasons(p.k)} in European leagues.`,
  leap: 'Several steps in one year',
  leap_l: (p) =>
    `In ${p.y}, a ${p.c1} player in ${theLeague(p.l1)}. A year later, playing for ${p.c2} in ${theLeague(p.l2)}.`,
  steps: 'One step at a time',
  steps_l: (p) => `${p.l1}, then ${p.l2}, then ${p.l3}. Bottom to top took ${n(p.k, 'year')}.`,
  bridge: 'The stepping-stone league',
  bridge_l: (p) =>
    `The first European club was ${p.c1} in ${theLeague(p.l1)}. By ${p.y} it was ${p.c2} in ${theLeague(p.l2)}.`,
  lower: 'A lower-league regular',
  lower_l: (p) => `${seasons(p.n)}, all in ${theLeague(p.ls)}. ${cap1(matches(p.apps))} in total.`,
  downMore: 'Down a league to play',
  downMore_l: (p) =>
    `Only ${matches(p.a)} for ${p.c1} in ${p.y}. Moved to ${p.c2} in ${theLeague(p.l)} and played ${p.b} the next year.`,
  smallAgain: 'Back to the small grounds',
  smallAgain_l: (p) =>
    `Once of ${p.c1} in ${theLeague(p.l1)}. Finished at ${p.c2} in ${theLeague(p.l2)}.`,

  bigTour: 'A tour of the big leagues',
  bigTour_l: (p) => `Played in ${p.k} of Europe’s top five leagues: ${p.ls}.`,
  continents: 'Shirts from four continents',
  continents_l: (p) =>
    `Played for clubs in Asia, Europe, North America and South America. ${n(p.ls, 'league')}, ${clubs(p.k)}.`,
  japan: 'The years in Japan',
  japan_l: (p) =>
    `${seasons(p.n)} and ${matches(p.apps)} in ${theLeague(p.l)}. The longest spell there was at ${p.club}.`,
  mlsEnd: 'A last shirt in North America',
  mlsEnd_l: (p) =>
    `Finished at ${p.club} in ${theLeague(p.l)}, after ${seasons(p.n)} and ${matches(p.apps)} in the league.`,
  saudiEnd: 'The last stop in the desert',
  saudiEnd_l: (p) =>
    `The final shirt was ${p.club}, in ${theLeague(p.l)}. ${matches(p.apps)} in that league over ${seasons(p.n)}.`,
  brazil: 'Seasons in Brazil',
  brazil_l: (p) =>
    `${seasons(p.n)} in ${theLeague(p.l)}, the longest spell at ${p.club}. ${p.cs == null ? `${cap1(goals(p.g ?? 0))} and ${assists(p.a ?? 0)}` : cap1(sheets(p.cs))} in the league.`,
  chinaEnd: 'One last season in China',
  chinaEnd_l: (p) =>
    `Spent the final season at ${p.club} in ${theLeague(p.l)}, aged ${p.age}, with ${matches(p.apps)} played.`,
  oneBig: 'One season in the big time',
  oneBig_l: (p) =>
    `${p.y} was the only year in Europe’s top five leagues. ${cap1(matches(p.apps))} for ${p.club} in ${theLeague(p.l)}.`,
  stayMvp: 'The MVP who never went to Europe',
  stayMvp_l: (p) =>
    `Named ${p.t} in ${p.y}. Never played in a European league, in any of ${seasons(p.n)} as a pro.`,
  homebody: 'A career inside the borders',
  homebody_l: (p) =>
    `Never left for a foreign league in ${seasons(p.n)} as a pro. ${cap1(clubs(p.k))} across ${p.ls}.`,
  oneLeague: 'One league, many clubs',
  oneLeague_l: (p) =>
    `Moved around ${clubs(p.k)}, but always in ${theLeague(p.l)}. ${cap1(matches(p.apps))} in all.`,
  bigEnd: 'A last day in the big leagues',
  bigEnd_l: (p) =>
    `Still in ${theLeague(p.l)} for the final season at ${p.age}. Played ${matches(p.apps)} for ${p.club} and called it a career.`,

  single: 'Just the one trophy',
  single_l: (p) => `One trophy in ${seasons(p.n)}: ${cup(p.t)} with ${p.club} in ${p.y}.`,
  lastFirst: 'The first trophy, in the last year',
  lastFirst_l: (p) =>
    `Went ${seasons(p.n)} without a trophy. Then won ${cup(p.t)} in the final season.`,
  schoolCup: 'The cup from school days',
  schoolCup_l: (p) =>
    `The last trophy was ${cup(p.t)} in ${p.y}. None came as a pro, over ${seasons(p.n)} and ${matches(p.apps)}.`,
  natOnly: 'Silverware with the national team',
  natOnly_l: (p) =>
    `Won nothing at club level in ${seasons(p.n)}. Won ${cup(p.t)} with the national team in ${p.y}.`,
  treble: 'The year of three cups',
  treble_l: (p) =>
    `Won the league, the domestic cup and the continental title with ${p.club} in ${p.y}. ${cap1(n(p.k, 'trophy', 'trophies'))} as a pro.`,
  double: 'League and cup in one year',
  double_l: (p) => `Did the double with ${p.club} in ${p.y}: ${cup(p.t1)} and ${cup(p.t2)}.`,
  threeInRow: 'Champions year after year',
  threeInRow_l: (p) =>
    `Won ${theLeague(p.l)} with ${p.club} every single year from ${p.y1} to ${p.y2}.`,
  manyLands: 'A title in every country',
  manyLands_l: (p) =>
    `League champion in ${p.k} different countries${p.k > 4 ? ', including' : ':'} ${p.ls}.`,
  lowHigh: 'Champion at both ends',
  lowHigh_l: (p) =>
    `Won ${cup(p.t1)} in ${p.y1} and ${cup(p.t2)} in ${p.y2}. Different levels, champion at both.`,
  ucl: 'Top of Europe',
  ucl_l: (p) => `Won ${cup(p.t)} with ${p.club} in ${p.y}, aged ${p.age}.`,
  acle: 'Top of Asia',
  acle_l: (p) =>
    `Won ${cup(p.t)} with ${p.club} in ${p.y}. Played ${matches(p.apps)} for the club in all.`,
  americas: 'A cup in the Americas',
  americas_l: (p) => `Won ${cup(p.t)} with ${p.club} in ${p.y}, aged ${p.age}.`,
  thursday: 'Europe’s other cup',
  thursday_l: (p) =>
    `Won ${cup(p.t)} with ${p.club} in ${p.y}. The UEFA Champions League never came.`,
  cupMan: 'Everything but the league',
  cupMan_l: (p) =>
    `Won the domestic cup ${times(p.k)} as a pro. The league never came in ${seasons(p.n)}.`,
  second: 'The runner-up years',
  second_l: (p) => `Finished second in the league ${times(p.k)}. Never finished first.`,
  lateCup: 'A first cup after thirty',
  lateCup_l: (p) =>
    `The first pro trophy came at ${p.age}: ${cup(p.t)} with ${p.club}, in the ${ordinal(p.k)} season as a pro.`,
  oldCup: 'The latest of trophies',
  oldCup_l: (p) => `Won ${cup(p.t)} with ${p.club} at ${p.age}. It was the last trophy.`,
  clubWorld: 'Best club in the world',
  clubWorld_l: (p) =>
    `Won ${cup(p.t)} with ${p.club} in ${p.y}, against champions from other continents.`,
  winMove: 'Win it, then move on',
  winMove_l: (p) =>
    `Won the league and changed clubs the next season ${times(p.k)}. The last time was ${p.y}, from ${p.c1} to ${p.c2}.`,
  oftenCup: 'Rarely a year without a cup',
  oftenCup_l: (p) => `Won something in ${p.k} of ${seasons(p.n)} as a pro.`,

  worldCup: 'On top of the world',
  worldCup_l: (p) =>
    `Won ${cup(p.t)} with the national team in ${p.y}. ${cap1(caps(p.caps))} in all.`,
  noWorldCup: 'One tournament missing',
  noWorldCup_l: (p) => `Won ${caps(p.caps)}, but never played at a ${p.wc}.`,
  wcGoal: 'A goal on the biggest stage',
  wcGoal_l: (p) => `Scored at the ${p.y} ${p.wc}. ${cap1(caps(p.caps))} in all.`,
  fewCaps: 'Caps to count on your fingers',
  fewCaps_l: (p) =>
    `${caps(p.caps)} for the national team. ${cap1(matches(p.apps))} at club level.`,
  lateCap: 'A late first call-up',
  lateCap_l: (p) =>
    `Made an international debut at ${p.age}, while at ${p.club}. Finished with ${caps(p.caps)}.`,
  teenCap: 'An early national team shirt',
  teenCap_l: (p) => `Made an international debut at ${p.age}. Finished with ${caps(p.caps)}.`,
  captain: 'The year of the armband',
  captain_l: (p) =>
    `Named national team captain in ${p.y}, while at ${p.club}. ${cap1(caps(p.caps))} in all.`,
  century: 'A hundred caps',
  century_l: (p) =>
    `Won ${caps(p.caps)}${p.g ? ` and scored ${goals(p.g)}` : ''} for the national team.`,
  lowerCap: 'Called up from the second tier',
  lowerCap_l: (p) =>
    `Made an international debut in ${p.y} as a ${p.club} player in ${theLeague(p.l)}. Finished with ${caps(p.caps)}.`,
  natCup: 'A continental cup with the national team',
  natCup_l: (p) => `Won ${cup(p.t)} with the national team in ${p.y}, aged ${p.age}.`,
  goldFlow: 'A gold medal and no time out',
  goldFlow_l: (p) =>
    `Won ${cup(p.t)} in ${p.y}. Played ${seasons(p.n)} as a pro without losing one to military service.`,
  olympic: 'On the Olympic podium',
  olympic_l: (p) => `Won ${cup(p.t)} in ${p.y}, aged ${p.age}.`,
  natFarewell: 'Two farewell matches',
  natFarewell_l: (p) =>
    `Said goodbye twice: once with the national team after ${caps(p.caps)}, once at home with ${p.club}.`,
  natScorer: 'Louder in national colors',
  natScorer_l: (p) => `Scored ${goals(p.g)} in ${caps(p.caps)}, better than one every two matches.`,

  gk40: 'In goal past forty',
  gk40_l: (p) =>
    `Still in goal for ${p.club} at ${p.age}. Kept ${sheets(p.cs)} in ${matches(p.apps)} that season.`,
  gkWall: 'The tightest of goals',
  gkWall_l: (p) => `Kept ${sheets(p.cs)} in ${matches(p.apps)} for ${p.club} in ${p.y}.`,
  gkBallon: 'A keeper on the shortlist',
  gkBallon_l: (p) =>
    `Came ${ordinal(p.r)} for the ${p.y} Ballon d’Or as a goalkeeper. ${cap1(sheets(p.cs))} in all.`,
  gkAssist: 'An assist from the goalkeeper',
  gkAssist_l: (p) => `Played ${matches(p.apps)} in goal. The records also show ${assists(p.a)}.`,
  gkNoCap: 'A goal the national team never saw',
  gkNoCap_l: (p) => `Kept ${sheets(p.cs)} in ${matches(p.apps)} at club level. Never won a cap.`,
  gkWait: 'The keeper who waited',
  gkWait_l: (p) =>
    `Only ${matches(p.a)} for ${p.club} in ${p.y}. After that came ${p.k} more in goal.`,
  gkAward: 'A shelf of keeper awards',
  gkAward_l: (p) =>
    `Voted the league’s best goalkeeper ${times(p.k)}. The first was ${p.t} in ${p.y}.`,
  gkMove: 'A keeper on the move',
  gkMove_l: (p) =>
    `Kept goal for ${clubs(p.k)} in ${n(p.ls, 'league')}. ${cap1(sheets(p.cs))} in all.`,
  gkNat: 'The nation’s last line',
  gkNat_l: (p) => `Won ${caps(p.caps)} as a goalkeeper. Kept ${sheets(p.cs)} at club level.`,
  gkYoung: 'In goal at twenty',
  gkYoung_l: (p) =>
    `Kept goal for ${p.club} in ${matches(p.a)} at ${p.age}, with ${sheets(p.cs)} that year.`,
  gkLate: 'Harder to beat with age',
  gkLate_l: (p) => `The best year for clean sheets came at ${p.age}: ${p.cs} for ${p.club}.`,
  gkHome: 'One goal, many years',
  gkHome_l: (p) => `Kept goal for ${p.club} for ${seasons(p.n)} and ${matches(p.apps)}.`,

  dfGoals: 'The defender who scored',
  dfGoals_l: (p) =>
    `Scored ${goals(p.g)} in ${matches(p.apps)} as a defender, ${p.best} of them in ${p.y} alone.`,
  dfNoGoal: 'A defender who rarely scored',
  dfNoGoal_l: (p) =>
    `${p.g ? `Just ${goals(p.g)}` : 'No goals'} in ${matches(p.apps)} as a pro. ${cap1(sheets(p.cs))}.`,
  dfWing: 'Assists from the touchline',
  dfWing_l: (p) => `Set up ${goals(p.a)} from full-back. The best year was ${p.y}, with ${p.best}.`,
  dfBallon: 'A defender on the shortlist',
  dfBallon_l: (p) =>
    `Made the 30-man Ballon d’Or shortlist in ${p.y} as a ${p.club} defender and came ${ordinal(p.r)}.`,
  dfAward: 'The best defender in the league',
  dfAward_l: (p) => `Won ${prize(p.t)} with ${p.club} in ${p.y}.`,
  dfMvp: 'A defender named MVP',
  dfMvp_l: (p) =>
    `Named ${p.t} in ${p.y} as a defender, with ${p.g ? goals(p.g) : 'no goals'} that season.`,
  dfOld: 'Still defending at thirty-eight',
  dfOld_l: (p) => `Played ${matches(p.apps)} in defense for ${p.club} at ${p.age}.`,
  dfWall: 'The year the door was locked',
  dfWall_l: (p) => `Part of ${sheets(p.cs)} in the ${p.club} defense in ${p.y}, a career best.`,
  dfNatGoal: 'A defender’s international goals',
  dfNatGoal_l: (p) => `Scored ${goals(p.g)} in ${caps(p.caps)} as a national team defender.`,
  dfYoung: 'In the back line at twenty',
  dfYoung_l: (p) =>
    `Played ${matches(p.a)} in one season as a ${p.club} defender at ${p.age}. The career total reached ${p.apps}.`,
  dfFirstGoal: 'A hundred matches to a first goal',
  dfFirstGoal_l: (p) =>
    `The first pro goal came for ${p.club} in ${p.y}, after ${matches(p.k)} in defense without one.`,
  dfBothWays: 'A defender with goals and assists',
  dfBothWays_l: (p) =>
    `${goals(p.g)} and ${assists(p.a)} as a ${p.club} defender in ${p.y}. All in one season.`,

  mfPass: 'Pass first',
  mfPass_l: (p) => `${assists(p.a)} from midfield, more than double the ${goals(p.g)}.`,
  mfGoals: 'A hundred goals from midfield',
  mfGoals_l: (p) =>
    `Scored ${goals(p.g)} as a pro midfielder. The best year was ${p.y}, with ${p.best}.`,
  mfQuiet: 'Small print in the match report',
  mfQuiet_l: (p) =>
    `${goals(p.g)} and ${assists(p.a)} in ${matches(p.apps)} as a pro. Fewer than one of either every seven matches.`,
  mfTenTen: 'Ten goals, ten assists',
  mfTenTen_l: (p) => `${goals(p.g)} and ${assists(p.a)} from the ${p.club} midfield in ${p.y}.`,
  mfAward: 'An award for the engine room',
  mfAward_l: (p) => `Won ${prize(p.t)} in ${p.y}. ${cap1(n(p.k, 'individual award'))} as a pro.`,
  dmGoals: 'Goals from deep',
  dmGoals_l: (p) => `Scored ${goals(p.g)} in ${matches(p.apps)} as a defensive midfielder.`,
  mfRating: 'Let the ratings talk',
  mfRating_l: (p) =>
    `Averaged 7.5 or better in ${p.k} of ${seasons(p.n)} as a pro. The best was ${p.r}.`,
  mfScorer: 'Top scorer from midfield',
  mfScorer_l: (p) => `Scored ${goals(p.g)} from midfield in ${p.y} and ${boot(p.t)}.`,
  mfEven: 'Goals and assists, side by side',
  mfEven_l: (p) => `${goals(p.g)} and ${assists(p.a)} from midfield. Almost the same number.`,
  mfTenAssists: 'Ten assists, every year',
  mfTenAssists_l: (p) => `Reached ten assists in ${seasons(p.k)} running, from ${p.y1} to ${p.y2}.`,
  mfNat: 'The heart of the national team',
  mfNat_l: (p) => `Won ${caps(p.caps)} as a midfielder. The longest club stay was at ${p.club}.`,

  fwNoTitle: 'Top scorer, never champion',
  fwNoTitle_l: (p) =>
    `Scored ${goals(p.g)} in ${p.y} and ${boot(p.t)}. Never won a league title as a pro.`,
  fwDrought: 'The year the goals stopped',
  fwDrought_l: (p) =>
    `${p.g1 ? `Only ${goals(p.g1)}` : 'Not a single goal'} in ${p.y1}. ${p.g2} in ${p.y2}.`,
  fwLeagues: 'A goal in every league',
  fwLeagues_l: (p) =>
    `Scored for clubs in ${n(p.k, 'different league')}. ${cap1(goals(p.g))} as a pro.`,
  fwLateBest: 'A best season after thirty-three',
  fwLateBest_l: (p) => `The best scoring season came at ${p.age}: ${goals(p.g)} for ${p.club}.`,
  fwYoung: 'Double figures at twenty',
  fwYoung_l: (p) =>
    `Scored ${goals(p.g)} for ${p.club} at ${p.age}. The pro total went on to reach ${p.total}.`,
  fwEuro: 'More goals than anyone in Europe',
  fwEuro_l: (p) => `Scored ${goals(p.g)} for ${p.club} in ${p.y} and won ${prize(p.t)}.`,
  fwTwoBoots: 'Top scorer in two leagues',
  fwTwoBoots_l: (p) => `${cap1(boot(p.t1))} in ${p.y1} and ${boot(p.t2)} in ${p.y2}.`,
  fwOld: 'Still scoring at thirty-eight',
  fwOld_l: (p) =>
    `Scored ${goals(p.g)} for ${p.club} at ${p.age}. It was the last season in double figures.`,
  fwTen: 'Double figures, every year',
  fwTen_l: (p) => `Scored ten or more in ${seasons(p.k)} running, from ${p.y1} to ${p.y2}.`,
  fwHelper: 'The year of more assists than goals',
  fwHelper_l: (p) => `${goals(p.g)} and ${assists(p.a)} up front for ${p.club} in ${p.y}.`,

  ballon: 'The Ballon d’Or year',
  ballon_l: (p) => `Won the Ballon d’Or in ${p.y} with ${p.club}, aged ${p.age}.`,
  ballonNear: 'A step from the Ballon d’Or',
  ballonNear_l: (p) =>
    `Came ${ordinal(p.r)} for the Ballon d’Or in ${p.y}. First place never came.`,
  nominee: 'One of the thirty',
  nominee_l: (p) =>
    `Made the 30-man Ballon d’Or shortlist ${times(p.k)}. The best finish was ${ordinal(p.r)} in ${p.y}.`,
  bestXi: 'A regular in the Best XI',
  bestXi_l: (p) => `Picked for the season’s Best XI ${times(p.k)}. Never the league MVP.`,
  mvpMove: 'MVP, then a new shirt',
  mvpMove_l: (p) => `Named ${p.t} with ${p.c1} in ${p.y}. A ${p.c2} player by the next season.`,
  noAward: 'No awards, just matches',
  noAward_l: (p) =>
    `Not one individual award. ${cap1(matches(p.apps))} over ${seasons(p.n)} as a pro.`,
  schoolAward: 'The awards stayed at school',
  schoolAward_l: (p) =>
    `The last individual award came at school in ${p.y}: ${p.t}. ${cap1(matches(p.apps))} as a pro brought no more.`,
  oldAward: 'An award past thirty-five',
  oldAward_l: (p) => `Still winning awards with ${p.club} at ${p.age}. The last was ${p.t}.`,
  puskas: 'One goal that won an award',
  puskas_l: (p) => `Won ${prize(p.t)} in ${p.y} for a strike at ${p.club}.`,
  twoMvp: 'The best player in two leagues',
  twoMvp_l: (p) => `Named ${p.t1} in ${p.y1} and ${p.t2} in ${p.y2}.`,
  young: 'After the rookie award',
  young_l: (p) =>
    `Won ${prize(p.t)} in ${p.y}. Played ${p.k} more ${plural(p.k, 'match', 'matches')} after that.`,
  assistKing: 'Used to topping the assists',
  assistKing_l: (p) => `Led the league in assists ${times(p.k)}. ${cap1(assists(p.a))} as a pro.`,

  early: 'An early peak',
  early_l: (p) =>
    `Hit a career-best OVR of ${p.ovr} at ${p.age}. Played ${seasons(p.k)} after that.`,
  stopTop: 'Stopping at the top',
  stopTop_l: (p) =>
    `The final season’s OVR of ${p.ovr} was the highest of all. Retired at ${p.age}.`,
  shortCups: 'Short career, full cabinet',
  shortCups_l: (p) =>
    `Retired at ${p.age} with ${n(p.k, 'trophy', 'trophies')} from ${seasons(p.n)} as a pro.`,
  shortNat: 'An early goodbye to the national team',
  shortNat_l: (p) => `Retired at ${p.age}, already with ${caps(p.caps)}.`,
  flat: 'Ten years at one level',
  flat_l: (p) =>
    `OVR stayed between ${p.lo} and ${p.hi} from ${p.y1} to ${p.y2}. No big rise, no big fall.`,
  gapYear: 'The nearly empty year',
  gapYear_l: (p) => `Only ${matches(p.a)} in ${p.y}. Back to ${p.b} the year after.`,
  iron: 'Never missed a year',
  iron_l: (p) => `The quietest of ${seasons(p.n)} as a pro still had ${matches(p.lo)}.`,
  growth: 'The longest way up',
  growth_l: (p) =>
    `Started with an OVR of ${p.a} and peaked at ${p.b}. That is ${n(p.k, 'point')} up.`,
  humble: 'More years than numbers',
  humble_l: (p) =>
    `OVR never went above ${p.ovr}. Still played ${matches(p.apps)} over ${seasons(p.n)} as a pro.`,
  lastBest: 'The last was the best',
  lastBest_l: (p) =>
    `${matches(p.apps)} for ${p.club} in the final season, with an average rating of ${p.r}. The best of the whole pro career.`,
  lastQuiet: 'A quiet last season',
  lastQuiet_l: (p) =>
    `${matches(p.a)} for ${p.club} in the final season. ${p.apps} in all as a pro.`,
  lastFull: 'A full season to finish',
  lastFull_l: (p) => `Played ${matches(p.a)} for ${p.club} in the final season, at ${p.age}.`,
  oldest: 'On the pitch past forty-four',
  oldest_l: (p) => `Turned pro in ${p.y1} and was still playing in ${p.y2}. Retired at ${p.age}.`,
  secondWind: 'Best ratings after thirty-four',
  secondWind_l: (p) => `The best season rating came at ${p.age}: ${p.r} with ${p.club}.`,

  yOneClub: 'The first club was everything',
  yOneClub_l: (p) => `${p.club} was the only pro club. Retired at ${p.age} after ${seasons(p.n)}.`,
  yHurry: 'A few busy years',
  yHurry_l: (p) => `${clubs(p.k)} in ${seasons(p.n)} as a pro. The last was ${p.club}.`,
  yBig: 'Young days in the big league',
  yBig_l: (p) =>
    `Reached a big league with ${p.club} in ${theLeague(p.l)} in ${p.y}. Retired at ${p.age}.`,
  yCupless: 'Before the first cup',
  yCupless_l: (p) => `${seasons(p.n)} as a pro. Retired at ${p.age} without a pro trophy.`,
  yCup: 'A cup from younger days',
  yCup_l: (p) =>
    `Won ${cup(p.t)} with ${p.club} in ${p.y}. It was the first pro trophy, before retiring at ${p.age}.`,
  yClimb: 'Stopped on the way up',
  yClimb_l: (p) =>
    `Started in ${theLeague(p.l1)} and climbed to ${theLeague(p.l2)}. Retired at ${p.club}, aged ${p.age}.`,
  ySchool: 'Longer at school than as a pro',
  ySchool_l: (p) => `${seasons(p.s)} at school, ${p.n} as a pro. More time on the school pitch.`,
  yLow: 'Young years in the lower leagues',
  yLow_l: (p) =>
    `${seasons(p.n)} in ${theLeague(p.ls)}. Finished on ${matches(p.apps)}, none in a top division.`,
  yGrow: 'Grew up fast',
  yGrow_l: (p) => `Started with an OVR of ${p.a} and reached ${p.b} before retiring at ${p.age}.`,
  yAward: 'An award and an early exit',
  yAward_l: (p) =>
    `${p.k === 1 ? `One individual award: ${p.t}` : `${p.k} individual awards, including ${p.t}`} in ${p.y}. Retired at ${p.age}.`,
  yBusy: 'Many matches in a few years',
  yBusy_l: (p) =>
    `Only ${seasons(p.n)} as a pro, but ${matches(p.apps)}. That is about ${p.avg} a season.`,
  yBench: 'Years of waiting for a place',
  yBench_l: (p) =>
    `Played ${matches(p.apps)} in ${seasons(p.n)} as a pro. The busiest year had ${p.best}.`,
  yAbroad: 'Over the border, still young',
  yAbroad_l: (p) =>
    `Started in ${theLeague(p.l1)} and joined ${p.club} in ${theLeague(p.l2)} in ${p.y}. It was the first league abroad.`,
  yReturn: 'Home early',
  yReturn_l: (p) =>
    `Played ${seasons(p.k)} abroad, then finished at ${p.club} in ${theLeague(p.l)}.`,
  yService: 'Not long after discharge',
  yService_l: (p) =>
    `Finished military service in ${p.y}. Played ${n(p.k, 'more season')} and ${matches(p.apps)}, then retired.`,
  yGoals: 'Short career, many goals',
  yGoals_l: (p) => `Scored ${goals(p.g)} in ${matches(p.apps)} before retiring at ${p.age}.`,
  yMakers: 'Short career, many assists',
  yMakers_l: (p) => `Made ${assists(p.a)} in ${matches(p.apps)} before retiring at ${p.age}.`,
  yLocks: 'A goal locked in no time',
  yLocks_l: (p) => `Kept ${sheets(p.cs)} in ${matches(p.apps)} before retiring at ${p.age}.`,
  yBack: 'A young defender’s clean sheets',
  yBack_l: (p) => `Part of ${sheets(p.cs)} as a defender. Retired at ${p.club}, aged ${p.age}.`,

  sangmuAward: 'An award in the army team',
  sangmuAward_l: (p) =>
    `Won ${prize(p.t)} in ${p.y} while serving with Sangmu. Played ${p.k} more ${plural(p.k, 'match', 'matches')} after discharge.`,
  serve: 'Seasons given to military service',
  serve_l: (p) =>
    `Lost ${seasons(p.k)} to military service from ${p.y}. Came back for ${p.apps} more ${plural(p.apps, 'match', 'matches')}.`,
  sangmuBest: 'The best ratings came in the army',
  sangmuBest_l: (p) => `The best season rating came with Sangmu, the army team: ${p.r} in ${p.y}.`,

  rehabShort: 'A short time after rehab',
  rehabShort_l: (p) =>
    `Came back from rehab in ${p.y}. Played ${matches(p.apps)} from the next year on.`,
  rivalWin: 'One place, two rivals',
  rivalWin_l: (p) =>
    `Beat a rival to a national team place in ${p.y}. ${cap1(caps(p.caps))} in all.`,
  rivalMate: 'The rival became a roommate',
  rivalMate_l: (p) =>
    `Made the first move with a rival in ${p.y} and shared a room on national duty. Played ${p.k} more pro ${plural(p.k, 'match', 'matches')} after that.`,
  letter: 'A reply to a young fan',
  letter_l: (p) =>
    `Wrote back to a young fan before their first match in ${p.y}. Played ${p.apps} more ${plural(p.apps, 'match', 'matches')} after that.`,
  scandalOver: 'After the rumors died down',
  scandalOver_l: (p) =>
    `Stories about off-pitch life faded in ${p.y}. Played ${p.apps} more ${plural(p.apps, 'match', 'matches')} after that.`,
  scandalTag: 'Playing with a label',
  scandalTag_l: (p) =>
    `Off-pitch life got the blame in ${p.y}, and the label stuck. Played ${p.apps} more ${plural(p.apps, 'match', 'matches')} all the same.`,
  mentorGo: 'The year the old coach called',
  mentorGo_l: (p) =>
    `Said yes in ${p.y} when an old mentor changed clubs and asked for company. Played ${p.k} more pro ${plural(p.k, 'season', 'seasons')} after that.`,
  mentorStay: 'The one who stayed behind',
  mentorStay_l: (p) =>
    `Let an old mentor leave in ${p.y} and stayed at ${p.club}. Played ${matches(p.apps)} for the club in all.`,
  euroSick: 'Nights of missing home cooking',
  euroSick_l: (p) =>
    `Homesick at ${p.club} in ${p.y}. Still played ${seasons(p.k)} in European leagues.`,
  euroTalk: 'Getting the dressing-room jokes',
  euroTalk_l: (p) =>
    `Learned the language first at ${p.club} in ${p.y}. Played ${seasons(p.k)} in European leagues.`,
  euroNever: 'The flight never taken',
  euroNever_l: (p) =>
    `Once got ready for a move to Europe but never played there. In ${seasons(p.n)} as a pro, the longest stay was at ${p.club}.`,

  academy: 'The one who left a pitch behind',
  academy_l: (p) =>
    `Used the savings to open a youth academy at retirement, after ${matches(p.apps)} as a pro.`,
  charity: 'The one who set up a foundation',
  charity_l: (p) =>
    `Used the savings to set up a charity foundation at retirement, after ${seasons(p.n)} as a pro.`,
  backClub: 'A gift to the first club',
  backClub_l: (p) =>
    `Gave the savings to the first pro club at retirement: ${p.club}, joined in ${p.y}.`,
  collector: 'What stayed in the cabinet',
  collector_l: (p) =>
    `Finds from the auctions fill the cabinet after ${seasons(p.n)} as a pro: ${p.ls}.`,
  snub: 'The one who turned down bigger leagues',
  snub_l: (p) =>
    `Had offers from a higher league and stayed put ${times(p.k)}. The longest stay was ${p.club}, ${seasons(p.n)}.`,
  longShot: 'One bet on long odds',
  longShot_l: (p) =>
    `A choice with a ${p.p}% chance came off. ${cap1(n(p.k, 'gamble'))} in the whole career.`,
  pay: 'Following the contract',
  pay_l: (p) =>
    `Moved for a big raise, not a higher league, ${times(p.k)}. Changed clubs ${times(p.m)} in all.`,
};
