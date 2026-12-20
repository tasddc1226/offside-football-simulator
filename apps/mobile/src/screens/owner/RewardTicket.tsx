import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import type { StoreItem } from '@offside/contracts/cup';

// 같은 이용권은 상점과 패스에서 같은 색과 문양으로 구분한다.
const tickets = {
  reroll: [
    '#b8e9ff',
    '#4796f3',
    '#123963',
    'M15 31a10 10 0 1 1 5 10l2-4a6 6 0 1 0-3-6h5l-7 7-7-7Z',
  ],
  boost: ['#b5ffe6', '#26cc98', '#064737', 'M29 18L14 33h10l-4 13 16-17h-10Z'],
  scout: ['#fff0a5', '#f4a21d', '#603500', 'M25 18l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z'],
  rename: [
    '#f7cdff',
    '#ae7af5',
    '#431775',
    'M14 43l2-8 14-14 6 6-14 14ZM32 19l3-3 6 6-3 3ZM26 42h13v3H26Z',
  ],
  portrait: [
    '#c2fff2',
    '#41bc9e',
    '#094a40',
    'M25 17a6 6 0 1 0 0 12a6 6 0 1 0 0-12ZM13 43a12 12 0 1 1 24 0Z',
  ],
  physique: [
    '#ffdfbe',
    '#ff826e',
    '#692415',
    'M14 21h22v21H14ZM18 25v13h14V25h-3v6h-3v-6h-3v4h-2v-4Z',
  ],
} as const;
export function RewardTicket({ item, size = 56 }: { item: StoreItem; size?: number }) {
  const [top, bottom, ink, path] = tickets[item];
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessible={false}>
      <Defs>
        <LinearGradient id="face" x2="0.7" y2="1">
          <Stop stopColor={top} />
          <Stop offset="1" stopColor={bottom} />
        </LinearGradient>
      </Defs>
      <G transform="rotate(-19 32 32)">
        <Path fill={bottom} opacity={0.52} d="M6 19H58V53H6Z" />
        <Path
          stroke={top}
          strokeWidth={1.4}
          fill="url(#face)"
          d="M6 14H58V26Q48 32 58 38V49H6V38Q16 32 6 26Z"
        />
        <Path d="M43 16V48" stroke={ink} strokeWidth={2} strokeDasharray="4 3" opacity={0.46} />
        <Path fill={ink} fillRule="evenodd" d={path} />
      </G>
      <Path fill={top} d="M47 0L49 7L56 9L49 11L47 18L45 11L38 9L45 7Z" />
    </Svg>
  );
}
