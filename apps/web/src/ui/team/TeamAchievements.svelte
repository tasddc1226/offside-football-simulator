<script lang="ts">
  import { HONOR_BANDS } from '@offside/contracts';
  import { seasonRecapText as recap } from '@offside/app-core/i18n/ko/seasonRecap';
  import HonorEmblem from '../HonorEmblem.svelte';
  import GradeEmblem from './GradeEmblem.svelte';
  import SeasonSelect from '../SeasonSelect.svelte';
  // T-11-028 시즌 업적 화면 — 점수·등급, 다음 목표, 분류별 업적. 불러오기는 Team.svelte가 맡는다.
  import type { AchCategory } from '@offside/contracts/owner-team';
  import type { ClubAchievementsResponse } from '@offside/app-core/api/team';
  import { num } from '@offside/app-core/teamText';
  import { teamAchText as L } from '@offside/app-core/i18n/ko/teamAch';
  import {
    achBonusView, achCatShort, achDone, achReward, achGradeName, achGradeView, achMissing, achNear, achPoints, achRankText, achSections, achState, achTotal,
  } from '@offside/app-core/teamOwner';
  import LoadState, { type LoadStatus } from '../LoadState.svelte';
  import AchGradeBadge from './AchGradeBadge.svelte';

  let {
    ach,
    status,
    newIds,
    cat = $bindable(),
    load,
    onrank,
  }: {
    ach: ClubAchievementsResponse | null;
    status: LoadStatus;
    /** 지난번 업적 탭을 본 뒤 새로 오른 업적(NEW). */
    newIds: ReadonlySet<string>;
    /** 보고 있는 분류(선수·팀·구단주·감독). */
    cat: AchCategory;
    /** 시즌을 지정해 다시 불러온다(없으면 보고 있는 시즌). */
    load: (season?: number) => void;
    /** 기록실 구단주 랭킹을 연다. */
    onrank: () => void;
  } = $props();
</script>

<section class="card stack" style="gap:12px" data-club-achievements>
  <div class="tm-title">
    <div>
      <div class="eyebrow">Season achievements</div>
      <h1>{L.achTitle}</h1>
    </div>
    {#if ach && ach.seasons.length > 1}
      <div class="tm-season"><SeasonSelect compact label={L.seasonLabel} value={ach.season} seasons={ach.seasons} onpick={(v) => load(Number(v))} /></div>
    {/if}
  </div>
  <LoadState {status} failText={L.achLoadFail} retry={() => load(ach?.season)}>
    {#if ach}
      {@const tot = achTotal(ach.groups)}
      {@const gv = achGradeView(ach)}
      {@const sections = achSections(ach.groups)}
      {@const sec = sections.find((x) => x.id === cat) ?? sections[0]!}
      {@const near = achNear(ach.groups)}
      {@const bonus = achBonusView(ach.bonus)}
      <!-- 단계는 모두 접어 두고, 새로 달성한 업적이 든 단계만 펼친다. -->
      {@const openId = sec.groups.find((g) => g.items.some((i) => newIds.has(i.id)))?.id ?? null}
      <div class="tm-ach-sum" data-ach-summary>
        <div class="tm-ach-head">
          <GradeEmblem id={gv.grade.id} size={64}/>
          <div class="points">
            <AchGradeBadge grade={gv.grade} large emblem={false}/>
          <div class="tm-ach-total"><b>{num(ach.score)}</b><span class="muted">{L.pts}</span></div>
          </div>
          <button class="tm-ach-rank" data-act="ach-ranking" onclick={onrank}>
            <small class="muted">{L.rankTitle}</small><span>{achRankText(ach.rank, ach.ranked)}</span>
          </button>
        </div>
        <div class="grade-track">
        <div class="tm-bar" role="progressbar" aria-label={L.nextGradeBar} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(gv.ratio * 100)}>
          <span style:width="{gv.ratio * 100}%"></span>
        </div>
        {#if gv.next}<GradeEmblem id={gv.next.id} size={34}/>{/if}
        </div>
        <p class="muted fs-sm" data-ach-next>
          {L.achProgress({ head: gv.next ? (gv.byRank ? L.toNextGradeRank({ grade: achGradeName(gv.next), n: num(gv.toNext) }) : L.toNextGrade({ grade: achGradeName(gv.next), pts: num(gv.toNext) })) : L.topGrade, done: tot.done, total: tot.total })}
        </p>
        <p class="muted fs-xs">{L.achAbout({ season: ach.seasons.find((o) => o.id === ach?.season)?.name ?? '', n: ach.players })}</p>
        {#if bonus}
          <!-- T-11-541 점수 보너스: 업적 점수 1,000점마다 끝없이 받는다. -->
          <div class="tm-ach-perks" data-ach-bonus>
            <b>{bonus.title}</b>
            <span>{bonus.next}</span>
            {#if bonus.got}<span class="tm-ach-reward">{bonus.got}</span>{/if}
            <p class="muted fs-xs">{bonus.note}</p>
          </div>
        {/if}
        <div class="tm-ach-perks" data-ach-perks>
          <b>{L.honorRule}</b>
          <div class="honors">
            {#each HONOR_BANDS.achievements as band (band)}
              {@const medal = band === 1 ? 'gold' : band === 10 ? 'silver' : 'bronze'}
              {@const ribbon = band === 1 ? recap.bandFirst : recap.ribbonTop({band})}
              <span class="medal {medal}" role="img" aria-label={ribbon}>
                <HonorEmblem h={{kind:'achievements',medal,ribbon}}/>
              </span>
            {/each}
          </div>
          <p>{L.perkHonor}</p>
          <details>
            <summary>{L.perksTitle}</summary>
            <ul>
              <li><b>{L.gradeRule}</b> {L.perkGrade}</li>
              <li><b>{L.tierRule}</b> {L.perkTier}</li>
            </ul>
            <p class="muted fs-xs">{L.perkNote}</p>
          </details>
        </div>
      </div>
      {#if near.length}
        <div class="tm-near" data-ach-near>
          <div class="eyebrow">{L.nextGoal}</div>
          <ul>
            {#each near as n (n.item.id)}
              <li>
                <span class="tm-near-txt"><b>{n.item.label}</b><small class="muted">{n.group} · {achState(n.item, { worth: false })}</small></span>
                <span class="tm-pts">{L.worthPlus({ n: num(n.item.worth) })}</span>
                <span class="tm-bar sm" aria-hidden="true"><span style:width="{n.ratio * 100}%"></span></span>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
      <div class="tm-ach-cats" role="tablist" aria-label={L.catsAria} style:grid-template-columns="repeat({sections.length}, minmax(0, 1fr))">
        {#each sections as x (x.id)}
          <button role="tab" aria-selected={sec.id === x.id} data-ach-cat={x.id} onclick={() => (cat = x.id)}>
            <span>{achCatShort(x.id)}</span>
            <small class="num">{x.locked ? '🔒︎' : num(x.score)}</small>
          </button>
        {/each}
      </div>
      {#if sec.locked}
        <div class="tm-ach tm-ach-locked tm-ach-soon" data-ach-group="manager">
          <div class="tm-ach-head"><span class="tm-ach-stage">SOON</span><b>{L.managerSoonTitle}</b></div>
          <small class="muted">{L.managerSoonNote}</small>
        </div>
      {:else}
        {#each sec.groups as g (`${ach.season}-${g.id}`)}
          <details class="tm-ach" data-ach-group={g.id} open={g.id === openId}>
            <summary>
              <span class="tm-ach-stage">{g.stage}</span>
              <b>{g.title}</b>
              <span class="tm-ach-count">{achDone(g.items)}/{g.items.length}</span>
            </summary>
            <ul>
              {#each g.items as i (i.id)}
                <li class:done={i.done}>
                  <span class="tm-ach-txt"><span>{i.label}{#if newIds.has(i.id)}<em class="tm-ach-new">NEW</em>{/if}</span>{#if i.desc}<small class="tm-ach-desc">{i.desc}</small>{/if}<small>{achState(i)}</small>{#if i.missing?.length}<small class="tm-ach-missing">{achMissing(i)}</small>{/if}{#if achReward(i)}<small class="tm-ach-reward" data-ach-reward>{achReward(i)}</small>{/if}</span>
                  <span class="tm-pts" class:got={i.points > 0}>{achPoints(i)}</span>
                </li>
              {/each}
            </ul>
          </details>
        {/each}
      {/if}
    {/if}
  </LoadState>
</section>

<style>
  .honors,.grade-track {display:flex;align-items:center;gap:10px;justify-content:space-around;}
  .grade-track .tm-bar {flex:1;}
  .honors .medal {width:min(26%,64px);}
  .tm-ach-perks summary {cursor:pointer;font-weight:700;line-height:1.5;padding:12px 0;border-top:1px solid var(--line);}
  .points {flex:1;min-width:0;overflow-wrap:anywhere;}
  .points b {font-family:var(--display);font-size:var(--fs-title1);}
  .tm-ach-sum .tm-ach-head {flex-wrap:wrap;}
  .tm-ach-rank {max-width:46%;}
  @media(max-width:364px) {.tm-ach-sum .tm-ach-rank {width:100%;max-width:none;flex-direction:row;align-items:center;justify-content:space-between;gap:8px;}}

  .tm-title {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }
  .tm-title h1 {
    overflow-wrap: anywhere;
  }
  .tm-ach-sum {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .tm-ach-sum p {
    margin: 0;
  }
  .tm-ach-perks {
    display: grid;
    gap: 6px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: var(--fs-label);
  }
  .tm-ach-perks ul {
    margin: 0;
    padding-left: 18px;
    display: grid;
    gap: 4px;
  }
  .tm-ach-perks li::marker,
  .tm-ach-perks .tm-ach-reward {
    color: var(--accent-text);
  }
  .tm-ach-head {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .tm-ach-total {
    display: flex;
    align-items: baseline;
    gap: 4px;
    flex: 1;
    min-width: 0;
  }
  .tm-ach-rank {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
    min-height: 44px;
    justify-content: center;
    padding: 4px 10px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: var(--fs-label);
    font-weight: 700;
    cursor: pointer;
  }
  .tm-ach-rank small {
    font-size: var(--fs-caption2);
    font-weight: 600;
  }
  .tm-ach-cats {
    display: grid;
    gap: 6px;
  }
  .tm-ach-cats button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    min-height: 48px;
    padding: 6px 4px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: var(--fs-body2);
    font-weight: 700;
    cursor: pointer;
  }
  .tm-ach-cats button small {
    font-size: var(--fs-caption);
    color: var(--muted);
  }
  .tm-ach-cats button[aria-selected='true'] {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
  .tm-ach-cats button[aria-selected='true'] small {
    color: var(--accent-text);
  }
  .tm-ach-txt {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1;
    min-width: 0;
  }
  .tm-ach-new {
    margin-left: 6px;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--bad);
    color: #fff;
    font-style: normal;
    font-size: var(--fs-caption2);
    font-weight: 800;
    letter-spacing: 0.04em;
    vertical-align: 1px;
  }
  .tm-ach-txt small {
    color: var(--muted);
    font-size: var(--fs-caption);
  }
  .tm-ach-txt .tm-ach-missing,
  .tm-ach-txt .tm-ach-reward,
  .tm-ach-txt .tm-ach-desc {
    font-size: var(--fs-caption2);
  }
  .tm-ach-txt .tm-ach-reward {
    color: var(--accent-text);
  }
  .tm-pts {
    flex: none;
    font-family: var(--display);
    font-size: var(--fs-label);
    font-weight: 700;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .tm-pts.got,
  .tm-near .tm-pts {
    color: var(--accent-text);
  }
  .tm-ach-total b {
    font-family: var(--display);
    font-size: 2rem;
    line-height: 1;
    color: var(--accent-text);
  }
  .tm-bar {
    display: block;
    height: 8px;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    overflow: hidden;
  }
  .tm-bar.sm {
    grid-column: 1 / -1;
    height: 6px;
    background: var(--line);
  }
  .tm-bar > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--accent);
  }
  .tm-near ul {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .tm-near li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 6px 10px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
  .tm-near-txt {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1;
    min-width: 0;
  }
  .tm-season {
    flex: none;
    max-width: 50%;
  }
  .tm-ach {
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }
  .tm-ach summary {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 8px 12px;
    cursor: pointer;
  }
  .tm-ach-stage {
    flex: none;
    padding: 2px 6px;
    border-radius: var(--radius-xs);
    font-size: var(--fs-caption2);
    font-weight: 700;
    background: var(--surface-2);
    color: var(--accent-text);
  }
  .tm-ach summary b {
    flex: 1;
    min-width: 0;
  }
  .tm-ach-count {
    flex: none;
    font-family: var(--display);
    font-weight: 700;
    color: var(--accent-text);
  }
  .tm-ach ul {
    list-style: none;
    margin: 0;
    padding: 0 12px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .tm-ach li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
  .tm-ach li.done .tm-ach-txt small {
    color: var(--accent-text);
    font-weight: 700;
  }
  .tm-ach-locked {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 8px 12px;
    border-style: dashed;
    background: var(--surface-2);
    color: var(--muted);
  }
  .tm-ach-locked b {
    flex: 1;
  }
  .tm-ach-soon {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
    padding: 12px;
  }
  .tm-ach-soon b {
    color: var(--ink);
  }
</style>
