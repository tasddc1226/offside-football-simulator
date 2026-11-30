<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860e 길드 주간 미션 카드(이번 주 진행 · 단계 목표 · 내 기여)와 지난주 보상 받기. 값은 /v1/guilds/me에 같이 오므로 따로 부르지 않는다.
  import { toast } from '../helpers.js';
  import { claimGuildReward, type GuildMeResponse } from '@offside/app-core/api/guild';
  import { guildMissionRatio, guildMissionText, guildRewardItems, guildStageRewardLines } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { kstDateTime } from '@offside/app-core/boardText';

  let { me, onchange }: { me: GuildMeResponse; onchange: () => void } = $props();
  const m = $derived(me.mission ?? null);
  const reward = $derived(me.reward ?? null);
  const text = $derived(m ? guildMissionText(m.mission) : null);
  let busy = $state(false);
  let showRewards = $state(false);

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

{#if reward}
  <section class="card stack guild-reward" data-guild-reward={reward.week}>
    <b>{L.rewardTitle}</b>
    <span class="fs-sm">{L.rewardLead({ stage: reward.stage })} · {guildRewardItems(reward)}</span>
    <span class="muted fs-xs">{L.rewardUntil({ at: kstDateTime(reward.until) })}</span>
    <button class="btn btn-primary btn-block" data-act="guild-claim" disabled={busy} onclick={claim}>{L.rewardClaim}</button>
  </section>
{/if}

{#if m && text}
  <section class="card stack guild-mission" data-guild-mission={m.mission}>
    <div class="guild-mission-head">
      <b>{L.missionTitle}</b>
      {#if m.stage > 0}<span class="pill good">{L.missionStageNow({ stage: m.stage })}</span>{/if}
    </div>
    <span class="fs-sm"><b>{text.name}</b> · {text.desc}</span>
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
    <div class="guild-mission-stages fs-xs">
      {#each m.targets as t, i (i)}
        <span class:done={m.progress >= t}>{L.missionStageLabel({ stage: i + 1 })} {t}</span>
      {/each}
    </div>
    <span class="fs-sm" data-guild-mission-progress>{L.missionBar({ n: m.progress, target: m.targets[2] })} · {L.missionMine({ n: m.mine, cap: m.cap })}</span>
    {#if !m.counts}<span class="muted fs-xs" data-guild-mission-not-yet>{L.missionNotYet}</span>{/if}
    <span class="muted fs-xs">{L.missionCapNote}</span>
    <button class="linkish fs-xs" aria-expanded={showRewards} onclick={() => (showRewards = !showRewards)}>{L.missionRewardsToggle}</button>
    {#if showRewards}
      <ul class="guild-mission-rewards fs-xs">
        {#each guildStageRewardLines() as line (line)}<li>{line}</li>{/each}
      </ul>
    {/if}
    <span class="muted fs-xs">{L.missionEnds({ at: kstDateTime(m.endsAt) })}</span>
  </section>
{/if}

<style>
  .guild-mission-head {display:flex;gap:8px;align-items:center;justify-content:space-between;}
  .guild-mission-bar {position:relative;height:10px;background:var(--surface-2);border-radius:5px;overflow:hidden;}
  .guild-mission-bar i {display:block;height:100%;background:var(--good);border-radius:5px;transition:width .4s ease;}
  .guild-mission-bar .tick {position:absolute;top:0;bottom:0;width:2px;background:var(--line);}
  .guild-mission-stages {display:flex;justify-content:space-between;color:var(--muted);}
  .guild-mission-stages .done {color:var(--good);font-weight:600;}
  .guild-mission-rewards {margin:0;padding-left:18px;}
  .linkish {background:none;border:0;padding:0;color:var(--accent);text-align:left;cursor:pointer;}
  @media (prefers-reduced-motion: reduce) {.guild-mission-bar i {transition:none;}}
</style>
