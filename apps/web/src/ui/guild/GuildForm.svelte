<script lang="ts" module>
  import type { GuildEmblem as Emblem, GuildJoinMode as Mode, GuildLang as Lang } from '@offside/contracts/guild';
  export type GuildFormValue = { name: string; intro: string; lang: Lang; joinMode: Mode; welcomeNew: boolean; emblem: Emblem };
</script>

<script lang="ts">
  // T-11-860 길드 정보 입력(만들기 · 관리 공용). 엠블럼은 업로드 없이 구단 로고 프리셋(모양 · 색 · 무늬 · 글자)을 조합한다.
  import { untrack } from 'svelte';
  import TeamLogo from '../team/TeamLogo.svelte';
  import { TEAM_LOGO_COLORS, TEAM_LOGO_PATTERNS, TEAM_LOGO_SHAPES } from '@offside/contracts/team-logo';
  import { GUILD_INTRO_MAX, GUILD_JOIN_MODES, GUILD_LANGS, GUILD_NAME_MAX } from '@offside/contracts/guild';
  import { LOCALE_NAMES } from '@offside/contracts/i18n';
  import { guildDefaultEmblem, guildModeLabel } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { teamHomeText as T } from '@offside/app-core/i18n/ko/teamHome';

  let { value, submit, nameLocked = null, create = false, onsubmit }: {
    value: GuildFormValue;
    /** 새로 만들 때만 엠블럼 글자가 이름을 따라간다(관리 화면에선 가려진 이름이어도 그대로 둔다). */
    create?: boolean;
    submit: string;
    /** 이름을 아직 못 바꾸면 그 안내 문장. */
    nameLocked?: string | null;
    onsubmit: (v: GuildFormValue) => Promise<unknown>;
  } = $props();

  let draft = $state<GuildFormValue>(untrack(() => ({ ...value, emblem: { ...value.emblem } })));
  let busy = $state(false);
  let emblemTouched = $state(false);
  const shapeLabel = (s: (typeof TEAM_LOGO_SHAPES)[number]) => ({ s: T.shapeS, p: T.shapeP, r: T.shapeR, b: T.shapeB })[s];
  const patternLabel = (p: (typeof TEAM_LOGO_PATTERNS)[number]) => ({ plain: T.patPlain, v: T.patV, sash: T.patSash, half: T.patHalf })[p];
  // 엠블럼 글자를 손대기 전에는 이름 앞 두 글자를 따라간다.
  $effect(() => {
    const name = draft.name;
    if (!emblemTouched && create) untrack(() => (draft.emblem.text = guildDefaultEmblem(name).text));
  });
  async function send(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    await onsubmit({ ...draft, name: draft.name.trim(), intro: draft.intro.trim(), emblem: { ...draft.emblem, text: draft.emblem.text.trim() || 'GD' } });
    busy = false;
  }
</script>

<form class="stack guild-form" onsubmit={send} data-guild-form>
  <div class="row guild-preview">
    <TeamLogo logo={draft.emblem} name={draft.name || L.title} size={64} />
    <b>{draft.name || L.title}</b>
  </div>
  <label class="field"><span class="lbl">{L.nameLabel}</span>
    <input type="text" required minlength="2" maxlength={GUILD_NAME_MAX} placeholder={L.namePh} bind:value={draft.name} disabled={!!nameLocked} data-guild-name />
  </label>
  {#if nameLocked}<p class="muted fs-xs">{nameLocked}</p>{/if}
  <label class="field"><span class="lbl">{L.introLabel}</span>
    <input type="text" maxlength={GUILD_INTRO_MAX} placeholder={L.introPh} bind:value={draft.intro} data-guild-intro />
  </label>
  <div class="row guild-inline">
    <label class="field"><span class="lbl">{L.langMain}</span>
      <select bind:value={draft.lang} data-guild-form-lang>
        {#each GUILD_LANGS as l (l)}<option value={l} lang={l}>{LOCALE_NAMES[l]}</option>{/each}
      </select>
    </label>
    <label class="field"><span class="lbl">{L.modeLabel}</span>
      <select bind:value={draft.joinMode} data-guild-form-mode>
        {#each GUILD_JOIN_MODES as m (m)}<option value={m}>{guildModeLabel(m)}</option>{/each}
      </select>
    </label>
  </div>
  <label class="fs-sm"><input type="checkbox" bind:checked={draft.welcomeNew} data-guild-form-welcome /> {L.welcomeLabel}</label>

  <fieldset class="stack guild-emblem">
    <legend class="lbl">{L.emblemLabel}</legend>
    <div class="row guild-opts" role="group" aria-label={L.shapeLabel}>
      {#each TEAM_LOGO_SHAPES as shape (shape)}
        <button type="button" class="guild-opt" aria-label={shapeLabel(shape)} aria-pressed={draft.emblem.shape === shape} data-guild-shape={shape} onclick={() => (draft.emblem.shape = shape)}><TeamLogo logo={{ ...draft.emblem, shape }} name={draft.name || L.title} size={36} decorative /></button>
      {/each}
    </div>
    <div class="row guild-opts" role="group" aria-label={L.colorLabel}>
      {#each TEAM_LOGO_COLORS as c (c.bg)}
        <button type="button" class="guild-opt guild-color" aria-label={c.name} aria-pressed={draft.emblem.bg === c.bg && draft.emblem.fg === c.fg} data-guild-color={c.bg} onclick={() => (draft.emblem = { ...draft.emblem, bg: c.bg, fg: c.fg })}><span style:background={c.bg} style:color={c.fg}>GD</span></button>
      {/each}
    </div>
    <div class="hof-sorts" role="group" aria-label={L.patternLabel}>
      {#each TEAM_LOGO_PATTERNS as p (p)}<button type="button" class="hof-sort" aria-pressed={draft.emblem.pattern === p} onclick={() => (draft.emblem.pattern = p)}>{patternLabel(p)}</button>{/each}
    </div>
    <label class="field"><span class="lbl">{L.emblemText}</span>
      <input type="text" maxlength="3" bind:value={draft.emblem.text} oninput={() => (emblemTouched = true)} data-guild-emblem-text />
    </label>
  </fieldset>
  <button class="btn btn-primary btn-block" data-act="guild-submit" disabled={busy || (!nameLocked && draft.name.trim().length < 2)}>{submit}</button>
</form>

<style>
  .guild-form {gap:10px;}
  .guild-preview {gap:12px;align-items:center;}
  .guild-inline {gap:10px;flex-wrap:wrap;}
  .guild-inline .field {flex:1;min-width:120px;}
  .guild-emblem {border:0;margin:0;padding:0;gap:8px;}
  .guild-opts {gap:6px;flex-wrap:wrap;}
  .guild-opt {padding:3px;border:2px solid transparent;border-radius:var(--radius-sm);background:none;cursor:pointer;}
  .guild-opt[aria-pressed='true'] {border-color:var(--pitch);}
  .guild-color span {display:grid;place-items:center;width:34px;height:34px;border-radius:50%;font-size:11px;font-weight:700;}
</style>
