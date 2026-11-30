// T-11-860f 길드 추천 카드 노출 실험(웹 guild/HomeGuildPromo.svelte, 규칙은 app-core guildPromo.ts). 길드 · 실험이 켜져 있고
// 로그인 구단주로 보이는 기기에서만 프로필을 확인해 가입 3일 안이면 군을 정한다. 두 군 모두 노출 계측을 남기고 A군에만 카드를 보인다.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSnapshot } from 'valtio';
import { hasSessionHint } from '@offside/app-core/api/client';
import { ownerHintState } from '@offside/app-core/api/friendPending';
import {
  dismissGuildPromo,
  guildPromoArm,
  guildPromoDismissed,
} from '@offside/app-core/guildPromo';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { latestBalance, subscribeLatestBalance } from '@offside/game/balance';
import { trackFunnel } from '../../analytics';
import { ensureAccount } from '../../game/account';
import { go } from '../../game/nav';
import { accountCache } from '../../store';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Row, Txt } from '../../ui';
import { Press } from '../../ui/Press';

const balanceVersion = () => latestBalance().v;

export function HomeGuildPromo() {
  const { value } = useSnapshot(accountCache);
  const c = useColors();
  const [dismissed, setDismissed] = useState(guildPromoDismissed);
  // 설정은 홈이 뜬 뒤에 올 수 있다(첫 실행 · 메모 없음) — 받으면 다시 그린다.
  useSyncExternalStore(subscribeLatestBalance, balanceVersion);
  const values = latestBalance().values;
  const eligible =
    values.guildOpen >= 1 &&
    values.guildPromo >= 1 &&
    hasSessionHint() &&
    ownerHintState() === true;
  const profile = value && typeof value === 'object' ? value : null;
  const arm = eligible ? guildPromoArm(profile, values, Date.now()) : null;

  useEffect(() => {
    if (eligible) ensureAccount();
  }, [eligible]);
  useEffect(() => {
    if (arm) trackFunnel({ kind: 'guild_exposure', group: arm });
  }, [arm]);

  if (arm !== 'a' || dismissed) return null;
  return (
    <Card testID="guild-promo">
      <View style={{ gap: 8 }}>
        <Row gap={8} wrap={false} style={{ justifyContent: 'space-between' }}>
          <Txt v="h3" style={{ flex: 1 }}>
            {L.promoTitle}
          </Txt>
          <Press
            testID="guild-promo-close"
            accessibilityLabel={L.promoClose}
            onPress={() => {
              trackFunnel({ kind: 'guild_promo', action: 'dismiss' });
              dismissGuildPromo();
              setDismissed(true);
            }}
            style={{
              width: 44,
              height: 44,
              marginVertical: -10,
              marginRight: -10,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
              <Path
                d="M6 6l12 12M18 6 6 18"
                stroke={c.muted}
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            </Svg>
          </Press>
        </Row>
        <Txt v="sm" tone="muted">
          {L.promoBody}
        </Txt>
        <Btn
          kind="primary"
          block
          testID="guild-promo-open"
          onPress={() => {
            trackFunnel({ kind: 'guild_promo', action: 'click' });
            go('guild');
          }}
        >
          {L.promoOpen}
        </Btn>
      </View>
    </Card>
  );
}
