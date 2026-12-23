// T-11-987 시즌 결산의 한 칸이 스크롤 창에 실제로 들어왔는지 본다(웹 SeasonRecap의 use:seen). 화면은 바꾸지 않는다.
import { useCallback, useEffect, useRef } from 'react';
import type { View } from 'react-native';
import { watchMeasuredShown } from '@offside/app-core/offerVisibility';
import { measureShown, onScrolled } from '../../../ui/scroll';

export type RecapSeen = (action: 'view' | 'end', season: number) => void;
/** 칸 높이의 이만큼이 보이면 '봤다'. 첫 칸은 카드가 커서 조금만, 끝의 버튼은 절반. */
const RATIO = { view: 0.2, end: 0.5 } as const;

export function watchRecapPart(
  target: () => View | null,
  action: 'view' | 'end',
  onShown: () => void,
) {
  return watchMeasuredShown({
    measure: (cb) => measureShown(target(), cb),
    subscribe: onScrolled,
    onShown,
    ratio: RATIO[action],
  });
}

/** 잴 칸(View)에 펼쳐 붙인다. 접힌 칸(display none)은 높이가 0이라 세지 않고, 펼쳐지면 onLayout에서 다시 잰다. */
export function useRecapSeen(action: 'view' | 'end', season: number, onSeen?: RecapSeen) {
  const box = useRef<View>(null);
  const check = useRef(() => {});
  const on = !!onSeen;
  const latest = useRef(onSeen);
  useEffect(() => {
    latest.current = onSeen;
  });
  useEffect(() => {
    if (!on) return;
    const watch = watchRecapPart(
      () => box.current,
      action,
      () => latest.current?.(action, season),
    );
    check.current = watch.check;
    const frame = requestAnimationFrame(watch.check);
    return () => {
      cancelAnimationFrame(frame);
      watch.stop();
      check.current = () => {};
    };
  }, [on, action, season]);
  const onLayout = useCallback(() => check.current(), []);
  return { ref: box, onLayout, collapsable: false };
}
