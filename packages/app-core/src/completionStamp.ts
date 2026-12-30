// T-11-1004 완주 도장 화면 규칙(웹 · 앱 공용). 서버가 은퇴 응답에 실은 결과만 그린다 — 기기는 도장을 세지 않고 따로 묻지도 않는다.
// 규칙 · 켜고 끄는 법: contracts completion-stamp.ts, docs/operations/completion-stamps.md.
import { scoutPityAt, scoutPityView, type ScoutPity } from '@offside/contracts/cup';
import {
  COMPLETION_STAMP,
  STAMP_STATES,
  stampRules,
  stampShown,
  type StampResult,
} from '@offside/contracts/completion-stamp';
import { latestBalance } from '@offside/game/balance';
import { loadKey, saveKey } from '@offside/game/storage';
import { completionStampText as L } from './i18n/ko/completionStamp';

const KEY = 'ft_stamp';
type Saved = StampResult & { careerId: string };

/** 은퇴 응답(data.stamp)을 마지막 은퇴 한 건만 남긴다. 모양이 다르면(꺼짐 · 옛 서버) 아무것도 쓰지 않는다. */
export function noteStampResult(careerId: string, stamp: unknown): void {
  const s = stamp as Partial<StampResult> | null | undefined;
  if (!s || !STAMP_STATES.includes(s.state!) || !(s.need! > 0) || !(s.have! >= 0)) return;
  saveKey(KEY, { careerId, state: s.state, have: s.have, need: s.need });
}

export const stampResultFor = (careerId: string): StampResult | null => {
  const s = loadKey<Saved>(KEY);
  return careerId && s?.careerId === careerId ? s : null;
};

export type StampCard = { state: StampResult['state']; have: number; need: number; text: string };

/** 은퇴 화면 도장 칸. 이 커리어로 받은 결과가 없으면 null(칸 없음). */
export function stampCard(careerId: string): StampCard | null {
  const s = stampResultFor(careerId);
  if (!s) return null;
  const { state, have, need } = s;
  const text =
    state === 'grant'
      ? L.grant({ need })
      : state === 'capped'
        ? L.capped
        : state === 'guest'
          ? L.guest
          : L.stamp({ left: need - have });
  return { state, have, need, text };
}

/** 지금 서버 설정에서 도장이 켜져 있는가(꺼져 있으면 은퇴 화면이 도장 칸 코드도 부르지 않는다). */
export const stampOn = (): boolean => latestBalance().values.completionStampNeed > 0;

/**
 * 후보 화면의 S 확정 안내. sure = 남은 확정 수, scouts = 가진 스카우트권. 천장이 찬 장이면 천장이 먼저 쓰이고 도장 확정은 남는다.
 */
export function stampSureNote(sure: number, scouts: number, pity: ScoutPity): string | null {
  if (sure < 1) return null;
  if (scouts < 1) return L.sureKeep({ n: sure });
  const v = scoutPityView(pity);
  return v.sureIn <= 1 || v.eliteIn <= 1 ? L.sureAfterPity({ n: sure }) : L.sureNext({ n: sure });
}

/** 절반에게만 연 동안에는 누구에게 보일지 알려면 계정이 있어야 한다. */
export const stampNeedsAccount = (): boolean => {
  const r = stampRules(latestBalance().values);
  return r.need > 0 && r.share < 1;
};

/** '확률과 공정성'에 더하는 줄. 꺼져 있거나 이 계정에 열리지 않았으면 null. */
export function stampFairnessNote(profileId: string | null | undefined): string | null {
  const r = stampRules(latestBalance().values);
  if (r.need < 1 || !(r.share >= 1 || (profileId && stampShown(r, profileId)))) return null;
  const { floor } = scoutPityAt();
  return L.fairness({
    age: COMPLETION_STAMP.minAge,
    season: COMPLETION_STAMP.fromSeason,
    need: r.need,
    cap: r.weekCap,
    s: COMPLETION_STAMP.sureFloor,
    ...(floor ? { floor } : {}),
  });
}
