<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860 길드 찾기: 목록(첫 페이지는 서버 엣지 캐시) · 이름 앞부분 검색 · 언어 · 신규 환영 필터 · 초대 코드 가입 · 내 가입 신청.
  // 목록은 이 탭을 열 때와 필터를 바꿀 때만 부른다(같은 조건은 메모 1분).
  import { onMount } from 'svelte';
  import LoadState from '../LoadState.svelte';
  import TeamLogo from '../team/TeamLogo.svelte';
  import { toast } from '../helpers.js';
  import {
    cancelGuildApplication,
    fetchGuilds,
    joinGuild,
    joinGuildByCode,
    reportGuild,
    type GuildCard,
    type GuildMeResponse,
  } from '@offside/app-core/api/guild';
  import { guildModeLabel, guildName } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { kstDateTime } from '@offside/app-core/boardText';
  import { GUILD_LANGS, GUILD_QUERY_MAX, type GuildLang } from '@offside/contracts/guild';
  import { LOCALE_NAMES, getLocale } from '@offside/contracts/i18n';

  let { me, onchange }: { me: GuildMeResponse; onchange: () => void } = $props();

  const mine = getLocale();
  let lang = $state<GuildLang | ''>((GUILD_LANGS as readonly string[]).includes(mine) ? (mine as GuildLang) : '');
  let q = $state('');
  let welcome = $state(false);
  let items = $state<GuildCard[]>([]);
  let more = $state(false);
  let page = $state(0);
  let status = $state<'loading' | 'ready' | 'error'>('loading');
  let busy = $state(false);
  let code = $state('');

  let seq = 0;
  let loadingMore = $state(false);
  async function load(next = 0) {
    // 필터를 빨리 바꾸면 늦게 온 옛 조건 응답은 버린다. 더 보기는 한 번에 하나만.
    if (next > 0 && loadingMore) return;
    const mySeq = next === 0 ? ++seq : seq;
    if (next === 0) status = 'loading';
    else loadingMore = true;
    const r = await fetchGuilds({ lang: lang || undefined, q, welcome, page: next });
    if (next > 0) loadingMore = false;
    if (mySeq !== seq) return;
    if (!r.ok) {
      if (next === 0) status = 'error';
      else toast(r.error.message);
      return;
    }
    const seen = new Set(next === 0 ? [] : items.map((g) => g.id));
    items = [...(next === 0 ? [] : items), ...r.data.items.filter((g) => !seen.has(g.id))];
    more = r.data.more;
    page = next;
    status = 'ready';
  }
  onMount(() => void load());

  const applied = (id: string) => me.applications.some((a) => a.guildId === id);
  async function act<T>(p: Promise<{ ok: true; data: T } | { ok: false; error: { message: string } }>, done: string | ((d: T) => string)) {
    busy = true;
    const r = await p;
    busy = false;
    if (!r.ok) return toast(r.error.message), false;
    toast(typeof done === 'function' ? done(r.data) : done);
    onchange();
    return true;
  }
  const join = (g: GuildCard) =>
    act(joinGuild(g.id), (d) => (d.state === 'joined' ? joined() : L.appliedToast));
  function joined() {
    trackFunnel({ kind: 'guild', action: 'join' });
    return L.joined;
  }
  const byCode = () => code.trim() && act(joinGuildByCode(code.trim()), joined);
  const cancel = (id: string) => act(cancelGuildApplication(id), L.canceled);
  async function report(g: GuildCard) {
    if (!confirm(L.reportConfirm)) return;
    busy = true;
    const r = await reportGuild(g.id);
    busy = false;
    toast(r.ok ? L.reported : r.error.message);
  }
</script>

{#if me.cooldownUntil}
  <p class="muted fs-sm" data-guild-cooldown>{L.cooldown({ at: kstDateTime(me.cooldownUntil) })}</p>
{/if}

{#if me.applications.length}
  <section class="card stack guild-apps" data-guild-apps>
    <h2 class="fs-body">{L.myApps}</h2>
    {#each me.applications as a (a.guildId)}
      <div class="row guild-row" data-guild-app={a.guildId}>
        <TeamLogo logo={a.emblem} name={a.name ?? L.hiddenName} size={32} decorative />
        <span class="guild-grow">{a.name ?? L.hiddenName}</span>
        <button class="btn btn-sm" data-act="guild-cancel-app" disabled={busy} onclick={() => void cancel(a.guildId)}>{L.cancelApp}</button>
      </div>
    {/each}
  </section>
{/if}

<section class="card stack" data-guild-find>
  <form class="row guild-search" onsubmit={(e) => (e.preventDefault(), void load())}>
    <input type="search" class="guild-grow" placeholder={L.searchPh} aria-label={L.searchAria} maxlength={GUILD_QUERY_MAX} bind:value={q} enterkeyhint="search" data-guild-q />
    <button class="btn" data-act="guild-search">{L.search}</button>
  </form>
  <div class="row guild-filters">
    <label class="fs-sm">{L.langLabel}
      <select bind:value={lang} onchange={() => void load()} data-guild-lang>
        <option value="">{L.langAll}</option>
        {#each GUILD_LANGS as l (l)}<option value={l} lang={l}>{LOCALE_NAMES[l]}</option>{/each}
      </select>
    </label>
    <label class="fs-sm"><input type="checkbox" bind:checked={welcome} onchange={() => void load()} data-guild-welcome /> {L.welcomeOnly}</label>
  </div>

  <LoadState {status} failText={L.loadFail} retry={() => void load()} rows={4}>
    {#if !items.length}
      <p class="muted fs-sm" data-guild-empty>{L.empty}</p>
    {:else}
      <ul class="guild-list" data-guild-list>
        {#each items as g (g.id)}
          <li class="guild-card" data-guild-card={g.id}>
            <TeamLogo logo={g.emblem} name={guildName(g)} size={44} decorative />
            <div class="guild-grow stack guild-card-body">
              <b>{guildName(g)}{#if g.welcomeNew}<span class="pill good guild-pill">{L.welcomeTag}</span>{/if}</b>
              {#if g.intro}<span class="fs-sm">{g.intro}</span>{/if}
              <span class="muted fs-xs">{L.members({ n: g.members, max: g.max })} · {L.active({ n: g.active })} · {guildModeLabel(g.joinMode)} · {LOCALE_NAMES[g.lang]}</span>
            </div>
            <div class="stack guild-card-act">
              {#if applied(g.id)}
                <span class="pill">{L.applied}</span>
              {:else if g.joinMode !== 'invite'}
                <button class="btn btn-sm btn-primary" data-act="guild-join" disabled={busy || g.members >= g.max || !!me.cooldownUntil} onclick={() => void join(g)}>
                  {g.members >= g.max ? L.full : g.joinMode === 'open' ? L.join : L.apply}
                </button>
              {/if}
              <button class="icon-btn fs-xs" data-act="guild-report" disabled={busy} onclick={() => void report(g)}>{L.report}</button>
            </div>
          </li>
        {/each}
      </ul>
      {#if more}<button class="btn btn-block" data-act="guild-more" disabled={loadingMore} onclick={() => void load(page + 1)}>{L.more}</button>{/if}
    {/if}
  </LoadState>
</section>

<section class="card stack" data-guild-code>
  <h2 class="fs-body">{L.codeTitle}</h2>
  <form class="row guild-search" onsubmit={(e) => (e.preventDefault(), void byCode())}>
    <input class="guild-grow num" placeholder={L.codePh} aria-label={L.codeTitle} maxlength="12" autocapitalize="characters" autocomplete="off" bind:value={code} data-guild-code-input />
    <button class="btn" data-act="guild-code-join" disabled={busy || !code.trim() || !!me.cooldownUntil}>{L.codeJoin}</button>
  </form>
</section>

<style>
  .guild-row,.guild-search,.guild-filters {gap:8px;align-items:center;}
  .guild-filters {flex-wrap:wrap;gap:12px;}
  .guild-grow {flex:1;min-width:0;}
  .guild-list {list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px;}
  .guild-card {display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line);}
  .guild-card:first-child {border-top:0;}
  .guild-card-body {gap:2px;}
  .guild-card-act {gap:4px;align-items:flex-end;}
  .guild-pill {margin-left:6px;vertical-align:middle;}
  h2 {margin:0;}
</style>
