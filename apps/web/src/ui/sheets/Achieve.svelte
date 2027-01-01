<script lang="ts">
  // T-11-034 업적 달성 알림 본문 — 등급 엠블럼(올랐으면 크게, 이전 → 지금), 새 업적과 얻은 점수, 지금 점수·다음 등급까지.
  import type { SheetView } from '@offside/app-core/sheets';
  import { num as n } from '@offside/app-core/teamText';
  import GradeEmblem from '../team/GradeEmblem.svelte';
  import { sheetAchieveText as L } from '@offside/app-core/i18n/ko/sheetAchieve';

  let { v }: { v: Extract<SheetView, { kind: 'achieve' }> } = $props();
</script>

{#if v.eyebrow}<div class="eyebrow">{v.eyebrow}</div>{/if}
<div class="ach-up" class:grade={!!v.from} data-ach-sheet>
  <span class="ach-up-emblem"><GradeEmblem id={v.grade.id} size={v.from ? 96 : 64} /></span>
  <h2>{v.title}</h2>
  {#if v.from}
    <p class="ach-up-from" aria-label={L.fromTo({ from: v.from.name, to: v.grade.name })}>
      <GradeEmblem id={v.from.id} size={20} />{v.from.name}<span aria-hidden="true">→</span><GradeEmblem id={v.grade.id} size={20} /><b>{v.grade.name}</b>
    </p>
  {/if}
</div>
<ul class="ach-up-list">
  {#each v.items as it, i (i)}
    <li><span>{it.label}</span><b class="num">+{n(it.gained)}</b></li>
  {/each}
  {#if v.more > 0}<li class="muted"><span>{L.more({ n: v.more })}</span></li>{/if}
</ul>
{#if v.reward}<p class="ach-up-reward" data-ach-reward>{v.reward}</p>{/if}
<p class="muted fs-sm ach-up-sum">
  <b class="num">{L.gainedPts({ n: n(v.gained) })}</b> · {L.nowPts({ n: n(v.score) })}{v.next ? ` · ${v.next}` : ''}
</p>

<style>
  .ach-up {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    text-align: center;
    margin: 4px 0 10px;
  }
  .ach-up h2 {
    margin: 0;
  }
  .ach-up-emblem {
    display: block;
    animation: ach-pop 0.5s cubic-bezier(0.2, 1.4, 0.4, 1) both;
  }
  .ach-up.grade .ach-up-emblem {
    filter: drop-shadow(0 6px 16px color-mix(in srgb, var(--accent) 35%, transparent));
  }
  @keyframes ach-pop {
    from {
      transform: scale(0.6);
      opacity: 0;
    }
  }
  .ach-up-from {
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 0;
    font-size: var(--fs-body2);
    color: var(--muted);
  }
  .ach-up-from span {
    margin: 0 4px;
  }
  .ach-up-from b {
    color: var(--ink);
  }
  .ach-up-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .ach-up-list li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 12px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: var(--fs-body2);
  }
  .ach-up-reward {
    margin: 10px 0 0;
    padding: 8px 12px;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent-text);
    font-size: 0.875rem;
    font-weight: 700;
    text-align: center;
  }
  .ach-up-sum {
    margin: 8px 0 0;
    text-align: center;
  }
  @media (prefers-reduced-motion: reduce) {
    .ach-up-emblem {
      animation: none;
    }
  }
</style>
