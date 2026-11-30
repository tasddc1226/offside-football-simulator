// T-11-860f 길드 추천 카드 노출 실험(웹 guild/HomeGuildPromo.svelte, 규칙은 app-core guildPromo.ts). 길드 · 실험이 켜져 있고
// 로그인 구단주로 보이는 기기에서만 프로필을 확인해 가입 3일 안이면 군을 정한다. 두 군 모두 노출 계측을 남기고 A군에만 카드를 보인다.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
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
import { Btn, Card, Txt } from '../../ui';

const balanceVersion = () => latestBalance().v;

export function HomeGuildPromo() {
  const { value } = useSnapshot(accountCache);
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
        <Txt v="h3">{L.promoTitle}</Txt>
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
        <Btn
          kind="ghost"
          block
          testID="guild-promo-close"
          onPress={() => {
            trackFunnel({ kind: 'guild_promo', action: 'dismiss' });
            dismissGuildPromo();
            setDismissed(true);
          }}
        >
          {L.promoClose}
        </Btn>
      </View>
    </Card>
  );
}
