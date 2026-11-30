// ───────── 오늘의 커리어 남은 시간 · 날짜 (웹 · 앱 공용, T-11-865b) ─────────
// 홈 칸 · 게임 띠가 쓰는 가벼운 부분. 그날 선수를 만드는 엔진(daily-player)을 불러오지 않는다.
import { dailyEndsAt } from '@offside/contracts/daily-challenge';
import { dailyChallengeText as L } from './i18n/ko/dailyChallenge.js';

/** 남은 시간("3시간 12분" · "12분"). 끝났으면 0분. */
export function dailyLeftText(endsAt: string, now = Date.now()): string {
  const min = Math.max(0, Math.floor((Date.parse(endsAt) - now) / 60_000));
  const h = Math.floor(min / 60);
  return h > 0 ? L.hm({ h, m: min % 60 }) : L.m({ m: min });
}

/** 게임 화면 위 띠 문구(데일리 판일 때만). */
export const dailyBand = (day: string, now = Date.now()): string =>
  L.band({ t: dailyLeftText(dailyEndsAt(day), now) });

/** 날짜 표시(M/D). 언어마다 같은 숫자 표기로 둔다. */
export const dailyDateLabel = (day: string): string => {
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
};
