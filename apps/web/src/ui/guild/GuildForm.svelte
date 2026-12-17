<script lang="ts" module>
  import type { GuildEmblem as Emblem, GuildJoinMode as Mode, GuildLang as Lang } from '@offside/contracts/guild';
  export type GuildFormValue = { name: string; intro: string; lang: Lang; joinMode: Mode; welcomeNew: boolean; emblem: Emblem };
</script>

<script lang="ts">
  // T-11-860 길드 정보 입력(만들기 · 관리 공용). 엠블럼은 업로드 없이 구단 로고 프리셋(모양 · 색 · 무늬 · 글자)을 시트에서 조합한다.
  import { untrack } from 'svelte';
  import TeamLogo from '../team/TeamLogo.svelte';
  import LogoPresetPicker from '../team/LogoPresetPicker.svelte';
  import PopSheet from '../PopSheet.svelte';
  import { GUILD_INTRO_MAX, GUILD_JOIN_MODES, GUILD_LANGS, GUILD_NAME_MAX } from '@offside/contracts/guild';
  import { LOCALE_NAMES } from '@offside/contracts/i18n';
  import { guildDefaultEmblem, guildModeLabel } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';

  let { value, submit, nameLocked = null, create = false, onsubmit }: {
    value: GuildFormValue;
    /** 새로 만들 때만 엠블럼 글자가 이름을 따라간다(관리 화면에선 가려진 이름이어도 그대로 둔다). */
    create?: boolean;
    submit: string;
    /** 이름 · 엠블럼을 아직 못 바꾸면 그 안내 문장(소개 · 언어 · 가입 방식은 그대로 바꾼다). */
    nameLocked?: string | null;
    onsubmit: (v: GuildFormValue) => Promise<unknown>;
  } = $props();

  let draft = $state<GuildFormValue>(untrack(() => ({ ...value, emblem: { ...value.emblem } })));
  let busy = $state(false);
  let emblemTouched = $state(false);
  // 엠블럼은 폼을 짧게 두려고 '엠블럼 바꾸기' 시트에서 고른다(구단 로고 편집과 같은 고르기 칸).
  let emblemOpen = $state(false);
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
    <TeamLogo logo={draft.emblem} name={draft.name || L.title} size={56} />
    <div class="stack guild-preview-body">
      <b>{draft.name || L.title}</b>
      <button type="button" class="btn btn-sm" aria-haspopup="dialog" data-act="guild-emblem-open" disabled={!!nameLocked} onclick={() => (emblemOpen = true)}>{L.emblemChange}</button>
    </div>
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
  <label class="fs-sm guild-check"><input type="checkbox" bind:checked={draft.welcomeNew} data-guild-form-welcome /> {L.welcomeLabel}</label>
  <button class="btn btn-primary btn-block" data-act="guild-submit" disabled={busy || (!nameLocked && draft.name.trim().length < 2)}>{submit}</button>
</form>

{#if emblemOpen}
  <PopSheet label={L.emblemLabel} onclose={() => (emblemOpen = false)}>
    <div class="stack guild-emblem" data-guild-emblem-sheet>
      <div class="row guild-preview">
        <TeamLogo logo={draft.emblem} name={draft.name || L.title} size={64} />
        <b>{draft.name || L.title}</b>
      </div>
      <LogoPresetPicker logo={draft.emblem} name={draft.name || L.title} prefix="guild" colorLabel={L.colorLabel} onchange={(next) => (draft.emblem = { ...draft.emblem, shape: next.shape, pattern: next.pattern, bg: next.bg, fg: next.fg })} />
      <label class="field"><span class="lbl">{L.emblemText}</span>
        <input type="text" maxlength="3" bind:value={draft.emblem.text} oninput={() => (emblemTouched = true)} data-guild-emblem-text />
      </label>
      <button type="button" class="btn btn-primary btn-block" data-act="guild-emblem-done" onclick={() => (emblemOpen = false)}>{L.emblemDone}</button>
    </div>
  </PopSheet>
{/if}

<style>
  .guild-form {gap:10px;}
  .guild-preview {gap:12px;align-items:center;}
  .guild-preview-body {gap:6px;align-items:flex-start;min-width:0;}
  .guild-inline {gap:10px;flex-wrap:wrap;}
  .guild-inline .field {flex:1;min-width:120px;}
  .guild-check {display:flex;gap:8px;align-items:center;min-height:44px;}
  .guild-emblem {gap:14px;}
</style>
