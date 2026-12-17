<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860 길드 찾기: 목록(첫 페이지는 서버 엣지 캐시) · 이름 앞부분 검색 · 언어 · 신규 환영 필터 · 초대 코드 가입 · 내 가입 신청.
  // 목록은 이 탭을 열 때와 필터를 바꿀 때만 부른다(같은 조건은 메모 1분).
  import { onMount } from 'svelte';
  import LoadState from '../LoadState.svelte';
  import TeamLogo from '../team/TeamLogo.svelte';
  import PopSheet from '../PopSheet.svelte';
  import MoreIcon from './MoreIcon.svelte';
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
  import { takeGuildWelcomeNext } from '@offside/app-core/guildPromo';
  import { guildDateTime, guildLevelTag, guildModeLabel, guildName } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { GUILD_LANGS, GUILD_MAX_MEMBERS, GUILD_QUERY_MAX, type GuildLang } from '@offside/contracts/guild';
  import { LOCALE_NAMES, getLocale } from '@offside/contracts/i18n';

  let { me, onchange, oncreate }: { me: GuildMeResponse; onchange: () => void; oncreate: () => void } = $props();

  const mine = getLocale();
  let lang = $state<GuildLang | ''>((GUILD_LANGS as readonly string[]).includes(mine) ? (mine as GuildLang) : '');
  let q = $state('');
  // T-11-950 홈 신규 환영 추천 카드로 들어오면 '신규 환영만'을 켠 채 시작한다.
  let welcome = $state(takeGuildWelcomeNext());
  let items = $state<GuildCard[]>([]);
  let more = $state(false);
  let page = $state(0);
  let status = $state<'loading' | 'ready' | 'error'>('loading');
  let busy = $state(false);
  let code = $state('');
  let menu = $state<GuildCard | null>(null);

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

  // T-11-891 이미 길드에 있으면(내 길드 화면의 '다른 길드 보기') 목록 · 검색 · 필터만 보여 준다. 한 사람 한 길드라 가입 · 신청 ·
  // 초대 코드 · 만들기는 그리지 않는다(서버도 GUILD_JOINED로 막는다).
  const inGuild = $derived(!!me.guild);
  // T-11-892 로그인하지 않은 구단주도 목록 · 검색 · 필터는 본다(가이드 '길드 목록은 누구나 볼 수 있다'). 가입할 수 없는 상태(이미 길드에
  // 있거나 로그인하지 않음)에서는 가입 · 신청 · 초대 코드 · 만들기를 그리지 않는다. 로그인 안내는 Guild.svelte가 위에 둔다.
  const locked = $derived(inGuild || !me.owner);
  // 신청한 뒤 길드가 바로 가입으로 바뀌었으면 '신청함' 대신 가입 버튼을 보인다(T-11-972).
  const applied = (g: GuildCard) => g.joinMode !== 'open' && me.applications.some((a) => a.guildId === g.id);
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
    menu = null;
    toast(r.ok ? L.reported : r.error.message);
  }
  function allLangs() {
    lang = '';
    void load();
  }
</script>

{#if inGuild}
  <p class="muted fs-sm guild-intro" data-guild-browse-note>{L.browseNote}</p>
{:else}
  <p class="muted fs-sm guild-intro" data-guild-intro-line>{L.findIntro({ max: GUILD_MAX_MEMBERS })} {L.leagueSoon}</p>
{/if}

{#if !locked && me.cooldownUntil}
  <p class="muted fs-sm" data-guild-cooldown>{L.cooldown({ at: guildDateTime(me.cooldownUntil) })}</p>
{/if}

{#if !locked && me.applications.length}
  <section class="card stack guild-apps" data-guild-apps>
    <h2 class="guild-h">{L.myApps}</h2>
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
    <label class="field guild-lang"><span class="lbl">{L.langLabel}</span>
      <select bind:value={lang} onchange={() => void load()} data-guild-lang>
        <option value="">{L.langAll}</option>
        {#each GUILD_LANGS as l (l)}<option value={l} lang={l}>{LOCALE_NAMES[l]}</option>{/each}
      </select>
    </label>
    <label class="fs-sm guild-check"><input type="checkbox" bind:checked={welcome} onchange={() => void load()} data-guild-welcome /> {L.welcomeOnly}</label>
  </div>

  <LoadState {status} failText={L.loadFail} retry={() => void load()} rows={4}>
    {#if !items.length}
      <div class="stack guild-empty" data-guild-empty>
        <p class="muted fs-sm">{L.empty}</p>
        <div class="row guild-empty-acts">
          {#if lang || welcome || q}<button class="btn" data-act="guild-all-langs" onclick={() => ((welcome = false), (q = ''), allLangs())}>{L.emptyAllLangs}</button>{/if}
          {#if !locked}<button class="btn btn-primary" data-act="guild-empty-create" onclick={oncreate}>{L.createTitle}</button>{/if}
        </div>
      </div>
    {:else}
      <ul class="guild-list" data-guild-list>
        {#each items as g (g.id)}
          {@const lv = guildLevelTag(g)}
          <!-- T-11-929 레벨(lv)은 서버가 실을 때만(밸런스 guildLevel). -->
          <li class="guild-card" data-guild-card={g.id}>
            <div class="row guild-card-top">
              <TeamLogo logo={g.emblem} name={guildName(g)} size={44} decorative />
              <div class="guild-grow stack guild-card-body">
                <b class="guild-card-name">{guildName(g)}{#if lv}<span class="pill guild-lv" data-guild-level>{lv}</span>{/if}</b>
                <span class="muted fs-xs">{L.members({ n: g.members, max: g.max })} · {L.active({ n: g.active })} · {LOCALE_NAMES[g.lang]}</span>
              </div>
              <!-- 내 길드는 목록에서 신고하지 않는다(메뉴가 신고뿐이다). 신고는 로그인한 구단주만 한다(T-11-892). -->
              {#if g.id !== me.guild?.id && me.owner}<button class="icon-btn guild-more" aria-haspopup="dialog" aria-label={L.cardMenu({ name: guildName(g) })} data-act="guild-card-menu" onclick={() => (menu = g)}><MoreIcon /></button>{/if}
            </div>
            {#if g.intro}<p class="fs-sm guild-card-intro">{g.intro}</p>{/if}
            <div class="row guild-card-act">
              <span class="muted fs-xs guild-grow">{guildModeLabel(g.joinMode)} {#if g.welcomeNew}· <span class="guild-welcome">{L.welcomeTag}</span>{/if}</span>
              {#if locked}
                <!-- 가입한 상태에서는 가입 · 신청 버튼이 없다. 내 길드만 표시한다. -->
                {#if g.id === me.guild?.id}<span class="pill good" data-guild-mine>{L.myGuildTag}</span>{/if}
              {:else if applied(g)}
                <span class="pill">{L.applied}</span>
              {:else if g.joinMode !== 'invite'}
                <button class="btn btn-sm btn-primary" data-act="guild-join" disabled={busy || g.members >= g.max || !!me.cooldownUntil} onclick={() => void join(g)}>
                  {g.members >= g.max ? L.full : g.joinMode === 'open' ? L.join : L.apply}
                </button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
      {#if more}<button class="btn btn-block" data-act="guild-more" disabled={loadingMore} onclick={() => void load(page + 1)}>{L.more}</button>{/if}
    {/if}
  </LoadState>
</section>

{#if !locked}
<section class="card stack" data-guild-code>
  <h2 class="guild-h">{L.codeTitle}</h2>
  <form class="row guild-search" onsubmit={(e) => (e.preventDefault(), void byCode())}>
    <input type="text" class="guild-grow num" placeholder={L.codePh} aria-label={L.codeTitle} maxlength="12" autocapitalize="characters" autocomplete="off" spellcheck="false" enterkeyhint="go" bind:value={code} data-guild-code-input />
    <button class="btn" data-act="guild-code-join" disabled={busy || !code.trim() || !!me.cooldownUntil}>{L.codeJoin}</button>
  </form>
</section>
{/if}

{#if menu}
  {@const g = menu}
  <PopSheet label={L.cardMenu({ name: guildName(g) })} onclose={() => (menu = null)}>
    <div class="stack" style="gap:8px" data-guild-card-sheet>
      <b>{guildName(g)}</b>
      <button class="btn btn-danger" data-act="guild-report" disabled={busy} onclick={() => void report(g)}>{L.reportGuild}</button>
      <button class="btn" onclick={() => (menu = null)}>{L.cancel}</button>
    </div>
  </PopSheet>
{/if}

<style>
  .guild-intro {margin:0 4px;}
  .guild-row,.guild-search {gap:8px;align-items:center;}
  .guild-filters {flex-wrap:wrap;gap:8px 16px;align-items:flex-end;}
  .guild-lang {min-width:140px;}
  .guild-check {display:flex;gap:8px;align-items:center;min-height:44px;}
  .guild-grow {flex:1;min-width:0;}
  .guild-empty {gap:10px;align-items:flex-start;}
  .guild-empty-acts {gap:8px;flex-wrap:wrap;}
  .guild-list {list-style:none;margin:0;padding:0;display:flex;flex-direction:column;}
  .guild-card {display:flex;flex-direction:column;gap:6px;padding:12px 0;border-top:1px solid var(--line);}
  .guild-card:first-child {border-top:0;padding-top:0;}
  .guild-card-top {gap:10px;align-items:center;}
  .guild-card-body {gap:2px;}
  .guild-card-name {overflow-wrap:anywhere;}
  .guild-lv {margin-left:6px;font-size:var(--fs-caption);vertical-align:middle;}
  .guild-card-intro {margin:0;overflow-wrap:anywhere;}
  .guild-card-act {gap:8px;align-items:center;}
  .guild-welcome {color:var(--good);font-weight:600;}
  .guild-more {flex:none;width:44px;padding:0;display:grid;place-items:center;}
  .guild-h {margin:0;font-size:var(--fs-body1);font-weight:700;}
</style>
