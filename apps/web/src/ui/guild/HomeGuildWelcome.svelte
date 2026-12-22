<script lang="ts">
  // T-11-981 신규 환영 길드 카드 2차(밸런스 guildWelcome 2, 규칙은 app-core guildPromo.ts). 바로 가입할 수 있는 신규 환영 길드 한 곳을
  // 보이고 그 자리에서 가입시킨다. 대상 판정은 HomeGuildPromo가 하고, 여기서는 기기 노출 제한(하루 3번 · 닫으면 3일 · 모두 7일)을
  // 넘지 않을 때만 길드 목록(찾기 화면과 같은 메모 · 엣지 캐시)을 읽는다. 추천할 길드가 없으면 그리지 않는다.
  import { onMount } from 'svelte';
  import TeamLogo from '../team/TeamLogo.svelte';
  import { joinGuild, type GuildCard } from '@offside/app-core/api/guild';
  import { fetchWelcomeGuild, guildWelcomeCapAllows, noteGuildWelcomeShown, openGuildWelcomeNext, snoozeGuildWelcome } from '@offside/app-core/guildPromo';
  import { guildLevelTag, guildName } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { guildWelcomeRetryable } from '@offside/app-core/funnelEvents';
  import { trackFunnel } from '../../analytics/index.js';
  import { toast } from '../helpers.js';
  import { go } from '../nav.js';

  let guild = $state<GuildCard | null>(null);
  let busy = $state(false);
  let fail = $state('');
  let full = $state(false);
  // 다시 눌러도 같은 실패(쿨다운 · 추방 · 이미 길드원 등)면 버튼을 잠근다.
  let locked = $state(false);

  onMount(() => {
    if (!guildWelcomeCapAllows(Date.now())) return;
    let live = true;
    void fetchWelcomeGuild().then((g) => {
      if (!live || !g) return;
      guild = g;
      if (noteGuildWelcomeShown(Date.now())) trackFunnel({ kind: 'guild', action: 'welcome_view' });
    });
    return () => (live = false);
  });

  async function join() {
    if (!guild || busy) return;
    busy = true;
    fail = '';
    const r = await joinGuild(guild.id);
    busy = false;
    if (!r.ok) {
      trackFunnel({ kind: 'guild_welcome_fail', reason: r.error.reason ?? r.error.code });
      fail = r.error.message;
      full = r.error.reason === 'GUILD_FULL';
      locked = !guildWelcomeRetryable(r.error.reason ?? r.error.code);
      return;
    }
    // 그사이 길드가 승인제로 바뀌었으면 가입 대신 신청이 들어간다 — 길드 화면에서 신청을 보여 준다.
    if (r.data.state === 'joined') {
      trackFunnel({ kind: 'guild', action: 'join' });
      trackFunnel({ kind: 'guild', action: 'welcome_join' });
    } else trackFunnel({ kind: 'guild_welcome_fail', reason: 'applied' });
    toast(r.data.state === 'joined' ? L.joined : L.appliedToast);
    go('guild');
  }
  function others() {
    trackFunnel({ kind: 'guild', action: 'welcome_click' });
    openGuildWelcomeNext();
    go('guild');
  }
  function close() {
    trackFunnel({ kind: 'guild', action: 'welcome_dismiss' });
    snoozeGuildWelcome(Date.now());
    guild = null;
  }
</script>

{#if guild}
  {@const lv = guildLevelTag(guild)}
  <section class="card stack guild-promo" data-guild-promo="join">
    <div class="guild-promo-head">
      <b>{L.promoWelcomeTitle}</b>
      <button class="guild-promo-x" aria-label={L.promoClose} data-act="guild-promo-close" onclick={close}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </div>
    <div class="row guild-promo-guild" data-guild-promo-guild={guild.id}>
      <TeamLogo logo={guild.emblem} name={guildName(guild)} size={44} decorative />
      <div class="stack guild-promo-body">
        <b class="guild-promo-name">{guildName(guild)}{#if lv}<span class="pill guild-promo-lv">{lv}</span>{/if}</b>
        <span class="muted fs-xs">{L.members({ n: guild.members, max: guild.max })} · {L.active({ n: guild.active })}</span>
      </div>
    </div>
    {#if guild.intro}<p class="fs-sm guild-promo-intro">{guild.intro}</p>{/if}
    {#if fail}<p class="fs-sm guild-promo-fail" role="alert" data-guild-promo-fail>{fail}</p>{/if}
    <button class="btn btn-primary btn-block" data-act="guild-promo-join" disabled={busy || locked} onclick={() => void join()}>{full ? L.full : L.promoJoin}</button>
    <button class="btn btn-ghost btn-block" data-act="guild-promo-open" onclick={others}>{L.browseOthers}</button>
  </section>
{/if}

<style>
  .guild-promo-head {display:flex;align-items:center;justify-content:space-between;gap:8px;}
  .guild-promo-x {flex:none;display:grid;place-items:center;width:44px;height:44px;margin:-10px -10px -10px 0;background:none;border:0;border-radius:var(--radius-sm);padding:0;color:var(--muted);cursor:pointer;}
  .guild-promo-x:hover {color:var(--ink);background:var(--surface-2);}
  .guild-promo-guild {gap:10px;align-items:center;}
  .guild-promo-body {flex:1;min-width:0;gap:2px;}
  .guild-promo-name {overflow-wrap:anywhere;}
  .guild-promo-lv {margin-left:6px;font-size:var(--fs-caption);vertical-align:middle;}
  .guild-promo-intro {margin:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
  .guild-promo-fail {margin:0;color:var(--bad);}
</style>
