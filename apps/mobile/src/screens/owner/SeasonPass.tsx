// T-11-511 시즌 패스(내 구단 화면 '시즌 패스' 칸으로 연다, 웹 owner/SeasonPass.svelte). 열 때 한 번 패스 상태(1분 메모)를
// 받고, 서버가 이 스토어에서 팔면 스토어 가격을 묻는다. 산 패스의 열린 단계 보상을 받는다.
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useSnapshot } from 'valtio';
import type { SeasonPassResponse, SeasonPassSeason } from '@offside/contracts';
import { claimSeasonPassReward, fetchSeasonPass } from '@offside/app-core/api/seasonPass';
import { notePassSeen } from '@offside/app-core/passNudge';
import { rewardText } from '@offside/app-core/attendance-view';
import { RADIUS } from '@offside/app-core/design-tokens';
import { needsOwnerLogin } from '@offside/app-core/market';
import {
  PASS_RULE,
  passBuyNowItems,
  PASS_TIER_COUNT,
  passClaimable,
  passNext,
  passTiers,
  passTotalText,
} from '@offside/app-core/season-pass-view';
import { seasonPassText as L } from '@offside/app-core/i18n/ko/seasonPass';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { buySeasonPass, seasonPassStore, syncSeasonPassStore } from '../../platform/seasonPass';
import { useColors } from '../../theme/useColors';
import { rem } from '../../theme/type';
import { Btn, PitchCard, Press, Txt } from '../../ui';
import { PopSheet } from '../../ui/PopSheet';
import { OWNER_ITEMS } from '@offside/contracts/cup';
import type { AttendanceReward } from '@offside/contracts/attendance';
import { attendanceText as A } from '@offside/app-core/i18n/ko/attendance';
import { renameText } from '@offside/app-core/i18n/ko/rename';
import { RewardTicket } from './RewardTicket';
import { playSfx } from '../../platform/sfx';

function RewardList({
  reward,
  featured = false,
}: {
  reward: AttendanceReward;
  featured?: boolean;
}) {
  const c = useColors();
  const { width, fontScale } = useWindowDimensions();
  const tiles = featured && width / fontScale >= 350;
  const minWidth = OWNER_ITEMS.filter((k) => reward[k]).length === 4 ? '44%' : 88;
  const labels = {
    reroll: A.itemReroll,
    boost: A.itemBoost,
    scout: A.itemScout,
    rename: renameText.shopTitle,
  };
  return (
    <View style={{ flexDirection: tiles ? 'row' : 'column', gap: tiles ? 6 : 3, flexWrap: 'wrap' }}>
      {OWNER_ITEMS.map((item) => {
        const count = reward[item];
        if (!count) return null;
        return (
          <View
            key={item}
            accessible={featured}
            accessibilityLabel={rewardText({ [item]: count })}
            style={
              tiles
                ? {
                    flex: 1,
                    minWidth,
                    alignItems: 'center',
                    backgroundColor: c.surface2,
                    borderRadius: RADIUS.sm,
                    padding: 6,
                  }
                : { flexDirection: 'row', alignItems: 'center', gap: 6 }
            }
          >
            <RewardTicket item={item} size={tiles ? 46 : 29} />
            {tiles ? (
              <>
                <Txt bold tone="accent" style={{ fontSize: 19, lineHeight: 24 }}>
                  ×{count}
                </Txt>
                <Txt center v="xs">
                  {labels[item]}
                </Txt>
              </>
            ) : (
              <Txt bold v="sm" style={{ flexShrink: 1 }}>
                {rewardText({ [item]: count })}
              </Txt>
            )}
          </View>
        );
      })}
    </View>
  );
}
function Track({
  s,
  busy,
  onClaim,
  buy,
}: {
  s: SeasonPassSeason;
  busy: boolean;
  onClaim: (s: SeasonPassSeason) => void;
  /** T-11-748 진행 띠와 단계표 사이에 두는 구매 칸(지금 사면 받는 보상 + 사기 버튼). */
  buy?: ReactNode;
}) {
  const c = useColors();
  const next = passNext(s);
  const tiers = passTiers(s);
  // 합계로 보여 준 단계와 이미 받은 단계는 접어 받을 보상과 다음 목표를 먼저 보여 준다.
  const [expanded, setExpanded] = useState(false);
  const summaryCount = buy ? s.tier : s.owned && s.claimed > 1 ? s.claimed : 0;
  const firstShown = expanded ? 1 : summaryCount + 1;
  const count = L.tierCount({ tier: s.tier, total: PASS_TIER_COUNT });
  return (
    <View style={{ gap: 8 }}>
      <PitchCard gap={10}>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <Txt tone="onPitch" bold>
            {L.seasonTitle({ season: s.season })}
          </Txt>
          <Txt tone={s.owned ? 'pitchAccent' : 'onPitch'} bold style={{ fontSize: rem(0.75) }}>
            {s.owned ? L.owned : count}
          </Txt>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={count}
          style={{
            height: 8,
            borderRadius: 4,
            backgroundColor: 'rgba(255,255,255,0.25)',
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: `${(s.tier / PASS_TIER_COUNT) * 100}%`,
              height: '100%',
              backgroundColor: c.pitchAccent,
            }}
          />
        </View>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <Txt tone="onPitch" style={{ fontSize: rem(0.875) }}>
            {L.progress({ n: s.progress })}
          </Txt>
          <Txt
            tone="onPitch"
            style={{ fontSize: rem(0.875), opacity: 0.75, flexShrink: 1, textAlign: 'right' }}
          >
            {next ? L.next(next) : L.allOpen}
          </Txt>
        </View>
      </PitchCard>
      {buy}
      {passClaimable(s) ? (
        <Btn kind="primary" block testID="pass-claim" disabled={busy} onPress={() => onClaim(s)}>
          {busy ? L.claimBusy : L.claim}
        </Btn>
      ) : null}

      {summaryCount > 1 ? (
        <Press
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((v) => !v)}
          testID="pass-open-tiers"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 12,
            minHeight: 44,
            backgroundColor: c.surface2,
            borderRadius: RADIUS.sm,
          }}
        >
          <Txt bold v="sm" style={{ flex: 1 }}>
            {L.tierName({ tier: 1 })} – {L.tierName({ tier: summaryCount })} ·{' '}
            {s.owned ? L.stateClaimed : L.stateOpen}
          </Txt>
          <Txt tone="muted">{expanded ? '−' : '+'}</Txt>
        </Press>
      ) : null}
      {tiers.map((t) => {
        if (t.tier < firstShown) return null;
        const state =
          t.state === 'claimed' ? L.stateClaimed : t.state === 'open' ? L.stateOpen : L.stateLocked;
        const need =
          t.kind === 'now'
            ? L.tierNow
            : t.kind === 'bonus'
              ? L.tierBonus({ n: t.need })
              : L.tierNeed({ n: t.need });
        return (
          <View
            key={t.tier}
            accessible
            accessibilityLabel={L.tierLabel({
              tier: t.tier,
              need,
              reward: t.reward,
              state,
            })}
            style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}
          >
            <View
              style={{
                width: 36,
                alignSelf: 'stretch',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  position: 'absolute',
                  top: t.tier === firstShown ? '50%' : -5,
                  bottom: t.tier === tiers.length ? '50%' : -5,
                  width: 2,
                  backgroundColor: t.state === 'locked' ? c.line : c.accent,
                }}
              />
              <View
                style={{
                  width: 32,
                  minHeight: 32,
                  borderRadius: RADIUS.md,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: t.state === 'locked' ? c.surface2 : c.accent,
                  borderWidth: 1,
                  borderColor: t.state === 'locked' ? c.line : c.accent,
                }}
              >
                <Txt bold style={{ color: t.state === 'locked' ? c.muted : c.accentInk }}>
                  {t.tier}
                </Txt>
              </View>
            </View>
            <View
              style={{
                flex: 1,
                padding: 10,
                gap: 5,
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor:
                  t.state === 'open' ? c.accent : t.tier === next?.tier ? c.good : c.line,
                backgroundColor: t.state === 'open' ? c.surface2 : c.surface,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  gap: 4,
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                }}
              >
                <Txt v="sm" tone="muted">
                  {need}
                </Txt>
                <Txt
                  v="sm"
                  bold
                  tone={t.state === 'claimed' ? 'good' : t.state === 'open' ? 'accent' : 'muted'}
                >
                  {state}
                </Txt>
              </View>
              <RewardList reward={t.items} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function SeasonPass({ onClose }: { onClose: () => void }) {
  const store = useSnapshot(seasonPassStore);
  const [pass, setPass] = useState<SeasonPassResponse | null>(null);
  const [status, setStatus] = useState<LoadStatus | 'login'>('loading');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const key = useRef<string | null>(null);

  const load = useCallback(async () => {
    setStatus('loading');
    const r = await fetchSeasonPass();
    if (!r.ok) return setStatus(needsOwnerLogin(r.error) ? 'login' : 'error');
    setPass(r.data);
    notePassSeen(r.data.seasons[0]);
    setStatus('ready');
    void syncSeasonPassStore(r.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // 결제가 끝나 서버가 패스를 열면 그 상태로 바꾼다.
  useEffect(() => {
    if (store.pass) {
      setPass(seasonPassStore.pass);
      notePassSeen(seasonPassStore.pass?.seasons[0]);
    }
  }, [store.pass]);

  const claim = async (s: SeasonPassSeason) => {
    if (busy) return;
    setBusy(true);
    key.current ??= crypto.randomUUID();
    const r = await claimSeasonPassReward(s.season, key.current);
    setBusy(false);
    if (!r.ok)
      return setNote({
        ok: false,
        text: r.error.retryable ? L.claimFail : r.error.message || L.claimFail,
      });
    key.current = null;
    setPass(r.data.pass);
    const got = rewardText(r.data.granted);
    setNote(got ? { ok: true, text: L.got({ reward: got }) } : { ok: false, text: L.nothing });
    if (got) playSfx('reward');
  };

  const current = pass?.seasons[0] ?? null;
  const past = pass?.seasons.filter((s) => current && s.season < current.season) ?? [];
  const ahead = pass?.seasons.filter((s) => current && s.season > current.season) ?? [];
  const c = useColors();

  return (
    <PopSheet
      label={L.title}
      step={pass ? 'pass' : 'load'}
      testID="season-pass"
      onClose={onClose}
      closeX={false}
    >
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Txt v="h2" style={{ flex: 1 }}>
            {L.title}
          </Txt>
          <Btn sm testID="pass-close" onPress={onClose}>
            {L.back}
          </Btn>
        </View>
        {status === 'login' ? (
          <Txt>{L.login}</Txt>
        ) : (
          <LoadState status={status} failText={L.loadFail} retry={() => void load()} rows={6}>
            {pass && current ? (
              <View style={{ gap: 12 }}>
                {note ? (
                  <View
                    style={{ padding: 12, borderRadius: RADIUS.md, backgroundColor: c.surface2 }}
                  >
                    <Txt tone={note.ok ? 'good' : 'ink'} accessibilityRole="alert">
                      {note.text}
                    </Txt>
                  </View>
                ) : null}
                <Txt v="sm" bold>
                  {L.once}
                </Txt>
                <Txt v="sm" tone="muted">
                  {L.lead}
                </Txt>
                <Track
                  s={current}
                  busy={busy}
                  onClaim={(s) => void claim(s)}
                  buy={
                    !current.owned && store.price ? (
                      <View
                        testID="pass-buy-now"
                        style={{
                          gap: 8,
                          padding: 12,
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: c.accent,
                          backgroundColor: c.surface,
                        }}
                      >
                        <Txt bold>{L.nowTitle}</Txt>
                        <RewardList featured reward={passBuyNowItems(current)} />
                        <Txt tone="muted" style={{ fontSize: rem(0.75) }}>
                          {L.nowTiers({ tier: current.tier })}
                        </Txt>
                        <Btn
                          kind="accent"
                          block
                          testID="pass-buy"
                          disabled={store.busy}
                          onPress={() => void buySeasonPass()}
                        >
                          {store.busy ? L.buyBusy : L.buy({ price: store.price })}
                        </Btn>
                      </View>
                    ) : null
                  }
                />
                {!current.owned && !store.price && !pass.onSale ? (
                  <Txt tone="muted" style={{ fontSize: rem(0.875) }}>
                    {L.notOnSale}
                  </Txt>
                ) : null}
                <Txt tone="muted" style={{ fontSize: rem(0.75) }}>
                  {`${L.rule(PASS_RULE)} ${L.midSeason}`}
                </Txt>
                <Txt tone="muted" style={{ fontSize: rem(0.75) }}>
                  {L.total({ reward: passTotalText(current.season) })}
                </Txt>
                {ahead.map((s) => (
                  <View
                    key={s.season}
                    style={{
                      gap: 4,
                      padding: 12,
                      borderRadius: RADIUS.md,
                      backgroundColor: c.surface2,
                    }}
                  >
                    <Txt bold>{L.aheadTitle({ season: s.season })}</Txt>
                    <Txt tone="muted" style={{ fontSize: rem(0.875) }}>
                      {L.aheadLead}
                    </Txt>
                  </View>
                ))}
                {past.length ? (
                  <View style={{ gap: 8 }}>
                    <Txt bold>{L.pastTitle}</Txt>
                    <Txt tone="muted" style={{ fontSize: rem(0.875) }}>
                      {L.pastLead}
                    </Txt>
                    {past.map((s) => (
                      <Track key={s.season} s={s} busy={busy} onClaim={(x) => void claim(x)} />
                    ))}
                  </View>
                ) : null}
                <Txt tone="muted" style={{ fontSize: rem(0.75) }}>
                  {L.useHint}
                </Txt>
              </View>
            ) : null}
          </LoadState>
        )}
      </View>
    </PopSheet>
  );
}
