<script lang="ts">
  // T-11-860 기본 엠블럼 고르기(모양 · 색 · 무늬) — 구단 로고 편집(TeamLogoEditor)과 길드 엠블럼(GuildForm)이 같이 쓴다.
  // 글자 · 직접 고른 색처럼 쓰는 곳마다 다른 칸은 부르는 쪽에 둔다. data 속성 이름은 prefix로 나눈다(logo · guild).
  import { TEAM_LOGO_COLORS, TEAM_LOGO_PATTERNS, TEAM_LOGO_SHAPES, type TeamLogo as Logo } from '@offside/contracts/team-logo';
  import TeamLogo from './TeamLogo.svelte';
  import { teamHomeText as L } from '@offside/app-core/i18n/ko/teamHome';

  let { logo, name, prefix = 'logo', colorLabel = L.colorLabel, onchange }: {
    logo: Logo;
    name: string;
    prefix?: 'logo' | 'guild';
    /** 색 칸 이름(구단은 '팀 색상', 길드 엠블럼은 '색'). */
    colorLabel?: string;
    onchange: (next: Logo) => void;
  } = $props();
  const shapeLabel = (shape: Logo['shape']) => ({ s: L.shapeS, p: L.shapeP, r: L.shapeR, b: L.shapeB })[shape];
  const patternLabel = (p: Logo['pattern']) => ({ plain: L.patPlain, v: L.patV, sash: L.patSash, half: L.patHalf })[p];
  const preset = $derived({ ...logo, img: undefined });
</script>

<div class="control"><span class="lbl">{L.shapeLabel}</span><div class="shapes" role="group" aria-label={L.shapesAria}>
  {#each TEAM_LOGO_SHAPES as shape (shape)}<button type="button" class:chosen={logo.shape === shape} aria-label={shapeLabel(shape)} aria-pressed={logo.shape === shape} {...{ [`data-${prefix}-shape`]: shape }} onclick={() => onchange({ ...logo, shape })}><TeamLogo logo={{ ...preset, shape }} {name} size={42} decorative /></button>{/each}
</div></div>
<div class="control"><span class="lbl">{colorLabel}</span><div class="colors" role="group" aria-label={colorLabel}>
  {#each TEAM_LOGO_COLORS as color, i (color.bg)}<button type="button" class:chosen={logo.bg === color.bg && logo.fg === color.fg} aria-label={L.logoColorName({ i })} aria-pressed={logo.bg === color.bg && logo.fg === color.fg} {...{ [`data-${prefix}-color`]: color.bg }} onclick={() => onchange({ ...logo, bg: color.bg, fg: color.fg })}><span style:background={color.bg} style:color={color.fg}>{logo.text.trim().slice(0, 2) || 'FC'}</span></button>{/each}
</div></div>
<div class="control"><span class="lbl">{L.patternLabel}</span><div class="patterns" role="group" aria-label={L.patternsAria}>
  {#each TEAM_LOGO_PATTERNS as pattern (pattern)}<button type="button" class:chosen={logo.pattern === pattern} aria-pressed={logo.pattern === pattern} {...{ [`data-${prefix}-pattern`]: pattern }} onclick={() => onchange({ ...logo, pattern })}>{patternLabel(pattern)}</button>{/each}
</div></div>

<style>
  .control {display:flex;flex-direction:column;gap:8px;}
  .lbl {font-size:12px;font-weight:600;color:var(--muted);}
  .shapes,.colors,.patterns {display:grid;grid-template-columns:repeat(4,1fr);gap:8px;}
  button {display:flex;align-items:center;justify-content:center;min-height:44px;border:1px solid transparent;border-radius:var(--radius-sm);background:var(--surface-2);color:var(--ink);font:inherit;font-size:13px;cursor:pointer;}
  .shapes button {min-height:56px;}
  button.chosen {border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent);font-weight:700;}
  .colors span {display:grid;place-items:center;width:30px;height:30px;border-radius:50%;font-family:var(--display);font-weight:700;font-size:13px;}
</style>
