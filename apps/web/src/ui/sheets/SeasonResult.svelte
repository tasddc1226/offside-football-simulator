<script lang="ts">
  import { tn } from '@offside/game/i18n/names';
  import { visibleSeasonNotes } from '@offside/app-core/potential-view';
  import type { SheetView } from '@offside/app-core/sheets';
  import TrophyEmblem from '../TrophyEmblem.svelte';
  import { careerMomentText as CM } from '@offside/app-core/i18n/ko/careerMoment';
  import NewTitles from '../titles/NewTitles.svelte';
  import EraCard from '../era/EraCard.svelte';
  import { sheetPlayText as L } from '@offside/app-core/i18n/ko/sheetPlay';
  import { sheetCoreText } from '@offside/app-core/i18n/ko/sheetCore';
  let { v }: { v: Extract<SheetView, { kind: 'season' }> } = $props();
  const notes = $derived(visibleSeasonNotes(v.notes, v.rescoutEnd));
</script>

<div class="eyebrow">{v.eyebrow}</div>
<h2>{v.title}</h2>
{#if v.ch.length}
  <div class="row" style="gap:4px">
    {#each v.ch as c, i (i)}<span class="badge-ch pop" style="--d:{120 + i * 90}ms">CH · {c}</span>{/each}
  </div>
{/if}
<div class="stats" style="grid-template-columns:repeat(4,1fr)" data-coach="season">
  <div><b>{v.stats.apps}</b><span>{sheetCoreText.tallyApps}</span></div>
  <div><b>{v.stats.goals}</b><span>{sheetCoreText.tallyGoals}</span></div>
  <div><b>{v.stats.col}</b><span>{v.stats.colLabel}</span></div>
  <div><b>{v.stats.rating}</b><span>{sheetCoreText.tallyRating}</span></div>
</div>
{#if v.trophyHonors?.length}
  <section class="season-trophies" aria-label={CM.trophies} data-season-trophies>
    {#each v.trophyHonors as trophy, i (i)}
      <div class="season-trophy"><span class="trophy-reveal"><TrophyEmblem art={trophy.art} comp={trophy.comp} medal={trophy.medal} size={48} still /></span><b>{trophy.name}</b></div>
    {/each}
  </section>
{/if}
{#if v.honors.length}
  <div class="stack">{#each v.honors as t, i (i)}<p class="hl"><b>{t}</b></p>{/each}</div>
{:else if !v.trophyHonors?.length}
  <p class="muted">{L.noHonors}</p>
{/if}
{#if v.promo}
  <div class="story-end promo-card pop" style="--d:160ms" data-promo>
    <div class="eyebrow">Promotion</div>
    <b>{L.promoTitle}</b>
    <p class="muted fs-sm">{L.promoBodyWeb({ club: v.promo.club })}</p>
    <p class="muted fs-xs">{L.promoDownWeb({ club: v.promo.down })}</p>
  </div>
{/if}
{#if v.era}<EraCard v={v.era} />{/if}
{#if v.comps.length}
  <div>
    <div class="eyebrow" style="margin-bottom:6px">{L.comps}</div>
    {#each v.comps as c, i (i)}<p class="muted">{c}</p>{/each}
    <!-- T-11-261 대륙 대회 녹아웃 경로(상대·결과) -->
    {#each v.compPaths ?? [] as p (p.key)}<p class="muted fs-sm" data-comp-path={p.key}>{p.name} · {p.line}</p>{/each}
  </div>
{/if}
{#if v.tours.length}
  <div>
    <div class="eyebrow" style="margin-bottom:6px">{L.tours}</div>
    {#each v.tours as x, i (i)}
      <div class="stack" style="gap:2px">
        <p><b>{x.name}</b> · {x.stage}{#if x.note}<span class="muted" style="margin-left:.25em">({x.note})</span>{/if}</p>
        {#each x.lines as l, j (j)}<div class="muted fs-xs">{l}</div>{/each}
      </div>
    {/each}
  </div>
{/if}
{#if v.gala.length}
  <div>
    <div class="eyebrow" style="margin-bottom:6px">{L.gala}</div>
    {#each v.gala as g, i (i)}<p class="hl"><b>{tn(g)}</b></p>{/each}
  </div>
{/if}
{#if v.miles.length}
  <div>
    <div class="eyebrow" style="margin-bottom:6px">{L.miles}</div>
    {#each v.miles as m, i (i)}<p>· {m}</p>{/each}
  </div>
{/if}
{#if v.legend}
  <div data-season-legend>
    <div class="eyebrow" style="margin-bottom:6px">{L.legendGain}</div>
    <p>{v.legend.line}</p>
    {#if v.legend.cross}<p class="hl" data-season-legend-cross><b>{v.legend.cross}</b></p>{/if}
  </div>
{/if}
<NewTitles titles={v.titles} pop />
{#if notes.length}<p class="muted">{notes.join(' · ')}</p>{/if}
{#if v.scoutHint}
  <div>
    <div class="eyebrow" style="margin-bottom:6px">{L.scoutHint}</div>
    <p>“{v.scoutHint}”</p>
    {#if v.seasonTrend}<p class="muted fs-sm" data-season-trend>{v.seasonTrend}</p>{/if}
    {@render growthDir()}
  </div>
{:else if v.seasonTrend || v.growthDir}
  {#if v.seasonTrend}<p class="muted fs-sm" data-season-trend>{v.seasonTrend}</p>{/if}
  {@render growthDir()}
{/if}
{#snippet growthDir()}
  <!-- T-11-379 성장 방향 한 줄(지연 청크). -->
  {#if v.growthDir}{#await import('../GrowthDir.svelte') then M}<M.default info={v.growthDir} cls="muted fs-sm" title={false} />{/await}{/if}
{/snippet}
<div>
  <div class="eyebrow" style="margin-bottom:6px">{L.fans}</div>
  <div class="fan-feed">
    {#each v.fans as f, i (i)}<div class="fan-line in" style="--d:{200 + i * 110}ms"><span class="fan-heart" aria-hidden="true">💗</span>{f}</div>{/each}
  </div>
</div>
<p class="muted">{L.ageWeb({ age: v.age })}</p>

<style>
  .season-trophies { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr)); gap: 10px; margin: 14px 0; }
  .season-trophy { display: flex; align-items: center; gap: 10px; padding: 12px; border: 1px solid transparent; border-radius: var(--radius-md); background: var(--surface-2); color: var(--accent-text); min-width: 0; }
  .season-trophy b { font-size: var(--fs-body2); overflow-wrap: anywhere; }
  .trophy-reveal { display: flex; flex-shrink: 0; color: var(--accent); animation: trophy-lift 480ms ease-out both; }
  @keyframes trophy-lift { from { transform: translateY(10px) scale(.86); } to { transform: translateY(0) scale(1); } }
  @media (prefers-reduced-motion: reduce) { .trophy-reveal { animation: none; } }
  :global(.no-motion) .trophy-reveal { animation: none; }
</style>
