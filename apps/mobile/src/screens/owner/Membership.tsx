// T-11-512 클럽 멤버십(내 구단 화면 '클럽 멤버십' 칸으로 연다, 웹 owner/Membership.svelte). 열 때 한 번 상태(1분 메모)를 받고,
// 서버가 이 스토어에서 가입을 받으면 스토어 가격을 묻는다. 해지는 스토어 구독 관리로 보낸다.
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, useWindowDimensions, View } from 'react-native';
import { useSnapshot } from 'valtio';
import { fetchMembership } from '@offside/app-core/api/membership';
import { TEXT_SIZE_SCALE } from '@offside/app-core/textSize';
import { useTextSize } from '../../theme/useTextSize';
import { MembershipBenefits } from './MembershipBenefits';
import { needsOwnerLogin } from '@offside/app-core/market';
import {
  MEMBER_MANAGE_URL,
  memberStatusText,
  memberTenureView,
} from '@offside/app-core/membership-view';
import { membershipText as L } from '@offside/app-core/i18n/ko/membership';
import { settingsText as SL } from '@offside/app-core/i18n/ko/settings';
import { MEMBERSHIP_PRODUCT_ID } from '@offside/contracts/membership';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { SupporterCrest } from '../../ui/SupporterCrest';
import { WEB_ORIGIN } from '../../platform/config';
import {
  joinMembership,
  membership,
  restoreMembership,
  syncMembershipStore,
} from '../../platform/membership';
import { useColors } from '../../theme/useColors';
import { rem } from '../../theme/type';
import { Btn, PitchCard, Pill, Press, Txt } from '../../ui';
import { PopSheet } from '../../ui/PopSheet';

const PACKAGE = 'com.offsidelab.app';
const manageUrl = () =>
  Platform.OS === 'ios'
    ? MEMBER_MANAGE_URL.apple
    : MEMBER_MANAGE_URL.google(MEMBERSHIP_PRODUCT_ID, PACKAGE);

export function Membership({ onClose }: { onClose: () => void }) {
  const c = useColors();
  const s = useSnapshot(membership);
  const [status, setStatus] = useState<LoadStatus | 'login'>('loading');

  const load = useCallback(async () => {
    setStatus('loading');
    const r = await fetchMembership();
    if (!r.ok) return setStatus(needsOwnerLogin(r.error) ? 'login' : 'error');
    setStatus('ready');
    void syncMembershipStore(r.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const m = s.state;
  const line = m ? memberStatusText(m) : null;
  const tenure = m ? memberTenureView(m) : null;

  const { height, width, fontScale } = useWindowDimensions();
  // 큰 글씨 또는 낮은 화면에서는 결제 안내가 본문을 밀어내지 않도록 함께 스크롤한다.
  const scale = fontScale * TEXT_SIZE_SCALE[useTextSize()];
  const fixed = height >= 600 && width >= 320 && scale <= 1.3;
  const actions =
    status === 'ready' && m ? (
      m.active ? (
        <View style={{ gap: 6 }}>
          <Btn block testID="member-manage" onPress={() => void Linking.openURL(manageUrl())}>
            {L.manage}
          </Btn>
          <Txt tone="muted" style={{ fontSize: rem(0.75) }}>
            {L.manageHint}
          </Txt>
        </View>
      ) : s.price ? (
        <View style={{ gap: 6 }}>
          <Btn
            kind="accent"
            block
            testID="member-join"
            disabled={s.busy}
            onPress={() => void joinMembership()}
          >
            {s.busy ? L.joinBusy : s.intro ? L.joinIntro(s.intro) : L.join({ price: s.price })}
          </Btn>
          {s.intro ? (
            <Txt
              center
              testID="member-intro-note"
              style={{ fontSize: rem(0.8125), lineHeight: 18 }}
            >
              {L.introNote({ price: s.price, months: s.intro.months })}
            </Txt>
          ) : (
            <Txt tone="muted" center style={{ fontSize: rem(0.75) }}>
              {L.renewNote}
            </Txt>
          )}
        </View>
      ) : m.stores.length === 0 ? (
        <Txt tone="muted" style={{ fontSize: rem(0.875) }}>
          {L.notOnSale}
        </Txt>
      ) : null
    ) : null;
  return (
    <PopSheet
      footer={fixed ? actions : null}
      label={L.title}
      step={m ? 'member' : 'load'}
      testID="membership"
      onClose={onClose}
      closeX={false}
    >
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Txt v="h2" style={{ flex: 1 }}>
            {L.title}
          </Txt>
          <Btn sm testID="member-close" onPress={onClose}>
            {L.back}
          </Btn>
        </View>
        {status === 'login' ? (
          <Txt>{L.login}</Txt>
        ) : (
          <LoadState status={status} failText={L.loadFail} retry={() => void load()} rows={5}>
            {m ? (
              <View style={{ gap: 6 }}>
                {line || tenure ? (
                  <PitchCard gap={8}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Txt tone="onPitch" bold style={{ flex: 1 }}>
                        {m.active ? L.active : L.lead}
                      </Txt>
                      {tenure ? (
                        <View
                          testID="member-supporter"
                          accessible
                          accessibilityLabel={tenure.pill.label}
                        >
                          <Pill tone="good">
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                              <SupporterCrest tier={tenure.pill.tier} size={18} />
                              <Txt
                                style={{ fontSize: rem(0.75), fontWeight: '700', color: c.good }}
                              >
                                {tenure.pill.text}
                              </Txt>
                            </View>
                          </Pill>
                        </View>
                      ) : null}
                    </View>
                    {tenure?.streak ? (
                      <Txt tone="onPitch" testID="member-streak" style={{ fontSize: rem(0.875) }}>
                        {tenure.streak}
                      </Txt>
                    ) : null}
                    {line ? (
                      <Txt tone="onPitch" style={{ fontSize: rem(0.875), opacity: 0.85 }}>
                        {line}
                      </Txt>
                    ) : null}
                    {tenure?.next ? (
                      <Txt
                        tone="onPitch"
                        testID="member-next-gift"
                        style={{ fontSize: rem(0.875), opacity: 0.85 }}
                      >
                        {tenure.next}
                      </Txt>
                    ) : null}
                  </PitchCard>
                ) : null}
                <MembershipBenefits />
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    justifyContent: 'center',
                    columnGap: 16,
                  }}
                >
                  {!m.active ? (
                    <Press
                      testID="member-restore"
                      disabled={s.restoring}
                      onPress={() => void restoreMembership()}
                      style={{ justifyContent: 'center', minHeight: 44 }}
                    >
                      <Txt v="sm" tone="muted">
                        {s.restoring ? L.restoreBusy : L.restore}
                      </Txt>
                    </Press>
                  ) : null}
                  {(
                    [
                      [SL.terms, 'terms'],
                      [SL.privacy, 'privacy'],
                    ] as const
                  ).map(([label, path]) => (
                    <Press
                      key={path}
                      style={{ justifyContent: 'center', minHeight: 44 }}
                      onPress={() => void Linking.openURL(`${WEB_ORIGIN}/legal/${path}/`)}
                    >
                      <Txt v="sm" tone="muted" style={{ textDecorationLine: 'underline' }}>
                        {label}
                      </Txt>
                    </Press>
                  ))}
                </View>
                <Txt tone="muted" v="xs" center>
                  {L.adOwned}
                </Txt>
                {!fixed ? actions : null}
              </View>
            ) : null}
          </LoadState>
        )}
      </View>
    </PopSheet>
  );
}
