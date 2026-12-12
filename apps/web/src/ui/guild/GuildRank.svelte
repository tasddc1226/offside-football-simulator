<script lang="ts">
  // T-11-929 지난주 길드 순위 탭(/v1/guilds/me의 rankOpen이 참일 때만 탭이 있다). 이 탭을 열 때만 순위 API를 부르고(메모 5분),
  // 다시 열어도 메모에서 온다. 순위 보상은 없고 순위 표시만 한다. 내 길드 줄은 강조한다.
  import { onMount } from 'svelte';
  import LoadState from '../LoadState.svelte';
  import TeamLogo from '../team/TeamLogo.svelte';
  import { fetchGuildRanking, type GuildRankingResponse } from '@offside/app-core/api/guild';
  import { guildLevelTag, guildName, guildRankEmptyText, guildRankMeta, guildRankTitle } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';

  let { mine }: { mine: string | null } = $props();

  let data = $state<GuildRankingResponse | null>(null);
  let status = $state<'loading' | 'ready' | 'error'>('loading');
  async function load() {
    status = 'loading';
    const r = await fetchGuildRanking();
    if (r.ok) {
      data = r.data;
      status = 'ready';
    } else status = 'error';
  }
  onMount(() => void load());
</script>

<section class="card stack" data-guild-rank>
  <h2 class="guild-h" data-guild-rank-title>{guildRankTitle(data?.week)}</h2>
  <p class="muted fs-sm guild-rank-desc">{L.rankDesc}</p>
  <LoadState {status} failText={L.loadFail} retry={() => void load()} rows={5}>
    {#if !data?.open}
      <p class="muted fs-sm" data-guild-rank-closed>{L.rankClosed}</p>
    {:else if !data.week || !data.items.length}
      <p class="muted fs-sm" data-guild-rank-empty>{guildRankEmptyText()}</p>
    {:else}
      <ol class="guild-rank-list" data-guild-rank-week={data.week}>
        {#each data.items as r (r.guild.id)}
          {@const lv = guildLevelTag(r.guild)}
          <li class="guild-rank-row" class:mine={r.guild.id === mine} data-guild-rank-row={r.guild.id} data-rank={r.rank}>
            <span class="guild-rank-no num" aria-hidden="true">{r.rank}</span><span class="sr-only">{L.rankNo({ n: r.rank })}</span>
            <TeamLogo logo={r.guild.emblem} name={guildName(r.guild)} size={32} decorative />
            <div class="stack guild-grow guild-rank-body">
              <b class="guild-rank-name">{guildName(r.guild)}{#if lv}<span class="pill guild-lv">{lv}</span>{/if}</b>
              <span class="muted fs-xs">{guildRankMeta(r)}</span>
            </div>
            <b class="num guild-rank-score">{L.rankScore({ n: r.score })}</b>
          </li>
        {/each}
      </ol>
    {/if}
  </LoadState>
</section>

<style>
  .guild-h {margin:0;font-size:var(--fs-body1);font-weight:700;}
  .guild-rank-desc {margin:0;}
  .guild-grow {flex:1;min-width:0;}
  .guild-rank-list {list-style:none;margin:0;padding:0;}
  .guild-rank-row {display:flex;gap:10px;align-items:center;padding:8px 4px;border-top:1px solid var(--line);}
  .guild-rank-row:first-child {border-top:0;}
  .guild-rank-row.mine {background:color-mix(in srgb, var(--pitch) 8%, transparent);border-radius:var(--radius-sm);}
  .guild-rank-no {width:24px;text-align:center;font-weight:700;}
  .guild-rank-body {gap:2px;}
  .guild-rank-name {display:flex;gap:6px;align-items:center;flex-wrap:wrap;overflow-wrap:anywhere;}
  .guild-rank-score {flex:none;}
  .guild-lv {font-size:var(--fs-caption);}
</style>
