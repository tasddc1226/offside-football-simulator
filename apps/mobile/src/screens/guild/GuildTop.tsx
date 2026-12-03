// T-11-860h 내 길드 머리 줄(웹 GuildChat · GuildHome의 .chat-head). 채팅과 다른 탭이 같은 줄을 써서 탭을 바꿔도 탭 줄 자리가
// 그대로다: ‹ 뒤로 · 엠블럼 · 이름 · 아랫줄(접속 수 또는 역할 · 인원) · 오른쪽 버튼(공지 · 초대).
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import type { GuildEmblem } from '@offside/contracts/guild';
import { TeamLogo } from '../../components/TeamLogo';
import { go, goBack } from '../../game/nav';
import { useColors } from '../../theme/useColors';
import { Row, Txt } from '../../ui';
import { Press } from '../../ui/Press';

export function GuildTop({
  name,
  emblem,
  sub,
  subTestID,
  action,
}: {
  name: string;
  emblem: GuildEmblem;
  sub: ReactNode;
  subTestID?: string;
  action?: ReactNode;
}) {
  const c = useColors();
  return (
    <Row
      gap={8}
      wrap={false}
      style={{ paddingHorizontal: 8, paddingVertical: 6, backgroundColor: c.surface }}
    >
      <Press
        testID="guild-back"
        accessibilityLabel={L.back}
        onPress={() => goBack(() => go('owner'))}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
      >
        <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
          <Path
            d="m14 5-7 7 7 7"
            stroke={c.ink}
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Press>
      <TeamLogo logo={emblem} name={name} size={32} decorative />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="h3" accessibilityRole="header" numberOfLines={1}>
          {name}
        </Txt>
        <View testID={subTestID} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {sub}
        </View>
      </View>
      {action}
    </Row>
  );
}

/** 접속 중 점(웹 .chat-dot). 글자 기호 대신 View로 그린다. */
export function OnlineDot() {
  const c = useColors();
  return (
    <View
      accessible={false}
      style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.good }}
    />
  );
}
