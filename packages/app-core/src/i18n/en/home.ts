import type { Translation } from '../core';
import type { HomeMsgs } from '../ko/home';
import { plural } from './_util';

export const home: Translation<HomeMsgs> = {
  currentSub: 'Career in progress',
  currentLine: (p) => `${p.club} · Age ${p.age} · ${p.pos}`,
  currentMeta: (p) => `${p.year} season · ${p.phase} · OVR ${p.ovr}`,
  newCareer: 'New career',
  continueCareer: (p) => `Continue as ${p.name} →`,
  continueBtn: 'Continue →',
  kickoffLine1: 'This life is football',
  kickoffLine2: 'From senior year to retirement,',
  kickoffLine3: 'live as one player',
  kickoffSub: 'Your choices in training, transfers and events shape your career.',
  kickoffBtn: 'Kick off a new career →',
  conflictTitle: 'This career is saved to another account',
  conflictBody: (p) =>
    `You're logged in to a different account now, so ${p.name}'s records aren't being saved to the server. Log back in to the original account and they pick up where they left off.`,
  conflictAdopt: 'Record under this account',
  conflictKeep: 'Keep on this device only',
  marketTitle: 'Transfer window',
  marketSub: 'Buy and sell players · prices →',
  inviteSub: (p) =>
    `You and your friend each get ${p.n} reroll tickets + ${p.s} premium scout ticket →`,
  dexTitle: 'Event odds',
  dexSubWeb: 'See the success odds for each choice →',
  galleryTitle: 'Community gallery ↗',
  gallerySub:
    'Show off careers, swap tips and make suggestions on DCinside (Korean-language forum)',
  firstsTitle: 'Server firsts',
  firstsCount: (p) => `Server firsts ${p.done} / ${p.total}`,
  firstsEmpty: 'See who was first among all players',
  chatLabel: 'Chat',
  chatLabelUnread: (p) => `Chat, ${plural(p.n, 'unread message')}`,
  chatStatusUnread: (p) => plural(p.n, 'unread chat message'),
  more: 'More',
  moreAria: (p) => `More ${p.what}`,
  newsTagNotice: 'Notice',
  newsTagRelease: 'Update',
  newsFailed: "Couldn't load the news.",
  newsEmpty: 'No posts yet.',
  pinned: 'Pinned',
  // T-11-440 이번에 앱을 연 뒤 아직 열지 않은 새 글 표시
  postNew: 'NEW',
  tagTransfer: 'Transfer',
  tagDebut: 'Turned pro',
  tagFirst: 'Server first',
  tagRecord: 'Server record',
  tickerAria: 'Transfer and server record news',
  // T-11-440 전광판 멈춤 버튼
  tickerPause: 'Pause the ticker',
  tickerPlay: 'Play the ticker',
  tickerIdle: 'Transfer news and server firsts show up here',
  tickerAge: (p) => `(age ${p.age})`,
};
