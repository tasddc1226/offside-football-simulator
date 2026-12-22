// T-11-981 신규 환영 길드 카드 2차(웹 guild/HomeGuildWelcome.svelte, 밸런스 guildWelcome 2, 규칙은 app-core guildPromo.ts).
// 바로 가입할 수 있는 신규 환영 길드 한 곳을 보이고 그 자리에서 가입시킨다. 대상 판정은 HomeGuildPromo가 하고, 여기서는 기기 노출
// 제한(하루 3번 · 닫으면 3일 · 모두 7일)을 넘지 않을 때만 길드 목록(찾기 화면과 같은 메모 · 엣지 캐시)을 읽는다.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { joinGuild, type GuildCard } from '@offside/app-core/api/guild';
import {
  fetchWelcomeGuild,
  guildWelcomeCapAllows,
  noteGuildWelcomeShown,
  openGuildWelcomeNext,
  snoozeGuildWelcome,
} from '@offside/app-core/guildPromo';
import { guildWelcomeRetryable } from '@offside/app-core/funnelEvents';
import { guildLevelTag, guildName } from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { trackFunnel } from '../../analytics';
import { TeamLogo } from '../../components/TeamLogo';
import { toast } from '../../game/host';
import { go } from '../../game/nav';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Pill, Row, Txt } from '../../ui';
import { Press } from '../../ui/Press';

export function HomeGuildWelcome() {
  const c = useColors();
  const [guild, setGuild] = useState<GuildCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  const [full, setFull] = useState(false);
  // 다시 눌러도 같은 실패(쿨다운 · 추방 · 이미 길드원 등)면 버튼을 잠근다.
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!guildWelcomeCapAllows(Date.now())) return;
    let live = true;
    void fetchWelcomeGuild().then((g) => {
      if (!live || !g) return;
      setGuild(g);
      if (noteGuildWelcomeShown(Date.now())) trackFunnel({ kind: 'guild', action: 'welcome_view' });
    });
    return () => {
      live = false;
    };
  }, []);

  if (!guild) return null;
  const join = async () => {
    if (busy) return;
    setBusy(true);
    setFail('');
    const r = await joinGuild(guild.id);
    setBusy(false);
    if (!r.ok) {
      trackFunnel({ kind: 'guild_welcome_fail', reason: r.error.reason ?? r.error.code });
      setFail(r.error.message);
      setFull(r.error.reason === 'GUILD_FULL');
      setLocked(!guildWelcomeRetryable(r.error.reason ?? r.error.code));
      return;
    }
    // 그사이 길드가 승인제로 바뀌었으면 가입 대신 신청이 들어간다. 길드 화면에서 신청을 보여 준다.
    if (r.data.state === 'joined') {
      trackFunnel({ kind: 'guild', action: 'join' });
      trackFunnel({ kind: 'guild', action: 'welcome_join' });
    } else trackFunnel({ kind: 'guild_welcome_fail', reason: 'applied' });
    toast(r.data.state === 'joined' ? L.joined : L.appliedToast);
    go('guild');
  };
  return (
    <Card testID="guild-promo-join-card">
      <View style={{ gap: 8 }}>
        <Row gap={8} wrap={false} style={{ justifyContent: 'space-between' }}>
          <Txt v="h3" style={{ flex: 1 }}>
            {L.promoWelcomeTitle}
          </Txt>
          <Press
            testID="guild-promo-close"
            accessibilityLabel={L.promoClose}
            onPress={() => {
              trackFunnel({ kind: 'guild', action: 'welcome_dismiss' });
              snoozeGuildWelcome(Date.now());
              setGuild(null);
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
        <Row gap={10} wrap={false}>
          <TeamLogo logo={guild.emblem} name={guildName(guild)} size={44} decorative />
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={6}>
              <Txt bold>{guildName(guild)}</Txt>
              {guild.level !== undefined ? <Pill>{guildLevelTag(guild)}</Pill> : null}
            </Row>
            <Txt v="xs" tone="muted">
              {`${L.members({ n: guild.members, max: guild.max })} · ${L.active({ n: guild.active })}`}
            </Txt>
          </View>
        </Row>
        {guild.intro ? (
          <Txt v="sm" numberOfLines={2}>
            {guild.intro}
          </Txt>
        ) : null}
        {fail ? (
          <Txt v="sm" tone="bad" testID="guild-promo-fail" accessibilityRole="alert">
            {fail}
          </Txt>
        ) : null}
        <Btn
          kind="primary"
          block
          testID="guild-promo-join"
          disabled={busy || locked}
          onPress={() => void join()}
        >
          {full ? L.full : L.promoJoin}
        </Btn>
        <Btn
          kind="ghost"
          block
          testID="guild-promo-open"
          onPress={() => {
            trackFunnel({ kind: 'guild', action: 'welcome_click' });
            openGuildWelcomeNext();
            go('guild');
          }}
        >
          {L.browseOthers}
        </Btn>
      </View>
    </Card>
  );
}
