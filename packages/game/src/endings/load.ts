// 엔딩 표와 지금 언어의 문구를 은퇴할 때만 불러온다(압축해도 한 언어에 약 20KB라 첫 화면 묶음에 넣지 않는다).
// 못 불러와도 은퇴와 은퇴 화면은 그대로 되어야 하므로 실패는 던지지 않고 null이다. 다음에 부르면 다시 시도한다.
import type { LegendSnapshot } from '@offside/contracts';
import { getLocale, type Locale } from '@offside/contracts/i18n';
import type { CareerEnding, EndingTexts } from './index.js';

export type EndingPicker = (d: LegendSnapshot) => CareerEnding;

const TEXTS: Record<Locale, () => Promise<EndingTexts>> = {
  ko: async () => (await import('../i18n/ko/gEndings.js')).gEndingsKo,
  en: async () => (await import('../i18n/en/gEndings.js')).gEndings,
  ja: async () => (await import('../i18n/ja/gEndings.js')).gEndings,
  zh: async () => (await import('../i18n/zh/gEndings.js')).gEndings,
};

let ready: { locale: Locale; pick: EndingPicker } | null = null;

/** 이미 불러왔으면 바로 쓴다(지금 언어 것이 아니면 null). */
export const endingPicker = (): EndingPicker | null =>
  ready?.locale === getLocale() ? ready.pick : null;

export async function loadEndings(): Promise<EndingPicker | null> {
  const now = endingPicker();
  if (now) return now;
  const locale = getLocale();
  try {
    const [{ pickEnding }, texts] = await Promise.all([import('./index.js'), TEXTS[locale]()]);
    ready = { locale, pick: (d) => pickEnding(d, texts) };
    return ready.pick;
  } catch {
    return null;
  }
}
