// T-11-860h 내 길드 머리 줄(웹 GuildChat · GuildHome의 .chat-head). 채팅과 다른 탭이 같은 줄을 써서 탭을 바꿔도 탭 줄 자리가
// 그대로다: ‹ 뒤로 · 엠블럼 · 이름 · 아랫줄(접속 수 또는 역할 · 인원) · 오른쪽 버튼(공지 · 초대).
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import type { GuildEmblem } from '@offside/contracts/guild';
import { TeamLogo } from '../../components/TeamLogo';
import { go, goBack } from '../../game/nav';
import { useColors } from '../../theme/useColors';
import { Ground, Row, ToolBtn, ToolGroup, Txt } from '../../ui';

export function GuildTop({
  name,
  emblem,
  sub,
  subTestID,
  action,
  sheet,
}: {
  name: string;
  emblem: GuildEmblem;
  sub: ReactNode;
  subTestID?: string;
  action?: ReactNode;
  /** 아래 시트 색(채팅은 카드색). */
  sheet?: string;
}) {
  const c = useColors();
  return (
    <Ground flush {...(sheet ? { sheet } : {})}>
      <Row gap={8} wrap={false}>
        <ToolGroup>
          <ToolBtn
            icon="back"
            label={L.back}
            testID="guild-back"
            onPress={() => goBack(() => go('owner'))}
          />
        </ToolGroup>
        <TeamLogo logo={emblem} name={name} size={32} decorative />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt v="h3" accessibilityRole="header" numberOfLines={1} style={{ color: c.onPitch }}>
            {name}
          </Txt>
          <View testID={subTestID} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            {sub}
          </View>
        </View>
        {action}
      </Row>
    </Ground>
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
