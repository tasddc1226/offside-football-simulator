// T-11-860 길드 화면 탭(웹 guild/GuildTabs.svelte). 기록실 탭(hof/Hof.tsx)과 같은 밑줄 탭 줄이고, 정렬 · 필터는 칩(TabOpt)으로 따로 둔다.
// badge가 있으면 숫자 배지를 붙인다(가입 신청 수).
import Svg, { Circle } from 'react-native-svg';
import { useColors } from '../../theme/useColors';
import { Press } from '../../ui/Press';
import { Tabs, type TabItem } from '../../ui/Tabs';

export type GuildTab<K extends string> = TabItem<K>;

/** T-11-895d 공용 Tabs 한 벌(testID guild-tab-* · guild-tab-badge-*). */
export function GuildTabs<K extends string>({
  tabs,
  value,
  label,
  onPick,
}: {
  tabs: readonly GuildTab<K>[];
  value: K;
  label: string;
  onPick: (k: K) => void;
}) {
  return <Tabs tabs={tabs} value={value} label={label} onPick={onPick} testIDPrefix="guild-tab" />;
}

/** 길드 '더 보기' 점 세 개(채팅 줄 메뉴와 같은 모양), 44x44 누르는 자리. */
export function MoreButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const c = useColors();
  return (
    <Press
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
        <Circle cx={5} cy={12} r={1.6} fill={c.muted} />
        <Circle cx={12} cy={12} r={1.6} fill={c.muted} />
        <Circle cx={19} cy={12} r={1.6} fill={c.muted} />
      </Svg>
    </Press>
  );
}
