import type { Translation } from '../core';
import type { CompletionStampMsgs } from '../ko/completionStamp';

export const completionStamp: Translation<CompletionStampMsgs> = {
  title: 'Completion stamps',
  count: (p) => `${p.have}/${p.need}`,
  stamp: (p) =>
    `Complete ${p.left} more ${p.left === 1 ? 'player' : 'players'} to get a scout ticket with S guaranteed.`,
  grant: (p) => `You collected ${p.need} stamps and got 1 scout ticket with S guaranteed.`,
  capped: "You already got this week's ticket. Stamps start again Monday at 00:00 KST.",
  guest: 'Link your account to collect stamps from your next completed player.',
  sureNext: (p) =>
    `S guaranteed: ${p.n}. Your next premium scout ticket brings 1 S candidate for sure.`,
  sureAfterPity: (p) =>
    `S guaranteed: ${p.n}. Your next ticket uses the pity first. The guarantee from stamps goes to the ticket after that.`,
  sureKeep: (p) =>
    `S guaranteed: ${p.n} left. You can use it when you get another premium scout ticket.`,
  done: (p) =>
    `Your guarantee from completion stamps brought an S candidate. ${p.n} premium scout tickets left.`,
  fairness: (p) =>
    `Completion stamps: signed-in owners get 1 stamp each time a player they raised retires at ${p.age} or older. ${p.need} stamps give 1 premium scout ticket with S guaranteed. The limit is ${p.cap} a week, and collecting starts again Monday at 00:00 KST. Only players started from season ${p.season} count, and the daily career doesn't. The guarantee from stamps makes 1 candidate's potential S (${p.s} or higher). ${p.floor ? `It is not the pity guarantee, which gives ${p.floor} or higher. ` : 'It is separate from the pity guarantee. '}If the pity is due on a ticket, the pity is used first and the stamp guarantee stays. Using the stamp guarantee leaves your S pity count as it is and adds 1 to your total ticket count.`,
};
