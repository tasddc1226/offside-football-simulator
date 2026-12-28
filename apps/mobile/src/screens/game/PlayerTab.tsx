import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { MIN_RETIRE_AGE, marketValue } from '@offside/game/season';
// 선수 탭(웹 tabs/PlayerTab.svelte): 능력치 카드 · 선수 정보 · 국가대표 · 은퇴 선언(32세부터).
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSnapshot } from 'valtio';
import { potentialNotice } from '@offside/app-core/potential-view';
import { gamePlayerText as L } from '@offside/app-core/i18n/ko/gamePlayer';
import { gameBoostText as B } from '@offside/app-core/i18n/ko/gameBoost';
import { boostHidden, boostView, doBoost, type BoostOutcome } from '@offside/app-core/boost-view';
import { peekView } from '@offside/app-core/potential-peek';
import { gradeTier } from '@offside/app-core/reveal';
import { RevealGrade } from '../../components/RevealFx';
import { TRAITS } from '@offside/game/data';
import { boostFreeOpen, boostTicketOpen, type BoostPay } from '@offside/game/boost';
import { ovr } from '@offside/game/attributes';
import { leagueOf, fmtMoney } from '@offside/game/engine';
import {
  milStatusText,
  sportsServiceNotice,
  sportsServiceLegacyNotice,
} from '@offside/game/military';
import { nextWC, HOSTS } from '@offside/game/national';
import type { GameState } from '@offside/game/types';
import { flagOf, isKorean, nationOf } from '@offside/game/nation';
import { BODY_DEFAULT } from '@offside/contracts/body';
import { NATION_EN } from '@offside/contracts/nations-en';
import { fmtValue } from '@offside/app-core/format';
import { retireAsk, save } from '../../game/host';
import { BoostFx } from '../../components/BoostFx';
import { MemberAdHint } from '../../components/MemberAdHint';
import { TermHelp } from '../../components/TermHelp';
import { AuctionCard } from './AuctionCard';
import { appState } from '../../store';
import { adFree, adsOff } from '../../platform/adFree';
import { claimReward, prepareReward, rewardOffer } from '../../platform/rewarded';
import { openPeek, openPeekWithClub, peekAvailable, potPeek } from '../../platform/rewardedPeek';
import { useClubReward, useSureShop } from '../../platform/clubShop';
import { careView, doCare } from '@offside/app-core/care-view';
import { doPrime, primeView } from '@offside/app-core/prime-view';
import { legacyView } from '@offside/app-core/legacy-view';
import { gameLegacyText as GL } from '@offside/app-core/i18n/ko/gameLegacy';
import { chooseLegacy } from '@offside/app-core/playerActions';
import { gamePrimeText as PL } from '@offside/app-core/i18n/ko/gamePrime';
import { gameCareText as CL } from '@offside/app-core/i18n/ko/gameCare';
import type { CareTier } from '@offside/game/care';
import { iapItems, useIapItems } from '../../platform/iapItems';
import { payWithTicket } from '@offside/app-core/club-reward';
import { iapText as IL } from '@offside/app-core/i18n/ko/iap';
import { IapPacks } from '../owner/IapPacks';
import { fundsText } from '@offside/app-core/funds';
import { useColors } from '../../theme/useColors';
import { DISPLAY, rem } from '../../theme/type';
import { Btn } from '../../ui/Btn';
import { RewardBtn } from '../../ui/RewardBtn';
import { Card } from '../../ui/Card';
import { Txt } from '../../ui/Txt';
import { AttrCard } from './AttrCard';
import { TrophyRow } from './TrophyTab';
import { tn } from '@offside/game/i18n/names';
import { appFormatText } from '@offside/app-core/i18n/ko/appFormat';
import { firstSeasonEditOpen } from '@offside/game/player-edit';
import { playerEditHint } from '@offside/app-core/player-edit-view';
import { playerEditText as PE } from '@offside/app-core/i18n/ko/playerEdit';
import { PlayerEditSheet } from './PlayerEditSheet';

type Row = { k: string; v: ReactNode; testID?: string };

/** 이름(왼쪽, muted) · 값(오른쪽, 굵게) 목록(웹 dl.kv). */
function Kv({ rows, mt = 0 }: { rows: Row[]; mt?: number }) {
  return (
    <View style={{ gap: 8, marginTop: mt }}>
      {rows.map((r) => (
        <View key={r.k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Txt tone="muted" style={{ fontSize: rem(FONT.body2), flexShrink: 1 }}>
            {r.k}
          </Txt>
          <Txt
            testID={r.testID}
            style={{
              fontSize: rem(FONT.body2),
              fontWeight: '600',
              textAlign: 'right',
              flexShrink: 1,
              maxWidth: '65%',
            }}
          >
            {r.v}
          </Txt>
        </View>
      ))}
    </View>
  );
}

/**
 * T-11-083 잠재력 강화(웹 PlayerTab.svelte data-boost). 자금을 쓰는 시도라 버튼을 한 번 더 눌러야 한다.
 * T-11-116 자금이 모자라면 보상형 광고를 끝까지 보고(광고 제거 구매자는 바로) 자금 없이 시도한다(앱 전용).
 */
function BoostCard({ s }: { s: GameState }) {
  const c = useColors();
  const [arming, setArming] = useState(false);
  const [fx, setFx] = useState<BoostOutcome | null>(null);
  const [adBusy, setAdBusy] = useState(false);
  const [adMessage, setAdMessage] = useState('');
  const owned = adsOff(useSnapshot(adFree));
  // T-11-153 광고 대신 구단 자금으로 시도(로그인한 구단주). 광고 제거 구매자는 이미 광고 없이 시도한다.
  // T-11-157 자금이 모자란 시즌의 한 번과 추가 시도에 쓴다. 광고는 하루 횟수가 없고, 구단 자금은 서버가 하루 상한을 둔다.
  const club = useClubReward('boost', boostFreeOpen(s) && !owned);
  // T-11-174 잠재력 강화권(스토어에서 산다)도 같은 자리에서 쓴다. T-11-184 강화권은 추가 시도 상한 없이 쓴다.
  const tickets = useIapItems(boostTicketOpen(s)).items?.boost ?? 0;
  const v = boostView(s, rewardOffer('boost', owned), {
    club: !!club.offer,
    ticket: tickets > 0,
  });
  // T-11-513 구단 자금 확정 강화. 이 선수가 이번 시즌에 받을 수 있을 때만 값을 묻는다.
  const sure = useSureShop(v.sureOpen);
  // T-11-558 광고 강화 버튼이 보이면 광고를 미리 불러 둔다.
  const boostAd = !!v.adButton && rewardOffer('boost', owned) === 'ad';
  useEffect(() => {
    if (boostAd) prepareReward('boost');
  }, [boostAd]);
  // s는 읽기 전용 스냅샷이라 스토어의 세이브를 고친다. 결과를 먼저 저장하고 연출을 연다 — 연출 중에 앱을 꺼도 결과는 그대로다.
  const run = (pay: BoostPay) => {
    const out = doBoost(appState.G!, pay);
    if (!out) return;
    save();
    setFx(out);
  };
  const onBoost = () => {
    if (!arming) return setArming(true);
    setArming(false);
    run('money');
  };
  const onAdBoost = async () => {
    if (adBusy) return;
    setAdBusy(true);
    setAdMessage('');
    try {
      setAdMessage(await claimReward('boost', () => run('ad'), B.adWatch));
    } finally {
      setAdBusy(false);
    }
  };
  const onClubBoost = async () => {
    if (adBusy) return;
    setAdBusy(true);
    setAdMessage('');
    try {
      const message = await club.pay(() => run('club'));
      if (message !== null) setAdMessage(message);
    } finally {
      setAdBusy(false);
    }
  };
  // 서버가 한 장을 뺀 뒤에만 강화한다.
  const onSureBoost = async () => {
    if (adBusy) return;
    setAdBusy(true);
    setAdMessage('');
    try {
      const message = await sure.pay(() => run('sure'));
      if (message !== null) setAdMessage(message);
    } finally {
      setAdBusy(false);
    }
  };
  const onTicketBoost = async () => {
    if (adBusy) return;
    setAdBusy(true);
    setAdMessage('');
    try {
      const r = await payWithTicket(() => run('ticket'));
      if (r.boost !== null && iapItems.items)
        iapItems.items = { ...iapItems.items, boost: r.boost };
      setAdMessage(r.message);
    } finally {
      setAdBusy(false);
    }
  };
  return (
    <Card gap={0} testID="boost">
      {fx ? <BoostFx out={fx} onDone={() => setFx(null)} /> : null}
      <Txt v="eyebrow">Potential</Txt>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 6,
        }}
      >
        <Txt v="h2" accessibilityRole="header">
          {B.title}
        </Txt>
        <View
          accessible
          accessibilityLabel={B.stepsLabel({ max: v.max, lv: v.lv })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
        >
          {Array.from({ length: v.max }, (_, i) => (
            <View
              key={i}
              style={{
                width: 10,
                height: 10,
                borderRadius: RADIUS.xs,
                borderWidth: 1.5,
                borderColor: i < v.lv ? c.accent : c.line,
                backgroundColor: i < v.lv ? c.accent : 'transparent',
              }}
            />
          ))}
          <Txt style={{ marginLeft: 4, fontWeight: '700' }}>+{v.lv}</Txt>
        </View>
      </View>
      <Txt v="sm" testID="boost-line">
        {v.line}
      </Txt>
      {v.button ? (
        <View style={{ marginVertical: 8, gap: 8 }}>
          {arming ? (
            <Txt v="sm" style={{ color: c.bad }} testID="boost-confirm">
              {v.confirm}
            </Txt>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn
              kind="tonal"
              style={{ flex: 1 }}
              testID="boost-btn"
              accessibilityLabel={arming ? undefined : v.button}
              badge={arming ? undefined : v.badge}
              onPress={onBoost}
            >
              {arming ? B.confirmBtn : v.label!}
            </Btn>
            {arming ? (
              <Btn testID="boost-cancel" onPress={() => setArming(false)}>
                {B.cancel}
              </Btn>
            ) : null}
          </View>
        </View>
      ) : null}
      {/* T-11-181 광고를 볼 수 없어도(광고 단위 없음) 구단 자금 · 강화권 · 상점 묶음은 보인다 — 웹과 같다. T-11-184 광고 · 구단 자금
          추가 시도를 다 써도 강화권 자리는 남는다(ticketOpen ⊇ free). */}
      {v.ticketOpen ? (
        <View style={{ marginVertical: 8, gap: 6 }} testID="boost-ad">
          {adMessage || v.adNote ? (
            <Txt v="sm" tone="muted" testID="boost-ad-note">
              {adMessage || v.adNote}
            </Txt>
          ) : null}
          {v.adButton ? (
            <RewardBtn
              place="boost"
              kind="tonal"
              disabled={adBusy}
              testID="boost-ad-btn"
              accessibilityLabel={adBusy ? undefined : v.adButton}
              badge={adBusy ? undefined : v.adBadge}
              onPress={() => void onAdBoost()}
            >
              {adBusy ? B.adLoading : v.label!}
            </RewardBtn>
          ) : null}
          {boostAd ? <MemberAdHint place="boost" /> : null}
          {club.offer ? (
            <Btn disabled={adBusy} testID="boost-club-btn" onPress={() => void onClubBoost()}>
              {B.clubBoost({ price: fundsText(club.offer.price), chance: v.chance })}
            </Btn>
          ) : null}
          {tickets > 0 ? (
            <Btn disabled={adBusy} testID="boost-ticket-btn" onPress={() => void onTicketBoost()}>
              {B.ticketBoost({ n: tickets, chance: v.chance })}
            </Btn>
          ) : null}
          <IapPacks
            item="boost"
            note={IL.boostNote({ chance: v.chance })}
            login={false}
            entry="player_tab"
          />
        </View>
      ) : null}
      {sure.offer ? (
        <View style={{ marginVertical: 8, gap: 6 }} testID="boost-sure">
          {!v.ticketOpen && adMessage ? (
            <Txt v="sm" tone="muted">
              {adMessage}
            </Txt>
          ) : null}
          <Btn disabled={adBusy} testID="boost-sure-btn" onPress={() => void onSureBoost()}>
            {B.sureButton({ price: fundsText(sure.offer.price) })}
          </Btn>
          <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
            {B.sureNote}
          </Txt>
        </View>
      ) : null}
      <Txt tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: 4 }}>
        {v.note}
      </Txt>
      {v.history.map((h, i) => (
        <Txt key={i} tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: 2 }}>
          {`· ${h}`}
        </Txt>
      ))}
    </Card>
  );
}

/**
 * T-11-733 전성기 연장(웹 PlayerTab.svelte data-prime). 정점 나이 1년 전 시즌부터 선수 자금으로 정점 나이를 한 해씩 늦추는 데
 * 도전한다. 자금이 모자라면 보상형 광고를 끝까지 보고(광고 제거 구매자는 바로) 도전한다(커리어 합계 상한, 앱 전용).
 */
function PrimeCard({ s }: { s: GameState }) {
  const c = useColors();
  const [arming, setArming] = useState(false);
  const [fx, setFx] = useState<BoostOutcome | null>(null);
  const [adBusy, setAdBusy] = useState(false);
  const [adMessage, setAdMessage] = useState('');
  const owned = adsOff(useSnapshot(adFree));
  const v = primeView(s, rewardOffer('prime', owned));
  const primeAd = !!v?.adButton && rewardOffer('prime', owned) === 'ad';
  useEffect(() => {
    if (primeAd) prepareReward('prime');
  }, [primeAd]);
  if (!v) return null;
  // s는 읽기 전용 스냅샷이라 스토어의 세이브를 고친다. 결과를 먼저 저장하고 연출을 연다.
  const run = (pay: 'money' | 'ad') => {
    const out = doPrime(appState.G!, pay);
    if (!out) return;
    save();
    setFx(out);
  };
  const onPrime = () => {
    if (!arming) return setArming(true);
    setArming(false);
    run('money');
  };
  const onAdPrime = async () => {
    if (adBusy) return;
    setAdBusy(true);
    setAdMessage('');
    try {
      setAdMessage(await claimReward('prime', () => run('ad'), PL.adWatch));
    } finally {
      setAdBusy(false);
    }
  };
  return (
    <Card gap={0} testID="prime">
      {fx ? <BoostFx out={fx} onDone={() => setFx(null)} /> : null}
      <Txt v="eyebrow">Prime</Txt>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 6,
        }}
      >
        <Txt v="h2" accessibilityRole="header">
          {PL.title}
        </Txt>
        <View
          accessible
          accessibilityLabel={PL.stepsLabel({ max: v.max, lv: v.lv })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
        >
          {Array.from({ length: v.max }, (_, i) => (
            <View
              key={i}
              style={{
                width: 10,
                height: 10,
                borderRadius: RADIUS.xs,
                borderWidth: 1.5,
                borderColor: i < v.lv ? c.accent : c.line,
                backgroundColor: i < v.lv ? c.accent : 'transparent',
              }}
            />
          ))}
          <Txt style={{ marginLeft: 4, fontWeight: '700' }}>+{v.lv}</Txt>
        </View>
      </View>
      <Txt v="sm" testID="prime-line">
        {v.line}
      </Txt>
      {v.button ? (
        <View style={{ marginVertical: 8, gap: 8 }}>
          {arming ? (
            <Txt v="sm" style={{ color: c.bad }} testID="prime-confirm">
              {v.confirm}
            </Txt>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn
              kind="tonal"
              style={{ flex: 1 }}
              testID="prime-btn"
              badge={arming ? undefined : `${v.badge} · ${v.chance}%`}
              onPress={onPrime}
            >
              {arming ? PL.confirmBtn : v.button}
            </Btn>
            {arming ? (
              <Btn testID="prime-cancel" onPress={() => setArming(false)}>
                {PL.cancel}
              </Btn>
            ) : null}
          </View>
        </View>
      ) : null}
      {v.adButton ? (
        <View style={{ marginVertical: 8, gap: 6 }} testID="prime-ad">
          <Txt v="sm" tone="muted" testID="prime-ad-note">
            {adMessage || v.adNote}
          </Txt>
          <RewardBtn
            place="prime"
            kind="tonal"
            disabled={adBusy}
            testID="prime-ad-btn"
            badge={adBusy ? undefined : v.adBadge}
            onPress={() => void onAdPrime()}
          >
            {adBusy ? B.adLoading : v.adButton}
          </RewardBtn>
        </View>
      ) : adMessage ? (
        <Txt v="sm" tone="muted">
          {adMessage}
        </Txt>
      ) : null}
      <Txt tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: 4 }}>
        {v.note}
      </Txt>
      {v.history.map((h, i) => (
        <Txt key={i} tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: 2 }}>
          {`· ${h}`}
        </Txt>
      ))}
    </Card>
  );
}

/** T-11-733 은퇴 유산(웹 PlayerTab.svelte data-legacy-card). 종류를 골라 두면 은퇴할 때 남은 자금으로 등급이 정해진다. */
function LegacyCard({ s }: { s: GameState }) {
  const c = useColors();
  const v = legacyView(s);
  if (!v) return null;
  return (
    <Card gap={0} testID="legacy">
      <Txt v="eyebrow">Legacy</Txt>
      <Txt v="h2" accessibilityRole="header" style={{ marginBottom: 6 }}>
        {GL.title}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {v.kinds.map((o) => (
          <Btn
            key={o.k}
            sm
            kind={o.on ? 'tonal' : undefined}
            testID={`legacy-${o.k}`}
            accessibilityState={{ selected: o.on }}
            onPress={() => {
              // s는 읽기 전용 스냅샷이라 스토어의 세이브를 고친다.
              chooseLegacy(appState.G!, o.k);
              save();
            }}
          >
            {o.name}
          </Btn>
        ))}
      </View>
      <Txt v="sm" testID="legacy-line">
        {v.line}
      </Txt>
      {v.items ? (
        <Txt v="sm" testID="legacy-items">
          {v.items}
        </Txt>
      ) : null}
      <View
        accessible
        accessibilityLabel={GL.ladderLabel}
        style={{ flexDirection: 'row', gap: 4, marginVertical: 8 }}
      >
        {v.ladder.map((r) => (
          <View
            key={r.t}
            style={{
              flex: 1,
              alignItems: 'center',
              paddingVertical: 4,
              borderRadius: RADIUS.sm,
              borderWidth: 1,
              borderColor: r.on ? c.accent : c.line,
            }}
          >
            <Txt style={{ fontWeight: '700', fontSize: rem(FONT.caption) }}>{r.name}</Txt>
            <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
              {r.min}
            </Txt>
          </View>
        ))}
      </View>
      <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
        {v.note}
      </Txt>
    </Card>
  );
}

/** T-11-513 몸 관리: 정점을 넘긴 시즌에 선수 자금으로 시즌 끝 하락을 줄인다. 고른 단계를 한 번 더 눌러 받는다. */
function CareCard({ s }: { s: GameState }) {
  const c = useColors();
  const [arm, setArm] = useState<CareTier | null>(null);
  const [msg, setMsg] = useState('');
  const v = careView(s);
  if (!v) return null;
  const onCare = (t: CareTier) => {
    if (arm !== t) return setArm(t);
    setArm(null);
    // s는 읽기 전용 스냅샷이라 스토어의 세이브를 고친다.
    const m = doCare(appState.G!, t);
    if (!m) return;
    save();
    setMsg(m);
  };
  return (
    <Card gap={0} testID="care">
      <Txt v="eyebrow">Conditioning</Txt>
      <Txt v="h2" accessibilityRole="header" style={{ marginBottom: 6 }}>
        {CL.title}
      </Txt>
      <Txt v="sm" testID="care-line">
        {v.line}
      </Txt>
      {v.options.length ? (
        <View style={{ marginVertical: 8, gap: 8 }}>
          {v.options.map((o) => (
            <View key={o.t} style={{ gap: 6 }}>
              {arm === o.t ? (
                <Txt v="sm" style={{ color: c.bad }} testID="care-confirm">
                  {o.confirm}
                </Txt>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Btn
                  kind={arm === o.t ? 'tonal' : undefined}
                  style={{ flex: 1 }}
                  testID={`care-${o.t}`}
                  disabled={!o.affordable}
                  accessibilityLabel={
                    arm === o.t ? undefined : `${o.name} · ${o.effect} · ${o.cost}`
                  }
                  badge={arm === o.t ? undefined : o.affordable ? o.cost : CL.short}
                  onPress={() => onCare(o.t)}
                >
                  {arm === o.t ? CL.confirmBtn : `${o.name} · ${o.effect}`}
                </Btn>
                {arm === o.t ? (
                  <Btn testID="care-cancel" onPress={() => setArm(null)}>
                    {CL.cancel}
                  </Btn>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {msg ? (
        <Txt v="sm" tone="muted">
          {msg}
        </Txt>
      ) : null}
      <Txt tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: 4 }}>
        {v.note}
      </Txt>
    </Card>
  );
}

export function PlayerTab({ s }: { s: GameState }) {
  const c = useColors();
  const lg = leagueOf(s.leagueId);
  const value = marketValue(s);
  const traitName = TRAITS.find((t) => t.id === s.trait)?.name ?? '';
  const milTxt = milStatusText(s);
  const tours = s.nat.tours.filter((x) => x.inSquad);
  const nextWcYear = nextWC(s.year - 1);
  const nextWcHost = (HOSTS.wc as Record<number, string>)[nextWcYear] || L.hostTbd;
  const nation = nationOf(s);
  // 체격 입력 이전 선수는 포지션 표준 체격으로 보여 준다(표시만 — 능력치 보정은 없다).
  const body = s.body ?? BODY_DEFAULT[s.pos];
  // T-11-804 첫 시즌 결산 전에는 이름 · 주발 · 체격을 무료로 고친다.
  const editOpen = firstSeasonEditOpen(s);
  // T-11-918 국적을 아직 바꿀 수 있으면 안내에 함께 적는다.
  const editHint = playerEditHint(s);
  const [editing, setEditing] = useState(false);
  // T-11-079 보상형 광고로 이번 시즌 스카우트 평가 보기. 광고 단위도 광고 제거도 없으면 예전 안내만 둔다.
  const owned = adsOff(useSnapshot(adFree));
  const peek = useSnapshot(potPeek);
  useEffect(
    () => () => {
      potPeek.fresh = false;
    },
    [],
  );
  const pot = peekView(s, peek.peek, owned ? 'free' : 'ad');
  const canAd = peekAvailable();
  // T-11-153 광고 대신 구단 자금으로 평가 보기(로그인한 구단주). 광고 제거 구매자는 이미 광고 없이 본다.
  // T-11-181 광고 단위가 없어도 구단 자금 길은 보인다.
  const club = useClubReward('peek', pot.kind === 'available' && !owned);
  const showPeek = pot.kind !== 'shown' && (canAd || !!club.offer);
  // T-11-558 광고로 평가 보기 버튼이 보이면 광고를 미리 불러 둔다.
  const peekAd = pot.kind === 'available' && canAd && !owned;
  useEffect(() => {
    if (peekAd) prepareReward('peek');
  }, [peekAd]);

  const info: Row[] = [
    { k: L.nation, testID: 'nation', v: `${flagOf(nation.code)} ${tn(nation.ko)}` },
    { k: L.body, testID: 'body', v: `${body.h}cm · ${body.w}kg` },
    { k: L.foot, v: tn(s.foot) },
    { k: L.trait, v: traitName },
    {
      k: L.potential,
      testID: 'pot',
      // T-11-371 이번에 연 평가만 등급 공개 연출(저장한 뒤 보여 준다).
      v:
        pot.kind === 'shown' ? (
          peek.fresh ? (
            <RevealGrade grade={pot.grade} text={pot.text} tier={gradeTier(pot.grade)} />
          ) : (
            pot.text
          )
        ) : (
          potentialNotice()
        ),
    },
    { k: L.peakOvr, v: String(Math.max(s.peak, ovr(s))) },
    { k: L.trust, v: s.trust >= 2 ? L.trustHigh : s.trust >= 0 ? L.trustMid : L.trustLow },
    {
      k: L.contract,
      v: s.contract
        ? L.contractLeft({ years: s.contract.years, salary: fmtMoney(s.contract.salary) })
        : lg.amateur
          ? L.amateur
          : '-',
    },
    { k: L.money, v: appFormatText.won({ v: fmtMoney(s.money) }) },
    ...(!lg.amateur ? [{ k: L.value, testID: 'value', v: fmtValue(value) }] : []),
  ];

  return (
    <>
      <AttrCard s={s} />

      <Card gap={0}>
        <Txt v="eyebrow">Profile</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}>
          <Txt v="h2" accessibilityRole="header" style={{ flexShrink: 1 }}>
            {L.profile}
          </Txt>
          <TermHelp of="playerProfile" />
        </View>
        <Kv rows={info} />
        {editOpen ? (
          <View
            testID="player-edit-entry"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}
          >
            <Txt tone="muted" style={{ flex: 1, fontSize: rem(FONT.label) }}>
              {editHint}
            </Txt>
            <Btn
              sm
              kind="tonal"
              testID="player-edit-open"
              accessibilityLabel={PE.entryLabel({ name: s.name })}
              onPress={() => setEditing(true)}
            >
              {PE.entry}
            </Btn>
          </View>
        ) : null}
        {editing && editOpen ? <PlayerEditSheet close={() => setEditing(false)} /> : null}
        {pot.kind === 'shown' ? (
          <Txt tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: 8 }} testID="pot-note">
            {pot.note}
          </Txt>
        ) : null}
        {showPeek ? (
          <View
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTopWidth: 1,
              borderTopColor: c.line,
              gap: 8,
            }}
            testID="pot-peek"
          >
            <Txt tone="muted" style={{ fontSize: rem(FONT.label) }}>
              {peek.message || pot.text}
            </Txt>
            {canAd && pot.kind === 'available' ? (
              <RewardBtn
                place="peek"
                sm
                block
                disabled={peek.busy}
                kind="tonal"
                testID="pot-peek-btn"
                accessibilityLabel={peek.busy ? undefined : pot.button}
                badge={peek.busy ? undefined : pot.badge}
                onPress={() => void openPeek(s)}
              >
                {peek.busy ? B.adLoading : pot.label}
              </RewardBtn>
            ) : null}
            {club.offer ? (
              <Btn
                sm
                block
                disabled={peek.busy}
                testID="pot-peek-club"
                onPress={() => void openPeekWithClub(s, club.pay)}
              >
                {B.clubPeek({ price: fundsText(club.offer.price) })}
              </Btn>
            ) : null}
          </View>
        ) : null}
      </Card>

      {boostHidden(s) ? null : <BoostCard s={s} />}
      <PrimeCard s={s} />
      <CareCard s={s} />
      <LegacyCard s={s} />
      <AuctionCard s={s} />

      <Card gap={0}>
        {/* 영어 나라 이름은 웹에서 첫 화면 번들 밖에서 불러왔지만 앱은 한 번들이라 바로 쓴다. */}
        <Txt v="eyebrow">{isKorean(s) ? 'Korea Republic' : NATION_EN[nation.code]}</Txt>
        <Txt v="h2" accessibilityRole="header" style={{ marginBottom: 10 }}>
          {L.nationalTitle}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[
            { k: 'caps', v: String(s.nat.caps), l: L.caps },
            { k: 'goals', v: String(s.nat.goals), l: L.goals },
            { k: 'assists', v: String(s.nat.assists), l: L.assists },
            { k: 'captain', v: s.nat.captain ? 'C' : '-', l: L.captain },
          ].map((x) => (
            <View
              key={x.k}
              accessible
              accessibilityLabel={`${x.l} ${x.v}`}
              style={{
                flex: 1,
                backgroundColor: c.surface2,
                borderRadius: RADIUS.sm,
                padding: 8,
                alignItems: 'center',
              }}
            >
              <Txt
                style={{
                  fontFamily: DISPLAY[700],
                  fontSize: rem(FONT.title1),
                  lineHeight: rem(FONT.title1) * 1.1,
                }}
              >
                {x.v}
              </Txt>
              <Txt tone="muted" style={{ fontSize: rem(FONT.caption2) }}>
                {x.l}
              </Txt>
            </View>
          ))}
        </View>
        <Kv
          mt={10}
          rows={[
            { k: L.debut, v: String(s.nat.debutYear || L.notCalled) },
            ...(s.nat.retired ? [{ k: L.ntRetired, v: String(s.nat.retired) }] : []),
            ...(isKorean(s) ? [{ k: L.military, v: milTxt }] : []),
            { k: L.nextWc, v: `${nextWcYear} · ${tn(nextWcHost)}` },
          ]}
        />
        {isKorean(s) && (
          <Txt
            tone="muted"
            style={{ marginTop: 10, fontSize: rem(FONT.body2) }}
            testID="military-guide"
          >
            {sportsServiceNotice()}
          </Txt>
        )}
        {isKorean(s) && s.mil.exempt && s.mil.sportsService?.monthsLeft == null && (
          <Txt
            tone="muted"
            style={{ marginTop: 8, fontSize: rem(FONT.body2) }}
            testID="military-legacy"
          >
            {sportsServiceLegacyNotice()}
          </Txt>
        )}
        {tours.length ? (
          <View style={{ marginTop: 8 }}>
            {tours
              .slice()
              .reverse()
              .map((x, i) => (
                <TrophyRow key={x.year + x.name} year={x.year} first={i === 0}>
                  <Txt>
                    <Txt style={{ fontWeight: '700' }}>{tn(x.name).replace(/^\d{4} /, '')}</Txt>
                    <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
                      {`  ${L.tourLine({ stage: tn(x.stage), apps: x.apps, goals: x.goals })}`}
                    </Txt>
                  </Txt>
                </TrophyRow>
              ))}
          </View>
        ) : null}
      </Card>

      {s.age >= MIN_RETIRE_AGE ? (
        <Btn block testID="retire-ask" onPress={() => retireAsk()}>
          {L.retire}
        </Btn>
      ) : null}
    </>
  );
}
