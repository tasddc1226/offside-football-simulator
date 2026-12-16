import { errors as ko } from './i18n/ko/managerStyle.js';
import { errors as en } from './i18n/en/managerStyle.js';
import { errors as ja } from './i18n/ja/managerStyle.js';
import { errors as zh } from './i18n/zh/managerStyle.js';
import type { Lang } from './lang.js';
/** T-11-886 감독 성향 바꾸기 오류 문장(요청 언어). */
export const managerStyleErrors = (lang: Lang) => ({ ko, en, ja, zh })[lang];
