<script lang="ts">
  // T-11-864b 가입 3일 안 홈 '오늘 할 3가지' 카드(첫 화면 번들 밖 지연 청크, Home.svelte가 import()로 부른다).
  // 출석 블록과 같은 메모 조회만 쓴다(새 요청 없음). 시즌 게이지 아래 작은 카드라 화면 위쪽을 밀지 않는다(T-11-669).
  import { loadHomeOnboard } from '@offside/app-core/homeOnboard';
  import { closeOnboard, type OnboardView } from '@offside/app-core/onboarding';
  import type { OnboardStep } from '@offside/app-core/funnelEvents';
  import { onboardingText as L } from '@offside/app-core/i18n/ko/onboarding';
  import { trackFunnel } from '../analytics/index.js';
  import { appState } from './state.svelte.js';
  import { go, goContinue, goNew } from './nav.js';

  let view = $state<OnboardView | null>(null);
  let sent = false;
  $effect(() => {
    void loadHomeOnboard().then((v) => {
      view = v;
      if (!v || sent) return;
      sent = true;
      trackFunnel({ kind: 'onboard', action: 'view', doneN: v.doneN });
      if (!v.next) trackFunnel({ kind: 'onboard', action: 'done', doneN: 3 });
    });
  });

  const STEP_TEXT: Record<OnboardStep, string> = { retire: L.retire, team: L.team, ranked: L.ranked };
  const GO_TEXT: Record<OnboardStep, string> = { retire: L.goRetire, team: L.goTeam, ranked: L.goRanked };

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
  <section class="card home-onboard" data-home-onboard data-next={view.next ?? 'done'} aria-labelledby="home-onboard-title">
    <div class="ho-head">
      <b id="home-onboard-title">{L.title}</b>
      <span class="ho-left muted fs-xs num">{L.daysLeft({ days: view.daysLeft })}</span>
      <button class="ho-close" data-act="onboard-close" aria-label={L.close} onclick={close}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
    <ol class="ho-steps">
      {#each view.steps as s, i (s.id)}
        <li class="ho-step" class:done={s.done} class:now={s.id === view.next} data-onboard-step={s.id} data-done={s.done ? '1' : '0'}>
          <span class="ho-mark num" aria-hidden="true">{#if s.done}✓{:else}{i + 1}{/if}</span>
          <span class="sr-only">{s.done ? L.doneAria : L.todoAria}</span>
          <span class="ho-text fs-sm">{STEP_TEXT[s.id]}</span>
          {#if s.id === view.next}
            <button class="btn btn-accent btn-sm ho-go" data-act="onboard-go" onclick={() => start(s.id)}>{GO_TEXT[s.id]}</button>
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
  .ho-steps {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .ho-step {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
  }
  .ho-mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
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
  .ho-step.now .ho-mark {
    border-color: var(--accent);
    color: var(--accent-text);
  }
  .ho-text {
    flex: 1;
    min-width: 0;
  }
  .ho-step.done .ho-text {
    color: var(--muted);
    text-decoration: line-through;
  }
  .ho-step.now .ho-text {
    font-weight: 700;
  }
  .ho-go {
    flex: none;
  }
  .ho-note {
    margin: 8px 0 0;
  }
</style>
