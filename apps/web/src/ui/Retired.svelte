<script lang="ts">
  // ui.ts renderRetired() 포트 (398~414줄). 리포트 본문은 LegendReport(T-10-005)로 옮겼다.
  import { onMount, tick, type Component } from 'svelte';
  import { appState } from './state.svelte.js';
  import { go, openHof, goNew, goNextRun } from './nav.js';
  import { takeGoalResult, careerGoal, youthRole } from '@offside/app-core/careerGoal';
  import {hofText} from '@offside/app-core/i18n/ko/hof';
  import { loadHOF } from '@offside/game/hof-store';
  import { latestBalance } from '@offside/game/balance';
  import { viewFromGame } from './legend.js';
  import Topbar from './Topbar.svelte';
  import {bestRetirement} from '@offside/app-core/bestRetirement';
  import {shareText as SL} from '@offside/app-core/i18n/ko/share';
  import LegendReport from './LegendReport.svelte';
  import OwnHofCards from './OwnHofCards.svelte';
  import ShareBar from './ShareBar.svelte';
  import ActionBar from './ActionBar.svelte';
  import { nextRunArm, nextRunExpShare } from '@offside/app-core/retireNext';
  import RetireCohort from './RetireCohort.svelte';
  import { retiredText as L } from '@offside/app-core/i18n/ko/retired';
  import { retirementUploadStatus } from '@offside/app-core/outboxStore';
  import {
    pickRetireScenes,
    profileKey,
    retireAccount,
    retireArm,
    retireExpShare,
    type RetireArm,
    type RetireCta,
    type RetireScene,
    type RetireSceneKind,
  } from '@offside/app-core/retireExperiment';
  import { accountCache, accountFresh, accountGeneration, freshAccount, refreshAccount } from './account-state.svelte.js';
  import { onUploadStatus } from '@offside/app-core/outboxStore';
  import { fetchOwnerTeam } from '@offside/app-core/api/team';
  import { BRIDGE_FIRST_RETIRES, bridgeTeamOf, retireTeamBridge, retireTeamBridgeOn, type BridgeTeam } from '@offside/app-core/retireTeamBridge';
  import RetireTeamBridge from './RetireTeamBridge.svelte';
  import { trackFunnel, retireExp, retireNext } from '../analytics/index.js';

  const v = $derived(viewFromGame(appState.G!));
  // T-11-611 첫 커리어만 끝내고 떠나는 사람이 가장 많다. 첫 은퇴에만 내 구단으로 가는 길을 함께 보여 준다(서버 요청 없이 기기 기록으로 판단).
  const history = loadHOF();
  // T-11-1004 완주 도장(기본 꺼짐). 켜져 있을 때만 칸을 불러온다.
  const stamps = latestBalance().values.completionStampNeed > 0;
  const firstRetire = history.length <= 1;

  // ───────── T-11-669 은퇴 화면 실험(기본 꺼짐) ─────────
  // 서버 최신 밸런스의 retireExpShare가 0이면(기본 · 못 받음) 아무것도 하지 않는다(계정도 묻지 않는다).
  // 켜져 있으면 프로필 ID로 고정 배정하고, 실험군만 맨 위 대표 장면 · 다음 행동을 본다. 대조군은 지금 화면 그대로다.
  const t0 = performance.now();
  const share = retireExpShare(latestBalance());
  const cid = appState.G?.cid ?? '';
  let arm = $state<RetireArm | null>(null);
  let Exp = $state<Component<{
    cid: string;
    pos: string;
    scenes: RetireScene[];
    account: ReturnType<typeof retireAccount>;
    onscene: (kind: RetireSceneKind) => void;
    oncta: (cta: RetireCta) => void;
  }> | null>(null);
  let scenes = $state<RetireScene[]>([]);
  // T-11-856 '다음 판' 실험(기본 꺼짐). 실험군만 아래 고정 줄에 '다음 선수'를 본다. 대조군은 노출만 남긴다.
  const nextShare = nextRunExpShare(latestBalance());
  let nextArm = $state<RetireArm | null>(null);
  let alive = true;
  let left = false;
  let interacted = false;
  const account = $derived(retireAccount(accountCache.value));

  // ───────── T-11-898 은퇴 화면 → 팀 다리(밸런스 retireTeamBridge, 기본 켬) ─────────
  // 이번 시즌 팀이 없는 사람의 첫 화면에 '이 선수로 내 팀 만들기' 카드. 로그인한 사람만 내 팀 조회(1분 메모)로 팀 여부를 본다.
  const bridgeOn = retireTeamBridgeOn(latestBalance());
  const retires = history.length;
  const goal = $derived(careerGoal(history, { pos: v.pos, ...v.totals }));
  let bridgeTeam = $state<BridgeTeam>('unknown');
  let upTick = $state(0);
  $effect(() => (bridgeOn ? onUploadStatus(() => upTick++) : undefined));
  let youth = $state<string>();
  let teamLoad: Promise<void> | null = null;
  function loadBridgeTeam(): Promise<void> {
    teamLoad ??= fetchOwnerTeam().then((r) => {
      if (!alive) return;
      bridgeTeam = bridgeTeamOf(r.ok ? r.data : 'error');
      if (r.ok && r.data.team?.slots) youth = youthRole(r.data.team.slots, v.pos);
    });
    return teamLoad;
  }
  $effect(() => {
    if (bridgeOn && account === 'member') void loadBridgeTeam();
  });
  const bridge = $derived.by(() => {
    void upTick;
    return retireTeamBridge({
      on: bridgeOn,
      account,
      team: bridgeTeam,
      upload: retirementUploadStatus(cid).state,
      retires,
    });
  });
  // 첫 은퇴 1~3회에는 카드가 '다음 선수'보다 먼저다. 이때는 아래 고정 줄의 '다음 선수'를 숨기고 실험 노출도 남기지 않는다.
  const bridgeFirst = $derived(!!bridge?.first);
  // '다음 선수' 실험군인데 이번에 카드에 밀린 사람(카드 안 글자 버튼으로 같은 길을 둔다).
  let bridgedNext = $state(false);

  function pickScenes(a: RetireArm): RetireScene[] {
    try {
      return pickRetireScenes(appState.G?.career ?? []);
    } catch {
      retireExp.error(a, 'scenes');
      return [];
    }
  }

  async function decide() {
    if ((share <= 0 && nextShare <= 0) || !cid) return;
    // 처음이거나 5분 지난 캐시면 다시 확인이 끝날 때까지(최대 3초) 기다린다. 못 받거나 ID가 없으면 실험 밖(지금 화면, 계측 없음).
    await Promise.race([freshAccount(), new Promise((r) => setTimeout(r, 3000))]);
    const gen = accountGeneration();
    // 3초 안에 다시 확인하지 못해 옛 캐시만 남았으면 그 ID로 배정하지 않는다.
    if (!alive || !accountFresh()) return;
    const p = accountCache.value;
    const id = p && p !== 'error' ? p.id : null;
    const n = nextRunArm(id, nextShare);
    // 로그인한 사람은 팀 여부를 알아야 카드가 먼저인지 정해진다(최대 3초 더 기다리고, 못 받으면 카드가 없다).
    if (n && bridgeOn && retires <= BRIDGE_FIRST_RETIRES && retireAccount(p) === 'member')
      await Promise.race([loadBridgeTeam(), new Promise((r) => setTimeout(r, 3000))]);
    if (!alive) return;
    if (n && bridgeFirst) bridgedNext = n === 'treatment';
    else if (n) {
      nextArm = n;
      retireNext.view({ arm: n, cid, order: firstRetire ? 'first' : 'repeat' });
    }
    const a = retireArm(id, share);
    if (!a || !id) return;
    const picked = pickScenes(a);
    if (a === 'treatment') Exp = (await import('./RetireExp.svelte')).default;
    // 기다리는 사이 계정이 바뀌었으면 이 배정을 버린다.
    if (!alive || gen !== accountGeneration()) return;
    scenes = picked;
    arm = a;
    await tick();
    requestAnimationFrame(() => {
      if (!alive) return;
      // 이용 분석이 아직 준비되지 않았으면 준비될 때 노출을 보낸다(그 전 클릭은 보내지 않는다).
      retireExp.view({
        arm: a,
        cid,
        order: firstRetire ? 'first' : 'repeat',
        upload: retirementUploadStatus(cid).state,
        account: retireAccount(accountCache.value),
        scenes: picked.length,
        readyMs: performance.now() - t0,
        pk: profileKey(id)!,
      });
    });
  }

  function onHide() {
    if (document.visibilityState !== 'hidden' || !arm || left) return;
    left = true;
    retireExp.leave(arm, { dwellMs: performance.now() - t0, interacted, via: 'hide' });
  }
  onMount(() => {
    if(goal) trackFunnel({kind:'impact',action:'goal_view'});
    const met=takeGoalResult(cid,{pos:v.pos,...v.totals});
    if(met!==null)trackFunnel({kind:'impact',action:'goal_checked'});
    if(met)trackFunnel({kind:'impact',action:'goal_met'});
    if (bridgeOn && (accountCache.value === undefined || accountCache.value === 'error')) void refreshAccount();
    void decide();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      alive = false;
      retireNext.end();
      document.removeEventListener('visibilitychange', onHide);
      if (arm && !left) retireExp.leave(arm, { dwellMs: performance.now() - t0, interacted, via: 'nav' });
      else retireExp.end();
    };
  });
  // 버튼 · 링크를 하나라도 눌렀으면 즉시 이탈이 아니다.
  function noteClick(e: MouseEvent) {
    if ((e.target as Element | null)?.closest?.('button, a, summary')) interacted = true;
  }

  function onCta(cta: RetireCta) {
    if (arm) retireExp.cta(arm, cta);
    if (cta === 'team') {
      appState.teamView = 'team';
      go('team');
    } else go('owner');
  }
  function onNext() {
    retireNext.click('treatment', 'next');
    goNextRun((cta) => retireNext.click('treatment', cta));
  }
  function onBridgeTeam() {
    appState.teamView = 'team';
    go('team');
  }
  // 카드에 밀린 '다음 선수' 실험군에게만 카드 안 글자 버튼으로 같은 길을 둔다(실험 계측은 남기지 않는다).
  function onBridgeNext() {
    goNextRun(() => {});
  }
  function onMyClub() {
    if (arm === 'control') retireExp.cta('control', 'legacy_club');
    go('owner');
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="wrap" onclickcapture={noteClick}>
  <Topbar />
  {#if arm === 'treatment' && Exp}
    <Exp {cid} pos={appState.G?.pos ?? ''} {scenes} {account} onscene={(k) => retireExp.scene('treatment', k)} oncta={onCta} />
  {/if}
  {#if bridge}
    <RetireTeamBridge
      view={bridge}
      onteam={onBridgeTeam}
      onnext={bridge.first && bridgedNext ? onBridgeNext : undefined}
    />
  {/if}
  {#if stamps}
    {#await import('./CompletionStamp.svelte') then { default: CompletionStamp }}<CompletionStamp cid={appState.G?.cid ?? ''} />{/await}
  {/if}
  <!-- T-11-675 같은 시즌 · 같은 포지션 은퇴 선수 중 내 기록의 자리(분포가 있을 때만). -->
  <RetireCohort {v} />
  {#if bestRetirement(history,appState.G?.cid,v.score)}<div class="card"><b>★ {SL.smbest} · {v.score}</b></div>{/if}
  {#if goal}
    <section class="card stack" data-career-goal>
      <strong>{goal.text}</strong>
      {#if youth && account === 'member'}
        <p class="muted fs-sm">{L.youthRole({ slot: youth })}</p>
        <button class="btn btn-block" data-act="goal-lineup" onclick={onBridgeTeam}>{L.lineup}</button>
      {/if}
    </section>
  {/if}
  <!-- T-10-029: 명예의 전당 공개·다음 버튼은 크레딧 맨 아래에, 공유 버튼은 화면 아래에 고정된다(T-10-067). -->
  <LegendReport {v} fresh={appState.G?.cid}>
    {#snippet end()}
      {#if v.own?.id}<OwnHofCards {v} />{/if}
      {#await import('./AppConversion.svelte') then { default: AppConversion }}<AppConversion context="retire" />{/await}
      <button class="btn btn-primary btn-block" data-act="new" onclick={goNew}>{L.newCareer}</button>
      <!-- T-11-669 실험군은 맨 위 다음 행동이 내 구단 길을 맡으므로 같은 버튼을 두 번 두지 않는다. -->
      {#if firstRetire && arm !== 'treatment'}<button class="btn btn-block" data-act="my-club" onclick={onMyClub}>{L.myClub}</button>{/if}
      {#if v.own?.id}
        <button class="btn btn-block" data-act="retired-records" onclick={() => { appState.playersView = 'records'; appState.playersSeason = null; go('players'); }}>{hofText.myRecords}</button>
      {/if}
      <button class="btn btn-block" data-act="home" onclick={openHof}>{L.seeHof}</button>
    {/snippet}
  </LegendReport>
  <!-- T-11-856 실험군은 아래 고정 줄에 '다음 선수'. 공유 바가 있으면 홈 버튼 자리에 넣고(공유 버튼은 그대로), 없으면 이 버튼만. -->
  {#if v.shareId}<ShareBar id={v.shareId} next={nextArm === 'treatment' && !bridgeFirst ? onNext : undefined} />
  {:else if nextArm === 'treatment' && !bridgeFirst}
    <ActionBar data-retire-next="bar">
      <button class="btn btn-primary btn-block" data-act="next-run" onclick={onNext}>{L.nextPlayer}</button>
    </ActionBar>
  {/if}
</div>
