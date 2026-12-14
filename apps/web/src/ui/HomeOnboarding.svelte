<script lang="ts">
  // T-11-864b 가입 3일 안 홈 안내 카드(첫 화면 번들 밖 지연 청크, Home.svelte가 import()로 부른다).
  // 출석 블록과 같은 메모 조회만 쓴다(새 요청 없음). T-11-900 '지금 할 1가지': 지금 단계만 크게(설명 · 첫 은퇴 진행 막대 · 버튼),
  // 끝냈거나 뒤에 올 단계는 한 줄로 작게. 3일 안에만 있는 카드라 히어로 바로 아래 맨 앞에 둔다(app-core homeOrder).
  import { loadHomeOnboard } from '@offside/app-core/homeOnboard';
  import { closeOnboard, retireProgress, type OnboardView } from '@offside/app-core/onboarding';
  import type { OnboardStep } from '@offside/app-core/funnelEvents';
  import { onboardingText as L } from '@offside/app-core/i18n/ko/onboarding';
  import { trackFunnel } from '../analytics/index.js';
  import { appState } from './state.svelte.js';
  import { go, goContinue, goNew } from './nav.js';

  // T-11-900 onsettled: 안내를 불러왔다(있든 없든). Home이 비워 둔 자리를 놓는다.
  let { onsettled }: { onsettled?: () => void } = $props();
  let view = $state<OnboardView | null>(null);
  let sent = false;
  $effect(() => {
    void loadHomeOnboard().catch(() => null).then((v) => {
      view = v;
      onsettled?.();
      if (!v || sent) return;
      sent = true;
      trackFunnel({ kind: 'onboard', action: 'view', doneN: v.doneN });
      if (!v.next) trackFunnel({ kind: 'onboard', action: 'done', doneN: 3 });
    });
  });

  const STEP_TEXT: Record<OnboardStep, string> = { retire: L.retire, team: L.team, ranked: L.ranked };
  const GO_TEXT: Record<OnboardStep, string> = { retire: L.goRetire, team: L.goTeam, ranked: L.goRanked };
  const DESC: Record<OnboardStep, string> = { retire: L.retireDesc, team: L.teamDesc, ranked: L.rankedDesc };
  // 진행 중인 커리어가 있으면 첫 은퇴까지 몇 시즌 남았는지(기기 세이브로 바로 센다).
  const progress = $derived(retireProgress(appState.G));
  const goLabel = (step: OnboardStep) => (step === 'retire' && progress ? L.goContinue : GO_TEXT[step]);

  function start(step: OnboardStep) {
    trackFunnel({ kind: 'onboard', action: 'click', step });
    if (step === 'retire') {
      if (appState.G && !appState.G.retired) goContinue();
      else goNew();
      return;
    }
    appState.teamView = step === 'ranked' ? 'opponents' : 'team';
    go('team');
  }
  function close() {
    if (view) trackFunnel({ kind: 'onboard', action: 'close', doneN: view.doneN });
    closeOnboard();
    view = null;
  }
</script>

{#if view}
  {@const nowIndex = view.steps.findIndex((s) => s.id === view?.next)}
  <section class="card home-onboard" data-home-onboard data-next={view.next ?? 'done'} aria-labelledby="home-onboard-title">
    <div class="ho-head">
      <b id="home-onboard-title">{view.next ? L.nowTitle : L.title}</b>
      {#if view.next}<span class="ho-step-of muted fs-xs num">{L.stepOf({ n: nowIndex + 1, total: view.steps.length })}</span>{/if}
      <span class="ho-left muted fs-xs num">{L.daysLeft({ days: view.daysLeft })}</span>
      <button class="ho-close" data-act="onboard-close" aria-label={L.close} onclick={close}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
    <ol class="ho-steps">
      {#each view.steps as s, i (s.id)}
        <li class="ho-step" class:done={s.done} class:now={s.id === view.next} data-onboard-step={s.id} data-done={s.done ? '1' : '0'}>
          <div class="ho-line">
            <span class="ho-mark num" aria-hidden="true">{#if s.done}✓{:else}{i + 1}{/if}</span>
            <span class="sr-only">{s.done ? L.doneAria : L.todoAria}</span>
            <span class="ho-text">{STEP_TEXT[s.id]}</span>
          </div>
          {#if s.id === view.next}
            <p class="ho-desc muted fs-sm">{DESC[s.id]}</p>
            {#if s.id === 'retire' && progress}
              <div class="ho-bar" data-onboard-progress={`${progress.n}/${progress.total}`}>
                <div class="ho-bar-head fs-xs"><b class="num">{L.retireBar(progress)}</b><span class="muted">{L.retireHint}</span></div>
                <div class="ho-track" role="progressbar" aria-label={L.retireBar(progress)} aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.n}>
                  <div class="ho-fill" style={`width:${Math.round((progress.n / progress.total) * 100)}%`}></div>
                </div>
              </div>
            {/if}
            <button class="btn btn-accent btn-block ho-go" data-act="onboard-go" onclick={() => start(s.id)}>{goLabel(s.id)}</button>
          {/if}
        </li>
      {/each}
    </ol>
    <p class="ho-note muted fs-xs">{view.next ? L.note : L.allDone}</p>
  </section>
{/if}

<style>
  .home-onboard {
    box-sizing: border-box;
    padding-block: 12px;
  }
  .ho-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .ho-left {
    flex: 1;
    min-width: 0;
  }
  .ho-close {
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    margin: -6px -6px -6px 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .ho-close svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .ho-step-of {
    flex: none;
  }
  .ho-steps {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .ho-step {
    min-width: 0;
  }
  .ho-line {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
  }
  .ho-mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 1.5px solid var(--line);
    font-size: var(--fs-caption);
    font-weight: 700;
    color: var(--muted);
  }
  .ho-step.done .ho-mark {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-ink);
  }
  .ho-text {
    flex: 1;
    min-width: 0;
    font-size: var(--fs-caption);
    color: var(--muted);
  }
  .ho-step.done .ho-text {
    text-decoration: line-through;
  }
  /* 지금 단계만 크게: 큰 제목 · 설명 · (은퇴 단계면) 진행 막대 · 버튼. */
  .ho-step.now {
    margin: 4px 0 6px;
    padding: 12px;
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  }
  .ho-step.now .ho-mark {
    width: 26px;
    height: 26px;
    border-color: var(--accent);
    color: var(--accent-text);
    font-size: var(--fs-body2);
  }
  .ho-step.now .ho-text {
    font-size: var(--fs-title3);
    font-weight: 800;
    color: var(--ink);
  }
  .ho-desc {
    margin: 6px 0 0;
  }
  .ho-bar {
    margin-top: 10px;
  }
  .ho-bar-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 2px 8px;
    margin-bottom: 4px;
  }
  .ho-track {
    height: 8px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--ink) 10%, transparent);
    overflow: hidden;
  }
  .ho-fill {
    height: 100%;
    border-radius: inherit;
    background: var(--accent);
  }
  .ho-go {
    margin-top: 10px;
  }
  .ho-note {
    margin: 8px 0 0;
  }
</style>
