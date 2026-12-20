import type { Translation } from '../core';
import type { WebPayMsgs } from '../ko/webPay';

export const webPay: Translation<WebPayMsgs> = {
  portraitTitle: 'AI portrait tickets',
  portraitNote:
    'Turn a player photo into pixel art in the AI portrait vault. Each paid ticket includes one retry with the same photo.',
  rerollTitle: 'Reroll tickets',
  boostTitle: 'Boost tickets',
  rerollNote: 'Draw a new set of player candidates.',
  quantity: (p) => `×${p.n}`,
  title: 'Buy on the web',
  sub: 'Pay by card, PayPal, or a local payment method. Items go straight to this owner account.',
  pack: (p) =>
    `${p.n} ${{ reroll: 'reroll tickets', boost: 'boost tickets', scout: 'premium scout tickets', portrait: 'AI portrait tickets', physique: 'Retired card physique ticket', rename: 'player rename tickets' }[p.item] ?? p.item}`,
  price: (p) => `from ₩${p.won}`,
  priceNote: 'Checkout shows the price in your local currency, including tax.',
  opening: 'Opening checkout…',
  startFail: "Couldn't open checkout. Please try again in a moment.",
  confirming: 'Confirming payment…',
  donePass: 'Payment complete. Your season pass is open.',
  doneMember: 'Payment complete. Your membership perks have started.',
  done: 'Payment complete. Your items are in.',
  pending:
    "Your items will arrive once the payment is confirmed. If you didn't pay, you can ignore this.",
  canceled: 'This payment was refunded, so the items were taken back.',
  confirmSum: (p) => `${p.pack} · ${p.price}`,
  confirmLead: "You'll pay on Xsolla's checkout page, then come back here.",
  payKakao: 'Pay with KakaoPay',
  payOther: 'Pay by card or another method',
  payGo: 'Go to checkout',
  payCancel: 'Cancel',
  refund:
    'You can request a refund for unused items within 7 days of payment. Used items are not refundable. Contact: contact@offside-lab.com',
};
