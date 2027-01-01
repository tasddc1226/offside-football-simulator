// T-11-1016 화면 머리(Topbar)가 그려져 있는 동안 상태 막대 자리를 잔디색으로 칠한다. 머리가 없는 화면(선수 만들기 · 채팅 등)은 바탕색.
import { useEffect } from 'react';
import { proxy } from 'valtio';

export const ground = proxy({ n: 0 });

/** 머리가 붙어 있는 동안 센다(화면을 옮길 때 새 머리가 먼저 붙어도 어긋나지 않게 수로 둔다). */
export function useGround() {
  useEffect(() => {
    ground.n++;
    return () => void ground.n--;
  }, []);
}
