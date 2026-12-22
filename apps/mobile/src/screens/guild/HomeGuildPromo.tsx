// T-11-860f 길드 추천 카드 노출 실험(웹 guild/HomeGuildPromo.svelte, 규칙은 app-core guildPromo.ts). 길드 · 실험이 켜져 있고
// 로그인 구단주로 보이는 기기에서만 프로필을 확인해 가입 3일 안이면 군을 정한다. 두 군 모두 노출 계측을 남기고 A군에만 카드를 보인다.
// T-11-950 실험 밖이면 신규 환영 추천(guildWelcome): 길드에 없고 첫 구단주 팀을 만든 지 guildWelcomeDays일 안이면 같은 자리에
// 카드를 보이고, 누르면 찾기 화면을 '신규 환영만'으로 연다. 대상 판정은 앱을 열 때 부르는 받은 신청 수 조회(메모 5분)에 얹는다.
// T-11-981 guildWelcome이 2면 같은 대상에게 추천 길드 한 곳과 '바로 가입'을 보이는 카드(HomeGuildWelcome)를 그린다. 그 카드는
// 닫아도 3일 뒤 다시 보일 수 있어 옛 닫기 표시(다시 안 보임)를 따르지 않는다.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSnapshot } from 'valtio';
import { hasSessionHint } from '@offside/app-core/api/client';
import { ownerHintState, pendingCounts } from '@offside/app-core/api/friendPending';
import {
  dismissGuildPromo,
  guildHomeCard,
  guildPromoArm,
  guildPromoDismissed,
  guildWelcomeEligible,
  guildWelcomeMode,
  openGuildWelcomeNext,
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
import { HomeGuildWelcome } from './HomeGuildWelcome';

const balanceVersion = () => latestBalance().v;

export function HomeGuildPromo() {
  const { value } = useSnapshot(accountCache);
  const c = useColors();
  const [dismissed, setDismissed] = useState(guildPromoDismissed);
  // 설정은 홈이 뜬 뒤에 올 수 있다(첫 실행 · 메모 없음) — 받으면 다시 그린다.
  useSyncExternalStore(subscribeLatestBalance, balanceVersion);
  const values = latestBalance().values;
  const signedOwner = hasSessionHint() && ownerHintState() === true;
  const eligible = values.guildOpen >= 1 && values.guildPromo >= 1 && signedOwner;
  const welcomeOn = values.guildOpen >= 1 && values.guildWelcome >= 1 && signedOwner;
  const profile = value && typeof value === 'object' ? value : null;
  const arm = eligible ? guildPromoArm(profile, values, Date.now()) : null;
  const [firstTeamAt, setFirstTeamAt] = useState<string | null | undefined>(undefined);
  // 실험 배정은 프로필을 받은 뒤에 정해진다. 그 전에 신규 환영 카드가 먼저 떴다가 B군으로 사라지지 않게 프로필을 기다린다.
  const armReady = !eligible || value !== undefined;
  const card = armReady
    ? guildHomeCard(arm, guildWelcomeEligible(firstTeamAt, values, Date.now()))
    : null;
  const joinCard = guildWelcomeMode(values) === 2;
  const welcome = card === 'welcome';

  useEffect(() => {
    if (eligible) ensureAccount();
  }, [eligible]);
  useEffect(() => {
    if (arm) trackFunnel({ kind: 'guild_exposure', group: arm });
  }, [arm]);
  useEffect(() => {
    if (!welcomeOn || (dismissed && !joinCard)) return;
    let live = true;
    void pendingCounts().then((n) => {
      if (live) setFirstTeamAt(n.firstTeamAt);
    });
    return () => {
      live = false;
    };
  }, [welcomeOn, dismissed, joinCard]);
  useEffect(() => {
    if (welcome && !joinCard && !dismissed) trackFunnel({ kind: 'guild', action: 'welcome_view' });
  }, [welcome, joinCard, dismissed]);

  if (welcome && joinCard) return <HomeGuildWelcome />;
  if (!card || dismissed) return null;
  return (
    <Card testID={welcome ? 'guild-promo-welcome' : 'guild-promo'}>
      <View style={{ gap: 8 }}>
        <Row gap={8} wrap={false} style={{ justifyContent: 'space-between' }}>
          <Txt v="h3" style={{ flex: 1 }}>
            {welcome ? L.promoWelcomeTitle : L.promoTitle}
          </Txt>
          <Press
            testID="guild-promo-close"
            accessibilityLabel={L.promoClose}
            onPress={() => {
              trackFunnel(
                welcome
                  ? { kind: 'guild', action: 'welcome_dismiss' }
                  : { kind: 'guild_promo', action: 'dismiss' },
              );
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
          {welcome ? L.promoWelcomeBody : L.promoBody}
        </Txt>
        <Btn
          kind="primary"
          block
          testID="guild-promo-open"
          onPress={() => {
            if (welcome) {
              trackFunnel({ kind: 'guild', action: 'welcome_click' });
              openGuildWelcomeNext();
            } else trackFunnel({ kind: 'guild_promo', action: 'click' });
            go('guild');
          }}
        >
          {welcome ? L.promoWelcomeOpen : L.promoOpen}
        </Btn>
      </View>
    </Card>
  );
}
