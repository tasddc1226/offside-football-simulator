<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860 길드 만들기. 자격(로그인 · 이번 시즌 팀 · 끝낸 커리어 3개 · 길드 없음 · 쿨다운 아님)은 내 상태 응답의 createBlock으로 안다.
  import { toast } from '../helpers.js';
  import GuildForm, { type GuildFormValue } from './GuildForm.svelte';
  import { createGuild, type GuildMeResponse } from '@offside/app-core/api/guild';
  import { guildCreateBlockText, guildDefaultEmblem } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { GUILD_LANGS, type GuildLang } from '@offside/contracts/guild';
  import { getLocale } from '@offside/contracts/i18n';

  let { me, onchange }: { me: GuildMeResponse; onchange: () => void } = $props();
  const block = $derived(guildCreateBlockText(me.createBlock, me.cooldownUntil));
  const locale = getLocale();
  const start: GuildFormValue = {
    name: '',
    intro: '',
    lang: (GUILD_LANGS as readonly string[]).includes(locale) ? (locale as GuildLang) : 'ko',
    joinMode: 'open',
    welcomeNew: true,
    emblem: guildDefaultEmblem(''),
  };
  async function create(v: GuildFormValue) {
    const r = await createGuild(v);
    if (!r.ok) return toast(r.error.message);
    trackFunnel({ kind: 'guild', action: 'create' });
    toast(L.created);
    onchange();
  }
</script>

<section class="card stack" data-guild-create>
  <h2 class="fs-body">{L.createTitle}</h2>
  {#if block}
    <p class="muted fs-sm" data-guild-create-block={me.createBlock}>{block}</p>
  {:else}
    <GuildForm value={start} submit={L.create} create onsubmit={create} />
  {/if}
</section>

<style>
  h2 {margin:0;}
</style>
