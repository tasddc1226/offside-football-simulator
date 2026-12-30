<script lang="ts">
  import type { recapCover } from '@offside/app-core/seasonRecap';
  import { teamSeasonLabel } from '@offside/app-core/seasonName';
  import { cardAvatarSpec } from '@offside/game/avatar';
  import PixelAvatar from '../PixelAvatar.svelte';

  const { cover, season }: { cover: NonNullable<ReturnType<typeof recapCover>>; season: number } = $props();
</script>

<div class="cover" class:ensemble={cover.cards.length > 1} data-recap-cover>
  <div class="copy" class:paired={cover.cards.length === 1}>
    <strong>{teamSeasonLabel(season)} · {cover.label}</strong>
    <h2>{cover.title}</h2>
    <div class="metric"><b class="num">{cover.value}</b> {cover.unit}</div>
  </div>
  {#if cover.cards.length}
    <div class="lineup" aria-hidden="true">
      {#each cover.cards as card (card.careerId)}
        <div class="portrait"><PixelAvatar spec={cardAvatarSpec(card)} portrait="bust" /></div>
      {/each}
    </div>
  {/if}
  {#if cover.share}
    <div class="share">
      <div class="goal-strip"><div style:width={cover.share.ratio * 100 + '%'}></div></div>
      {cover.share.text}
    </div>
  {/if}
</div>

<style>
  .cover { position:relative; isolation:isolate;display:grid;grid-template-columns:100%; overflow:hidden; background:var(--pitch); color:var(--on-pitch); margin:-20px -20px 16px; }
  .cover::before,.cover::after {content:'';position:absolute;z-index:-1;border:1px solid var(--chalk);}
  .cover::before {width:180px;height:180px;right:-36px;top:12px;border-radius:50%;}
  .cover::after {right:54px;top:0;bottom:0;border-width:0 1px 0 0;}
  .copy {padding:18px 16px;min-height:158px;overflow-wrap:anywhere;}
  .copy.paired {width:56%;padding-right:0;}
  strong {font-size:var(--fs-label);color:var(--pitch-accent);}
  h2 {font-size:var(--fs-title1);line-height:1.18;letter-spacing:-.035em;margin:5px 0 16px;color:inherit;}
  .metric {display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;font-size:var(--fs-label);font-weight:700;}
  .metric b {font-size:clamp(2.4rem,12vw,3.6rem);line-height:1;font-weight:800;letter-spacing:-.03em;}
  .copy,.lineup {grid-area:1/1;}
  .lineup {align-self:end;justify-self:end;width:44%;max-width:172px;display:grid;place-items:end center;}
  .portrait {grid-area:1/1;width:100%;}
  .portrait :global(canvas) {display:block;width:100%;height:auto;transform:scaleX(-1);}
  .ensemble .copy {grid-area:1/1;width:100%;padding:16px 12px 10px;min-height:0;text-align:center;}
  .ensemble .metric {justify-content:center;}
  .ensemble h2 {margin-bottom:4px;}
  .ensemble .lineup {grid-area:2/1;justify-self:center;width:100%;max-width:368px;}
  .ensemble .portrait {width:38%;}
  .ensemble .portrait:first-child {z-index:1;}
  .ensemble .portrait:nth-child(2){transform:translate(-72%,6%) scale(.88);}
  .ensemble .portrait:nth-child(3){transform:translate(72%,6%) scale(.88);}
  .ensemble .portrait:nth-child(2) :global(canvas){transform:none;}
  .ensemble .portrait:first-child:nth-last-child(2) {transform:translateX(34%);}
  .ensemble .portrait:nth-child(2):last-child {transform:translateX(-34%);}
  .share {position:relative;background:var(--pitch-2);font-size:var(--fs-label);padding:10px 16px 12px;}
  .goal-strip {border-radius:var(--radius-pill);overflow:hidden;height:6px;background:var(--chalk);margin-bottom:7px;}
  .goal-strip div {height:100%;background:var(--pitch-accent);}
</style>
