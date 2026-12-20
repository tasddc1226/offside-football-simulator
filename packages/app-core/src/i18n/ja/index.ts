// 일본어 사전 묶음 — 파일 이름 = ns() 이름 = export 이름 = 여기 키. 일본어 사용자에게만 불러온다(웹은 지연 청크).
// 직접 고치지 않는다: node tooling/scripts/i18n-index.mjs
import { ja as gameEngine } from '@offside/game/i18n/ja/index';
import * as messages from './_messages';

export const ja = {
  ...gameEngine,
  ...messages,
};
