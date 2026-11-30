<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860e 길드 주간 미션. part='reward'는 지난주 보상을 받을 게 있을 때만 탭 아래 작은 띠로, part='mission'은 미션 탭의
  // 카드(이번 주 진행 · 단계 목표 · 내 기여, 규칙은 펼쳐서)로 그린다. 값은 /v1/guilds/me에 같이 오므로 따로 부르지 않는다.
  import { toast } from '../helpers.js';
  import { claimGuildReward, type GuildMeResponse } from '@offside/app-core/api/guild';
  import { guildDateTime, guildMissionRatio, guildMissionRule, guildMissionText, guildRewardItems, guildStageRewardLines } from '@offside/app-core/guildView';
  import { latestBalance } from '@offside/game/balance';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';

  let { me, part, onchange }: { me: GuildMeResponse; part: 'reward' | 'mission'; onchange: () => void } = $props();
  const m = $derived(me.mission ?? null);
  const reward = $derived(me.reward ?? null);
  const text = $derived(m ? guildMissionText(m.mission) : null);
  // T-11-860i 오픈 첫 주면 가입 마감 안내(기기가 받아 둔 밸런스 값으로).
  const rule = $derived(m ? guildMissionRule(m.week, latestBalance().values) : '');
  let busy = $state(false);
  let showRules = $state(false);

  async function claim() {
    if (!reward || busy) return;
    busy = true;
    const r = await claimGuildReward(reward.week);
    busy = false;
    if (!r.ok) return toast(r.error.message);
    trackFunnel({ kind: 'guild', action: 'mission_claim' });
    toast(L.rewardDone({ items: guildRewardItems(r.data) }));
    onchange();
  }
</script>

{#if part === 'reward' && reward}
  <section class="guild-reward" data-guild-reward={reward.week}>
    <div class="stack guild-reward-body">
      <b class="fs-sm">{L.rewardTitle}</b>
      <span class="fs-xs">{L.rewardLead({ stage: reward.stage })} · {guildRewardItems(reward)}</span>
      <span class="muted fs-xs">{L.rewardUntil({ at: guildDateTime(reward.until) })}</span>
    </div>
    <button class="btn btn-sm btn-primary" data-act="guild-claim" disabled={busy} onclick={claim}>{L.rewardClaim}</button>
  </section>
{:else if part === 'mission' && m && text}
  <section class="card stack guild-mission" data-guild-mission={m.mission}>
    <div class="guild-mission-head">
      <h2 class="guild-mission-title">{L.missionTitle}</h2>
      {#if m.stage > 0}<span class="pill good">{L.missionStageNow({ stage: m.stage })}</span>{/if}
    </div>
    <span class="fs-sm"><b>{text.name}</b> · {text.desc}</span>
    <div class="guild-mission-meter">
      <div class="guild-mission-track">
      <div
        class="guild-mission-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={m.targets[2]}
        aria-valuenow={Math.min(m.progress, m.targets[2])}
        aria-label={L.missionTitle}
      >
        <i style:width={`${guildMissionRatio(m.progress, m.targets) * 100}%`}></i>
        {#each m.targets.slice(0, 2) as t (t)}
          <span class="tick" style:left={`${guildMissionRatio(t, m.targets) * 100}%`}></span>
        {/each}
      </div>
      <div class="guild-mission-stages fs-xs num" aria-hidden="true">
        {#each m.targets as t, i (i)}
          <span class:done={m.progress >= t} style:left={`${guildMissionRatio(t, m.targets) * 100}%`}>{t}</span>
        {/each}
      </div>
      </div>
      <b class="num fs-sm guild-mission-count" data-guild-mission-progress>{L.missionBar({ n: m.progress, target: m.targets[2] })}</b>
    </div>
    <span class="fs-sm">{L.missionMine({ n: m.mine, cap: m.cap })}</span>
    {#if !m.counts}<span class="muted fs-xs" data-guild-mission-not-yet>{rule}</span>{/if}
    <span class="muted fs-xs">{L.missionEnds({ at: guildDateTime(m.endsAt) })}</span>
    <button class="link-btn fs-xs guild-mission-toggle" aria-expanded={showRules} onclick={() => (showRules = !showRules)}>{L.missionRewardsToggle}</button>
    {#if showRules}
      <ul class="guild-mission-rewards fs-xs">
        {#each guildStageRewardLines() as line (line)}<li>{line}</li>{/each}
        <li>{L.missionCapNote}</li>
        {#if m.counts}<li>{rule}</li>{/if}
      </ul>
    {/if}
  </section>
{/if}

<style>
  .guild-reward {display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:var(--radius-sm);background:color-mix(in srgb, var(--good) 12%, var(--surface));border:1px solid color-mix(in srgb, var(--good) 35%, transparent);}
  .guild-reward-body {gap:2px;flex:1;min-width:0;}
  .guild-mission-head {display:flex;gap:8px;align-items:center;justify-content:space-between;}
  .guild-mission-title {margin:0;font-size:var(--fs-body1);font-weight:700;}
  .guild-mission-meter {display:flex;gap:10px;align-items:flex-start;}
  .guild-mission-track {flex:1;min-width:0;display:grid;gap:4px;}
  .guild-mission-bar {position:relative;height:10px;background:var(--surface-2);border-radius:5px;overflow:hidden;}
  .guild-mission-bar i {display:block;height:100%;background:var(--good);border-radius:5px;transition:width .4s ease;}
  .guild-mission-bar .tick {position:absolute;top:0;bottom:0;width:2px;background:var(--line);}
  .guild-mission-stages {position:relative;height:1.4em;color:var(--muted);}
  .guild-mission-stages span {position:absolute;transform:translateX(-50%);white-space:nowrap;}
  .guild-mission-stages span:last-child {transform:translateX(-100%);}
  .guild-mission-stages .done {color:var(--good);font-weight:600;}
  .guild-mission-count {line-height:10px;white-space:nowrap;}
  .guild-mission-rewards {margin:0;padding-left:18px;display:grid;gap:4px;}
  .guild-mission-toggle {align-self:flex-start;text-align:left;min-height:44px;}
  @media (prefers-reduced-motion: reduce) {.guild-mission-bar i {transition:none;}}
</style>
