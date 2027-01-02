// 메뉴 · 도구 버튼 아이콘(웹 TabIcon.svelte와 같은 경로, app-core navIcons). 색은 color로 받는다(고른 탭 색).
import Svg, { Path } from 'react-native-svg';
import { NAV_ICON, type NavIconName } from '@offside/app-core/navIcons';

export type TabIconName = NavIconName;

export function TabIcon({
  name,
  color,
  size = 24,
}: {
  name: TabIconName;
  color: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={NAV_ICON[name]}
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
