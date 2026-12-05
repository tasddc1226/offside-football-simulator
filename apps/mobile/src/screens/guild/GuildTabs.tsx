// T-11-860 길드 화면 탭(웹 guild/GuildTabs.svelte). 기록실 탭(hof/Hof.tsx)과 같은 밑줄 탭 줄이고, 정렬 · 필터는 칩(TabOpt)으로 따로 둔다.
// badge가 있으면 숫자 배지를 붙인다(가입 신청 수).
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useColors } from '../../theme/useColors';
import { Press } from '../../ui/Press';
import { Txt } from '../../ui/Txt';

export type GuildTab<K extends string> = {
  key: K;
  label: string;
  badge?: number;
  badgeLabel?: string;
};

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
  const c = useColors();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.line }}
    >
      {tabs.map((t) => {
        const on = value === t.key;
        return (
          <Press
            key={t.key}
            testID={`guild-tab-${t.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.badge ? `${t.label}, ${t.badgeLabel ?? t.badge}` : t.label}
            scale={1}
            onPress={() => onPick(t.key)}
            style={{
              flex: 1,
              minHeight: 44,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              paddingVertical: 10,
              borderBottomWidth: 2,
              borderBottomColor: on ? c.tabOn : 'transparent',
            }}
          >
            <Txt
              center
              numberOfLines={1}
              style={{ fontSize: 13, fontWeight: on ? '700' : '500', color: on ? c.ink : c.muted }}
            >
              {t.label}
            </Txt>
            {t.badge ? (
              <View
                testID={`guild-tab-badge-${t.key}`}
                style={{
                  minWidth: 18,
                  height: 18,
                  paddingHorizontal: 5,
                  borderRadius: 9,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: c.bad,
                }}
              >
                <Txt num bold style={{ fontSize: 11, color: '#fff' }}>
                  {t.badge}
                </Txt>
              </View>
            ) : null}
          </Press>
        );
      })}
    </View>
  );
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
