// T-11-511 시즌 패스 그리기 값(웹 owner/SeasonPass.svelte · 앱 screens/owner/SeasonPass.tsx가 같이 쓴다).
import type { SeasonPassSeason } from '@offside/contracts';
import { SEASON_GAUGE } from '@offside/contracts/season-gauge';
import {
  PASS_BONUS_FROM,
  passRewardBetween,
  passRewardTotal,
  SEASON_PASS_TIERS,
  tiersFor,
} from '@offside/contracts/season-pass';
import { rewardText } from './attendance-view';

export type PassTierState = 'claimed' | 'open' | 'locked';
export type PassTierKind = 'now' | 'base' | 'bonus';

/** 단계표: 받은 단계 · 열린 단계 · 아직 잠긴 단계. 패스가 없어도 진행도로 열린 단계는 'open'이다(받기는 패스가 있어야 한다). */
export const passTiers = (s: SeasonPassSeason) =>
  tiersFor(s.season).map((t) => ({
    tier: t.tier,
    need: t.need,
    /** 'now' = 사면 바로 받는 단계, 'bonus' = 기본 단계 뒤 보너스 단계(T-11-519). */
    kind: (t.need === 0 ? 'now' : t.need >= PASS_BONUS_FROM ? 'bonus' : 'base') as PassTierKind,
    items: t.reward,
    reward: rewardText(t.reward),
    state: (t.tier <= s.claimed
      ? 'claimed'
      : t.tier <= s.tier
        ? 'open'
        : 'locked') as PassTierState,
  }));

/** 다음 단계와 남은 은퇴 수. 다 열었으면 null. */
export function passNext(s: SeasonPassSeason) {
  const t = tiersFor(s.season)[s.tier];
  return t ? { tier: t.tier, left: t.need - s.progress } : null;
}

/** 받을 보상이 있나(산 패스에서 열렸지만 받지 않은 단계). */
export const passClaimable = (s: SeasonPassSeason) => s.owned && s.tier > s.claimed;

/**
 * T-11-748 패스가 없는 구단주가 지금 사면 바로 받는 보상(1단계 + 진행도로 이미 열린 단계). 패스가 있으면 빈 보상.
 * 앞으로 열릴 단계(전체 합계)를 지금 받는 보상처럼 보이지 않게 열린 단계까지만 합친다.
 */
export const passBuyNowItems = (s: SeasonPassSeason) =>
  s.owned ? {} : passRewardBetween(0, Math.max(1, s.tier), s.season);
export const passBuyNowText = (s: SeasonPassSeason) => rewardText(passBuyNowItems(s));

/** 단계 수(모든 시즌이 같다, T-11-854). */
export const PASS_TIER_COUNT = SEASON_PASS_TIERS.length;
/** 그 시즌 패스의 모든 단계 보상 합계 문구. */
export const passTotalText = (season: number) => rewardText(passRewardTotal(season));
/** 진행도 규칙 안내에 넣는 숫자. */
export const PASS_RULE = { age: SEASON_GAUGE.fullAge, daily: SEASON_GAUGE.dailyCap };
