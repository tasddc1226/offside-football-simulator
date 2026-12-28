import { bestRetirement } from '@offside/app-core/bestRetirement';
import { shareText as SL } from '@offside/app-core/i18n/ko/share';
// 은퇴 직후 화면(웹 Retired.svelte, ui.ts renderRetired() 포트). 리포트 본문은 LegendReport.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSnapshot } from 'valtio';
import { latestBalance } from '@offside/game/balance';
import { onUploadStatus, retirementUploadStatus } from '@offside/app-core/outboxStore';
import { fetchOwnerTeam } from '@offside/app-core/api/team';
import {
  BRIDGE_FIRST_RETIRES,
  bridgeTeamOf,
  retireTeamBridge,
  retireTeamBridgeOn,
  type BridgeTeam,
} from '@offside/app-core/retireTeamBridge';
import {
  pickRetireScenes,
  profileKey,
  retireAccount,
  retireArm,
  retireExpShare,
  type RetireArm,
  type RetireCta,
  type RetireScene,
} from '@offside/app-core/retireExperiment';
import {
  accountFresh,
  accountGeneration,
  freshAccount,
  refreshAccount,
  viewFromGame,
} from '../../game/host';
import { go, openHof, goNew, goNextRun } from '../../game/nav';
import {
  nextRunEligible,
  nextRunOn,
  retireOrder,
  type RetireOrder,
} from '@offside/app-core/retireNext';
import { ActionBar } from '../../ui/ActionBar';
import { takeGoalResult, careerGoal, youthRole } from '@offside/app-core/careerGoal';
import { hofText } from '@offside/app-core/i18n/ko/hof';
import { loadHOF } from '@offside/game/hof-store';
import { accountCache, appState } from '../../store';
import { trackFunnel, retireExp, retireNext } from '../../analytics';
import { Txt } from '../../ui/Txt';
import { Card } from '../../ui/Card';
import { Btn } from '../../ui/Btn';
import { Topbar } from '../../ui/Topbar';
import { CreditScreen } from './credit';
import { LegendReport } from './LegendReport';
import { RetiredAdSlot } from './RetiredAdSlot';
import { OwnHofCards } from './OwnHofCards';
import { PushAskCard } from '../../components/PushAskCard';
import { GameCenterEntry } from '../../components/GameCenterEntry';
import { RetireExp } from './RetireExp';
import { RetireCohort } from './RetireCohort';
import { RetireTeamBridge } from './RetireTeamBridge';
import { ShareBar } from './ShareBar';
import { retiredText as L } from '@offside/app-core/i18n/ko/retired';

/**
 * T-11-898 은퇴 화면 → 팀 다리(밸런스 retireTeamBridge, 기본 켬, 웹 Retired.svelte와 같은 규칙). 이번 시즌 팀이 없는 사람의 첫 화면에
 * '이 선수로 내 팀 만들기' 카드. 로그인한 사람만 내 팀 조회(1분 메모)로 팀 여부를 본다.
 */
function useTeamBridge(cid: string, retires: number) {
  const on = useMemo(() => retireTeamBridgeOn(latestBalance()), []);
  const { value: profile } = useSnapshot(accountCache);
  const account = retireAccount(profile as typeof accountCache.value);
  const [youth, setYouth] = useState<string>();
  const [team, setTeam] = useState<BridgeTeam>('unknown');
  const [, setTick] = useState(0);
  const load = useRef<Promise<BridgeTeam> | null>(null);
  const loadTeam = () =>
    (load.current ??= fetchOwnerTeam().then((r) => {
      const t = bridgeTeamOf(r.ok ? r.data : 'error');
      if (r.ok && r.data.team?.slots && appState.G?.cid === cid)
        setYouth(youthRole(r.data.team.slots, appState.G.pos));
      setTeam(t);
      return t;
    }));
  useEffect(() => {
    if (!on) return;
    if (accountCache.value === undefined || accountCache.value === 'error') void refreshAccount();
    return onUploadStatus(() => setTick((n) => n + 1));
  }, [on]);
  useEffect(() => {
    if (on && account === 'member') void loadTeam();
  }, [on, account]);
  const view = retireTeamBridge({
    on,
    account,
    team,
    upload: retirementUploadStatus(cid).state,
    retires,
  });
  /** '다음 선수'를 정하기 전에 이번 은퇴에서 카드가 먼저인지 본다(계정과 팀을 각각 최대 3초 기다린다). */
  const firstNow = async (): Promise<boolean> => {
    if (!on || retires > BRIDGE_FIRST_RETIRES) return false;
    await Promise.race([freshAccount(), new Promise((r) => setTimeout(r, 3000))]);
    const acc = retireAccount(accountCache.value);
    let t: BridgeTeam = team;
    if (acc === 'member')
      t = await Promise.race([
        loadTeam(),
        new Promise<BridgeTeam>((r) => setTimeout(() => r('unknown'), 3000)),
      ]);
    return !!retireTeamBridge({
      on,
      account: acc,
      team: t,
      upload: retirementUploadStatus(cid).state,
      retires,
    })?.first;
  };
  return { view, firstNow, youth: account === 'member' ? youth : undefined };
}

/**
 * T-11-669 은퇴 화면 실험(기본 꺼짐, 웹 Retired.svelte와 같은 규칙). 서버 최신 밸런스의 retireExpShare가 0이면 아무것도
 * 하지 않는다(계정도 묻지 않는다). 켜져 있으면 프로필 ID로 고정 배정하고 실험군만 맨 위 대표 장면 · 다음 행동을 본다.
 */
function useRetireExperiment(cid: string, order: RetireOrder) {
  const t0 = useRef(Date.now());
  const [arm, setArm] = useState<RetireArm | null>(null);
  const [scenes, setScenes] = useState<RetireScene[]>([]);
  const st = useRef({ left: false, interacted: false, arm: null as RetireArm | null });
  const { value: profile } = useSnapshot(accountCache);
  const account = retireAccount(profile as typeof accountCache.value);

  useEffect(() => {
    const share = retireExpShare(latestBalance());
    if (share <= 0 || !cid) return;
    let alive = true;
    void (async () => {
      // 처음이거나 5분 지난 캐시면 다시 확인이 끝날 때까지(최대 3초) 기다린다. 못 받았거나 옛 캐시만 남았거나
      // ID가 없으면 실험 밖(지금 화면, 계측 없음).
      await Promise.race([freshAccount(), new Promise((r) => setTimeout(r, 3000))]);
      const gen = accountGeneration();
      if (!alive || !accountFresh()) return;
      const p = accountCache.value;
      const id = p && p !== 'error' ? p.id : null;
      const a = retireArm(id, share);
      if (!a || !id) return;
      let picked: RetireScene[] = [];
      try {
        picked = pickRetireScenes(appState.G?.career ?? []);
      } catch {
        retireExp.error(a, 'scenes');
      }
      if (gen !== accountGeneration()) return;
      st.current.arm = a;
      setScenes(picked);
      setArm(a);
      requestAnimationFrame(() => {
        if (!alive) return;
        // 이용 분석 · SDK가 아직 준비되지 않았으면 준비될 때 노출을 보낸다(그 전 클릭은 보내지 않는다).
        retireExp.view({
          arm: a,
          cid,
          order,
          upload: retirementUploadStatus(cid).state,
          account: retireAccount(accountCache.value),
          scenes: picked.length,
          readyMs: Date.now() - t0.current,
          pk: profileKey(id)!,
        });
      });
    })();
    const sub = AppState.addEventListener('change', (next) => {
      const s = st.current;
      if (next !== 'background' || !s.arm || s.left) return;
      s.left = true;
      retireExp.leave(s.arm, {
        dwellMs: Date.now() - t0.current,
        interacted: s.interacted,
        via: 'hide',
      });
    });
    return () => {
      alive = false;
      sub.remove();
      const s = st.current;
      if (s.arm && !s.left)
        retireExp.leave(s.arm, {
          dwellMs: Date.now() - t0.current,
          interacted: s.interacted,
          via: 'nav',
        });
      else retireExp.end();
    };
  }, [cid, order]);

  const touched = () => {
    st.current.interacted = true;
  };
  return { arm, scenes, account, touched };
}

/**
 * T-11-856 '다음 판'(밸런스 nextRunExpShare, 0이면 끔, 웹 Retired.svelte와 같은 규칙). 두 번째 은퇴부터 아래 고정 줄에
 * '다음 선수'를 둔다. 첫 은퇴는 노출만 남기고, 팀 카드가 먼저면 노출도 남기지 않는다.
 */
function useNextRun(cid: string, retires: number, bridgeFirst: () => Promise<boolean>) {
  const latest = useMemo(() => latestBalance(), []);
  const on = nextRunOn(latest);
  const order = retireOrder(retires);
  const [shown, setShown] = useState(false);
  const bridgeFirstRef = useRef(bridgeFirst);
  bridgeFirstRef.current = bridgeFirst;
  useEffect(() => {
    if (!on || !cid) return;
    let alive = true;
    void (async () => {
      const bridged = await bridgeFirstRef.current();
      if (!alive || bridged) return;
      setShown(true);
      retireNext.view({ cid, order });
    })();
    return () => {
      alive = false;
      retireNext.end();
    };
  }, [on, cid, order]);
  /** eligible: 버튼을 받는 사람(팀 카드 안 글자 버튼) · shown: 아래 고정 줄에 그릴 때. */
  const eligible = nextRunEligible(latest, retires);
  return { eligible, shown: eligible && shown };
}

export default function Retired() {
  const snap = useSnapshot(appState);
  const hasG = !!snap.G;
  // 스냅숏(snap.G)이 바뀔 때만 다시 만든다 — viewFromGame은 원본 세이브를 읽는다.
  const v = useMemo(() => (hasG ? viewFromGame(appState.G!) : null), [snap.G]);
  // T-11-611 첫 은퇴에만 내 구단으로 가는 길을 함께 보여 준다(서버 요청 없이 기기 기록으로 판단).
  const history = useMemo(() => loadHOF(), [snap.G?.cid]);
  const order = retireOrder(history.length);
  const firstRetire = order === 'first';
  const cid = appState.G?.cid ?? '';
  const retires = history.length;
  const bridge = useTeamBridge(cid, retires);
  const exp = useRetireExperiment(cid, order);
  const nextRun = useNextRun(cid, retires, bridge.firstNow);
  const bridgeFirst = !!bridge.view?.first;
  const observed = useRef<string | null>(null);
  useEffect(() => {
    if (!v || observed.current === cid) return;
    observed.current = cid;
    const current = { pos: v.pos, ...v.totals };
    if (careerGoal(history, current)) trackFunnel({ kind: 'impact', action: 'goal_view' });
    const met = takeGoalResult(cid, current);
    if (met !== null) trackFunnel({ kind: 'impact', action: 'goal_checked' });
    if (met) trackFunnel({ kind: 'impact', action: 'goal_met' });
  }, [history, cid, v]);
  if (!v) return null;
  const goal = careerGoal(history, { pos: v.pos, ...v.totals });
  const onCta = (cta: RetireCta) => {
    exp.touched();
    if (exp.arm) retireExp.cta(exp.arm, cta);
    if (cta === 'team') {
      appState.teamView = 'team';
      go('team');
    } else go('owner');
  };
  const onNext = () => {
    exp.touched();
    retireNext.click('next');
    goNextRun((cta) => retireNext.click(cta));
  };
  const next = nextRun.shown && !bridgeFirst ? onNext : undefined;
  // T-11-856 두 번째 은퇴부터 아래 고정 줄에 '다음 선수'. 공유 바가 있으면 홈 버튼 자리에 넣고(공유 버튼은 그대로), 없으면 이 버튼만.
  const footer = v.shareId ? (
    <ShareBar id={v.shareId} next={next} />
  ) : next ? (
    <ActionBar>
      <Btn kind="primary" block testID="next-run" onPress={next}>
        {L.nextPlayer}
      </Btn>
    </ActionBar>
  ) : null;
  return (
    <CreditScreen footer={footer}>
      <Topbar />
      {bridge.view ? (
        <RetireTeamBridge
          view={bridge.view}
          onTeam={() => {
            exp.touched();
            appState.teamView = 'team';
            go('team');
          }}
          onNext={
            bridge.view.first && nextRun.eligible
              ? () => {
                  exp.touched();
                  goNextRun(() => {});
                }
              : undefined
          }
        />
      ) : null}
      {exp.arm === 'treatment' ? (
        <RetireExp
          cid={cid}
          pos={appState.G?.pos ?? ''}
          scenes={exp.scenes}
          account={exp.account}
          onScene={(k) => {
            exp.touched();
            retireExp.scene('treatment', k);
          }}
          onCta={onCta}
        />
      ) : null}
      {/* T-11-675 같은 시즌 · 같은 포지션 은퇴 선수 중 내 기록의 자리(분포가 있을 때만). */}
      <RetireCohort v={v} />
      {bestRetirement(history, snap.G?.cid, v.score) ? (
        <Card>
          <Txt bold>
            ★ {SL.smbest} · {v.score}
          </Txt>
        </Card>
      ) : null}
      {goal ? (
        <Card testID="career-goal" style={{ marginBottom: 16 }}>
          <Txt bold>{goal.text}</Txt>
          {bridge.youth ? (
            <>
              <Txt v="sm" tone="muted">
                {L.youthRole({ slot: bridge.youth })}
              </Txt>
              <Btn
                block
                testID="goal-lineup"
                onPress={() => {
                  exp.touched();
                  appState.teamView = 'team';
                  go('team');
                }}
              >
                {L.lineup}
              </Btn>
            </>
          ) : null}
        </Card>
      ) : null}
      {/* T-10-029: 명예의 전당 공개·다음 버튼은 크레딧 맨 아래에, 공유 버튼은 화면 아래에 고정된다(T-10-067). */}
      <LegendReport
        v={v}
        fresh={appState.G?.cid}
        end={
          <>
            {v.own?.id ? <OwnHofCards v={v} /> : null}
            <GameCenterEntry place="retire" eligible={firstRetire} />
            <PushAskCard />
            <Btn
              kind="primary"
              block
              testID="new"
              onPress={() => {
                exp.touched();
                goNew();
              }}
            >
              {L.newCareer}
            </Btn>
            {/* T-11-669 실험군은 맨 위 다음 행동이 내 구단 길을 맡으므로 같은 버튼을 두 번 두지 않는다. */}
            {firstRetire && exp.arm !== 'treatment' ? (
              <Btn
                block
                testID="my-club"
                onPress={() => {
                  exp.touched();
                  if (exp.arm === 'control') retireExp.cta('control', 'legacy_club');
                  go('owner');
                }}
              >
                {L.myClub}
              </Btn>
            ) : null}
            {v.own?.id ? (
              <Btn
                block
                testID="retired-records"
                onPress={() => {
                  exp.touched();
                  appState.playersView = 'records';
                  appState.playersSeason = null;
                  go('players');
                }}
              >
                {hofText.myRecords}
              </Btn>
            ) : null}
            <Btn
              block
              testID="home"
              onPress={() => {
                exp.touched();
                openHof();
              }}
            >
              {L.seeHof}
            </Btn>
          </>
        }
      />
      <RetiredAdSlot />
    </CreditScreen>
  );
}
