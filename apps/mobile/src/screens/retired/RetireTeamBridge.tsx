// T-11-898 은퇴 화면 → 팀 다리(웹 RetireTeamBridge.svelte). 이번 시즌 팀이 없는 사람의 은퇴 첫 화면에 '이 선수로 내 팀 만들기' 카드.
// 로그인하지 않았으면 로그인 버튼(로그인을 마치면 내 팀 만들기 화면으로 간다), 로그인했으면 내 팀 만들기 버튼.
// 보일지는 Retired.tsx가 app-core retireTeamBridge로 정해 view로 넘긴다.
import { View } from 'react-native';
import { FONT } from '@offside/app-core/design-tokens';
import type { BridgeView } from '@offside/app-core/retireTeamBridge';
import { retiredText as L } from '@offside/app-core/i18n/ko/retired';
import { startAppleLogin, startGoogleLogin } from '../../platform/auth';
import { rem } from '../../theme/type';
import { useColors } from '../../theme/useColors';
import { alpha } from '../../theme/colors';
import { AppleLoginButton, useAppleLogin } from '../../ui/AppleLoginButton';
import { Btn } from '../../ui/Btn';
import { Card } from '../../ui/Card';
import { GoogleLoginButton } from '../../ui/GoogleLoginButton';
import { Press } from '../../ui/Press';
import { Txt } from '../../ui/Txt';

export function RetireTeamBridge({
  view,
  onTeam,
  onNext,
}: {
  view: BridgeView;
  onTeam: () => void;
  /** '다음 선수' 실험군이 이번 은퇴에서 카드에 밀려 아래 버튼을 못 볼 때만 넘긴다. */
  onNext?: (() => void) | undefined;
}) {
  const c = useColors();
  const apple = useAppleLogin();
  return (
    <Card
      testID={`retire-bridge-${view.kind}`}
      style={{ marginBottom: 16, borderWidth: 1, borderColor: alpha(c.accent, 0.45) }}
    >
      <View>
        <Txt v="eyebrow">{L.bridgeEyebrow}</Txt>
        <Txt v="h2" accessibilityRole="header">
          {L.bridgeTitle}
        </Txt>
      </View>
      <Txt v="sm" tone="muted">
        {view.kind === 'login' ? L.bridgeLoginBody : L.bridgeTeamBody}
      </Txt>
      {view.waiting ? (
        <Txt v="xs" tone="muted" testID="bridge-wait">
          {L.bridgeWaiting}
        </Txt>
      ) : null}
      {view.kind === 'login' ? (
        <>
          <GoogleLoginButton
            testID="bridge-login"
            onPress={() => void startGoogleLogin({ myTeam: true }, 'retire_team')}
          />
          {apple ? (
            <AppleLoginButton
              testID="bridge-login-apple"
              onPress={() => void startAppleLogin({ myTeam: true }, 'retire_team')}
            />
          ) : null}
          <Txt v="xs" tone="muted">
            {L.bridgeLoginNote}
          </Txt>
        </>
      ) : (
        <Btn kind="primary" block testID="bridge-team" onPress={onTeam}>
          {L.bridgeTeamBtn}
        </Btn>
      )}
      {onNext ? (
        <Press
          testID="bridge-next"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onNext}
          style={{
            alignSelf: 'center',
            minHeight: 44,
            justifyContent: 'center',
            paddingHorizontal: 6,
          }}
        >
          <Txt bold style={{ color: c.accentText, fontSize: rem(FONT.body2) }}>
            {L.bridgeLater}
          </Txt>
        </Press>
      ) : null}
    </Card>
  );
}
