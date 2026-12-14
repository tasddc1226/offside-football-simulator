import type { Translation } from '@offside/contracts/i18n';
import type { GStatsMsgs } from '../ko/gStats';

export const gStats: Translation<GStatsMsgs> = {
  potAch0: '生まれ持った限界を超えました。',
  potAch1: '才能を最後まで引き出しました。',
  potAch2: '少しだけ余力を残して去りました。',
  potAch3: '咲ききらなかった才能でした。',
  rescoutLate: '遅咲きの才能という評価です。',
  rescoutEarly: '成長曲線が予想より早く頭打ちになったという評価です。',
  rescoutNarrow: '評価の幅が絞られました。',
  rescoutFinal: '実際のポテンシャルは引退時に公開され、その時さらに変わっていることがあります。',
  rescoutLog: (p) =>
    `スカウト再評価：ポテンシャル ${p.before} → ${p.after}ランク。${p.note}${p.fin}`,
  rescoutNote: (p) =>
    `スカウト再評価 · ポテンシャル ${p.before} → ${p.after}${p.fin && `。${p.fin}`}`,
  chipCond: 'コンディション',
  chipMorale: '士気',
  chipFame: '人気',
  chipTrust: '監督の信頼',
  chipMoney: '資金',
  chipInjury: 'ケガ',
  chipOut: (p) => `${p.n}試合欠場`,
  chipPot: 'ポテンシャル',
  chipPotUp: '上昇',
  twistSafe: (p) => `安全策の代償 · ${p.why}`,
  twistUp: (p) => `思わぬ収穫 · ${p.label} +${p.d}`,
  costMoraleLabel: '士気',
  costMoraleWhy: '挑戦しなかった心残り',
  costMoraleWhy2: 'SNSに付いた「消極的」というコメント',
  costMoraleWhy3: '寝る前に何度も浮かんだあの場面',
  costTrustLabel: '監督の信頼',
  costTrustWhy: '監督の生ぬるい評価',
  costTrustWhy2: 'コーチ陣の会議で出た「決め手がない」という言葉',
  costFameLabel: '名声',
  costFameWhy: '「無難だった」という評価',
  costFameWhy2: '記事一本出ないまま過ぎた一週間',
};
