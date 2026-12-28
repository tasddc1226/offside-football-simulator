// T-11-998 보상형 광고 버튼 한 벌. 광고가 연달아 실패해 쉬는 동안(platform/rewardPause) 잠그고 남은 시간을 배지로 보인다.
// 바로 볼 수 있는 광고가 있거나, 광고 없이 받는 사람(광고 제거 · 멤버십)이거나, 다른 까닭으로 이미 꺼진 버튼은 그대로 둔다.
// 매초 다시 그리는 것은 이 버튼뿐이다. 새 광고 버튼도 Btn 대신 이것을 쓴다.
import { useEffect } from 'react';
import { useSnapshot } from 'valtio';
import { adPauseText as L } from '@offside/app-core/i18n/ko/adPause';
import { adFree, adsOff } from '../platform/adFree';
import { rewardOffer, rewardUnit, type RewardPlacement } from '../platform/rewarded';
import { noteLocked, rewardPause } from '../platform/rewardPause';
import { Btn, type BtnProps } from './Btn';
import { Txt } from './Txt';

/** 잠겼으면 남은 초, 아니면 0. */
function useRewardLock(place: RewardPlacement, off: boolean) {
  const owned = adsOff(useSnapshot(adFree));
  const { left, ready } = useSnapshot(rewardPause);
  const unit = rewardUnit(place);
  if (!left || off || !unit || ready[unit] || rewardOffer(place, owned) !== 'ad') return 0;
  return left;
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** 잠긴 까닭 한 줄. 버튼이 가로로 나란한 자리만 따로 그린다(RewardBtn note={false}). 낭독은 버튼 이름이 맡는다. */
export function RewardPauseNote({ place, off = false }: { place: RewardPlacement; off?: boolean }) {
  return useRewardLock(place, off) ? <PauseNote /> : null;
}
const PauseNote = () => (
  <Txt
    v="xs"
    tone="muted"
    testID="reward-pause-note"
    accessibilityElementsHidden
    importantForAccessibility="no"
  >
    {L.note}
  </Txt>
);

export function RewardBtn({
  place,
  adDone = false,
  note = true,
  lockedText,
  ...btn
}: Omit<BtnProps, 'children' | 'accessibilityLabel'> & {
  place: RewardPlacement;
  children: string;
  accessibilityLabel?: string | undefined;
  /** 광고는 이미 끝까지 봤고 보상 요청만 다시 보내는 중이면 잠그지 않는다. */
  adDone?: boolean;
  note?: boolean;
  /** 폭이 좁은 버튼이 잠겼을 때 쓰는 짧은 글자. 배지도 시계(1:32)만 넣어 낱말이 끊기지 않게 한다. */
  lockedText?: string;
}) {
  const left = useRewardLock(place, adDone || !!btn.disabled);
  const locked = left > 0;
  useEffect(() => {
    if (locked) noteLocked(place);
  }, [locked, place]);
  const { accessibilityLabel, ...rest } = btn;
  const name = accessibilityLabel ?? btn.children;
  return (
    <>
      <Btn
        {...rest}
        {...(locked
          ? {
              disabled: true,
              kind: 'default' as const,
              ...(lockedText ? { children: lockedText } : {}),
              badge: lockedText ? clock(left) : L.left({ t: clock(left) }),
              // 남은 시간은 분 단위로만 넣어 매초 바뀌지 않게 한다.
              accessibilityLabel: L.aria({ name, min: Math.ceil(left / 60) }),
              // 꺼진 버튼의 흐림을 줄여 남은 시간을 읽을 수 있게 한다.
              style: [btn.style, { opacity: 0.8 }],
            }
          : accessibilityLabel
            ? { accessibilityLabel }
            : {})}
      />
      {locked && note ? <PauseNote /> : null}
    </>
  );
}
