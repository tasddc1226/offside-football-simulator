<script lang="ts">
  import { trackFunnel } from '../../analytics/index.js';
  // T-11-860 길드 채팅. 라운지와 같은 채팅방(길드마다 하나)에 이 탭이 열려 있는 동안만 붙는다. 화면은 라운지 채팅(Chat.svelte)처럼
  // 보이는 뷰포트 전체를 쓰고(.chat-wrap, 키보드가 떠도 입력칸이 남는다) 머리 줄 아래에 길드 탭(top)을 둔다. 읽기도 길드원만 — 입장권을 못 받거나
  // 방이 나를 내보내면(탈퇴 · 추방) 닫힌다. 남의 줄은 신고 · 차단(앱스토어 UGC), 길드장 · 부길드장은 줄 가리기 · 공지 고정.
  // 알림 줄(가입 · 탈퇴 · 레전드 은퇴 · 미션)은 가운데 회색 줄로 그린다.
  import { onDestroy, onMount, tick, type Snippet } from 'svelte';
  import TeamLogo from '../team/TeamLogo.svelte';
  import { goBack } from '../history.svelte.js';
  import { trackViewport } from '../viewport.js';
  import Skeleton from '../Skeleton.svelte';
  import PopSheet from '../PopSheet.svelte';
  import OwnerAvatar from '../OwnerAvatar.svelte';
  import ChatShareCard from '../ChatShareCard.svelte';
  import { toast } from '../helpers.js';
  import { goMarketListing, go } from '../nav.js';
  import { appState, hofStart } from '../state.svelte.js';
  import {
    CHAT_REJECT_TEXT,
    EMPTY_CHAT,
    chatMutedText,
    chatTime,
    openChat,
    type ChatMessage,
    type ChatSession,
    type ChatView,
  } from '@offside/app-core/api/chat';
  import { blockGuildChatAuthor, joinGuildChat, reportGuildChat } from '@offside/app-core/api/guildChat';
  import { hideGuildChat, setGuildNotice } from '@offside/app-core/api/guild';
  import { guildSystemText } from '@offside/app-core/guildView';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { REPORT_REASON_LABEL } from '@offside/app-core/boardText';
  import { ADMIN_NICKNAME, COMMENT_REPORT_REASONS, type CommentReportReason } from '@offside/contracts/board-limits';
  import { CHAT_BODY_MAX, GUILD_NOTICE_MAX } from '@offside/contracts/chat';
  import { guildCan, type GuildEmblem, type GuildRole } from '@offside/contracts/guild';

  let { role, name, emblem, top, onclosed }: { role: GuildRole; name: string; emblem: GuildEmblem; top: Snippet; onclosed: () => void } = $props();
  let wrap: HTMLDivElement | undefined = $state();
  let input: HTMLTextAreaElement | undefined = $state();
  let reason = $state<CommentReportReason | null>(null);
  let view = $state.raw<ChatView>(EMPTY_CHAT);
  let text = $state('');
  let busy = $state(false);
  let picked = $state<ChatMessage | null>(null);
  let noticeOpen = $state(false);
  let noticeDraft = $state('');
  let list: HTMLOListElement | undefined = $state();
  let session: ChatSession | null = null;
  const mod = $derived(guildCan.moderate(role));
  const mine = (m: ChatMessage) => !!view.me && m.author === view.me.author;
  const nearBottom = () => !list || list.scrollHeight - list.scrollTop - list.clientHeight < 80;

  onMount(() => {
    let first = true;
    session = openChat(
      (v) => {
        const follow = (first && v.status === 'open') || (v.messages !== view.messages && nearBottom());
        if (v.status === 'open') first = false;
        const wasClosed = view.status === 'closed';
        view = v;
        if (v.status === 'closed' && !wasClosed) onclosed();
        if (follow) void tick().then(() => list?.scrollTo({ top: list.scrollHeight }));
      },
      (code, restore) => {
        toast(CHAT_REJECT_TEXT[code]);
        if (restore) text ||= restore;
      },
      joinGuildChat,
    );
  });
  onDestroy(() => session?.close());

  // 라운지와 같이 키보드가 떠도 보이는 영역에 맞추고(style.css .chat-wrap), 입력 중이면 마지막 줄을 붙잡는다.
  $effect(() => {
    if (wrap)
      return trackViewport(wrap, () => {
        if (wrap?.contains(document.activeElement) && document.activeElement?.matches('textarea'))
          void tick().then(() => requestAnimationFrame(() => list?.scrollTo({ top: list.scrollHeight })));
      });
  });
  // 입력칸은 글이 길어지면 네 줄까지 늘어난다(라운지 fitInput과 같다).
  $effect(() => {
    const el = input;
    void text;
    if (!el) return;
    void tick().then(() => {
      if (!el.offsetParent) return;
      const follow = nearBottom();
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight + el.offsetHeight - el.clientHeight, 112)}px`;
      if (follow) list?.scrollTo({ top: list.scrollHeight });
    });
  });

  function send() {
    const body = text.trim();
    if (!body || !session?.send(body)) return;
    trackFunnel({ kind: 'guild', action: 'chat_send' });
    text = '';
  }
  function onScroll() {
    if (list && list.scrollTop < 120) session?.older();
  }
  async function run(p: Promise<{ ok: true } | { ok: false; error: { message: string } }>, done: string) {
    busy = true;
    const r = await p;
    busy = false;
    if (!r.ok) return toast(r.error.message), false;
    picked = null;
    toast(done);
    return true;
  }
  // 사유를 고른 뒤 '신고하기'를 눌러야 보낸다(한 번 눌러 바로 신고되지 않게).
  async function report(m: ChatMessage, why: CommentReportReason) {
    if (await run(reportGuildChat(m.id, { reason: why }), L.reportMsgDone)) session?.drop(m.id);
  }
  function pick(m: ChatMessage) {
    reason = null;
    picked = m;
  }
  async function block(m: ChatMessage) {
    busy = true;
    const r = await blockGuildChatAuthor(m.id);
    busy = false;
    if (!r.ok) return toast(r.error.message);
    session?.block(r.data.author);
    picked = null;
    toast(L.blocked({ name: m.nickname }));
  }
  const hide = (m: ChatMessage) => void run(hideGuildChat(m.id), L.hidden);
  async function saveNotice(body: string) {
    if (await run(setGuildNotice(body), body ? L.noticeSet : L.noticeCleared)) noticeOpen = false;
  }
  const openTeam = (team: string) => {
    appState.hof = { ...hofStart(), tab: 'teams', team, owner: false, squad: true };
    go('hof');
  };
</script>

<div class="wrap chat-wrap" data-guild bind:this={wrap}>
  <section class="card chat-card" data-guild-chat data-status={view.status}>
    <header class="chat-head">
      <button class="icon-btn chat-back" data-act="guild-back" aria-label={L.back} onclick={() => goBack(() => go('owner'))}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="m14 5-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
      <TeamLogo logo={emblem} {name} size={32} decorative />
      <div class="chat-heading">
        <h1>{name}</h1>
        <span class="muted fs-xs" data-chat-status>
          {#if view.status === 'open'}<span class="chat-dot" aria-hidden="true"></span>{L.online({ n: view.online })}{:else if view.status === 'retrying'}{L.retrying}{:else if view.status !== 'closed'}{L.connecting}{/if}
        </span>
      </div>
      {#if mod && view.status === 'open'}
        <button class="btn btn-sm" data-act="guild-notice-edit" onclick={() => ((noticeDraft = view.notice?.body ?? ''), (noticeOpen = true))}>{L.noticeEdit}</button>
      {/if}
    </header>
    {@render top()}
    {#if view.status === 'closed'}
      <p class="muted guild-chat-closed" data-guild-chat-closed>{L.chatClosed}</p>
    {:else}
      {#if view.notice}
        <p class="guild-notice fs-sm" data-guild-notice><b>{L.notice}</b> {view.notice.body}</p>
      {/if}
      <ol class="chat-list" bind:this={list} onscroll={onScroll} data-chat-list>
        {#each view.messages as m (m.id)}
          {#if m.system}
            <li class="guild-sys muted fs-xs" data-guild-sys={m.system.kind}>{guildSystemText(m.system)}</li>
          {:else}
            <li class="chat-msg" class:mine={mine(m)} data-chat-msg={m.id}>
              <div class="chat-meta">
                <OwnerAvatar avatarId={m.avatarId} name={m.nickname} />{#if m.admin}<b class="pill good">{ADMIN_NICKNAME}</b>{:else}<b>{m.nickname}</b>{/if}
                {#if !mine(m) && !m.admin}
                  <button class="chat-more" aria-haspopup="dialog" aria-label={L.msgMenu({ name: m.nickname })} data-act="guild-chat-more" onclick={() => pick(m)}>
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>
                  </button>
                {/if}
              </div>
              {#if m.share?.kind==='team' && m.body.startsWith('⚽ ')}<strong class="fs-sm">{m.body}</strong>{/if}
              <div class="chat-body-row">
                {#if m.share}
                  <ChatShareCard share={m.share} label={m.body} onteam={openTeam} onlisting={goMarketListing} />
                {:else}
                  <p class="chat-bubble">{m.body}</p>
                {/if}
                <time class="muted chat-time num" datetime={new Date(m.at).toISOString()}>{chatTime(m.at)}</time>
              </div>
            </li>
          {/if}
        {:else}
          {#if view.status === 'open'}<li class="muted fs-sm chat-empty">{L.chatEmpty}</li>{:else}<li class="chat-wait"><Skeleton rows={4} /></li>{/if}
        {/each}
      </ol>
      <div class="chat-composer">
        {#if view.write}
          <form class="chat-form" onsubmit={(e) => (e.preventDefault(), send())}>
            <textarea rows="1" aria-label={L.chatPh} placeholder={L.chatPh} maxlength={CHAT_BODY_MAX} enterkeyhint="enter" autocomplete="off" bind:value={text} bind:this={input} data-guild-chat-input
              onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }}></textarea>
            <button class="btn btn-primary chat-send" aria-label={L.send} data-act="guild-chat-send" disabled={!text.trim()}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
          </form>
        {:else if view.status === 'open' && view.me}
          <p class="muted fs-sm" data-guild-chat-gate={view.me.reason ?? ''}>
            {view.me.reason === 'muted' ? chatMutedText(view.me.mutedUntil) : view.me.reason === 'nickname' ? L.readonlyNickname : L.readonlyLogin}
          </p>
        {/if}
      </div>
    {/if}
  </section>
</div>

{#if noticeOpen}
  <PopSheet label={L.noticeEdit} onclose={() => (noticeOpen = false)}>
    <form class="stack" style="gap:8px" onsubmit={(e) => (e.preventDefault(), void saveNotice(noticeDraft.trim()))} data-guild-notice-form>
      <textarea rows="3" maxlength={GUILD_NOTICE_MAX} placeholder={L.noticePh} aria-label={L.notice} bind:value={noticeDraft} data-guild-notice-input></textarea>
      <button class="btn btn-primary" data-act="guild-notice-save" disabled={busy || !noticeDraft.trim()}>{L.noticeEdit}</button>
      {#if view.notice}<button type="button" class="btn" data-act="guild-notice-clear" disabled={busy} onclick={() => void saveNotice('')}>{L.noticeClear}</button>{/if}
      <button type="button" class="btn" onclick={() => (noticeOpen = false)}>{L.cancel}</button>
    </form>
  </PopSheet>
{/if}

{#if picked}
  {@const m = picked}
  <PopSheet label={L.msgMenu({ name: m.nickname })} onclose={() => (picked = null)}>
    <div class="stack" style="gap:10px" data-guild-chat-sheet>
      <b>{m.nickname}</b>
      {#if mod}<button class="btn" data-act="guild-chat-hide" disabled={busy} onclick={() => hide(m)}>{L.hide}</button>{/if}
      <span class="fs-sm">{L.reportReason}</span>
      <div class="hof-sorts guild-reasons" role="group" aria-label={L.reportReason}>
        {#each COMMENT_REPORT_REASONS as r (r)}
          <button class="hof-sort" aria-pressed={reason === r} data-report-reason={r} disabled={busy} onclick={() => (reason = r)}>{REPORT_REASON_LABEL[r]}</button>
        {/each}
      </div>
      <button class="btn btn-danger" data-act="guild-chat-report" disabled={busy || !reason} onclick={() => reason && void report(m, reason)}>{L.reportSend}</button>
      <button class="btn btn-danger" data-act="guild-chat-block" disabled={busy} onclick={() => void block(m)}>{L.block}</button>
      <button class="btn" onclick={() => (picked = null)}>{L.cancel}</button>
    </div>
  </PopSheet>
{/if}

<style>
  .guild-chat-closed {padding:16px 12px;}
  .guild-notice {flex:none;margin:8px 12px 0;padding:8px 10px;border-left:3px solid var(--pitch);border-radius:var(--radius-sm);background:var(--surface-2);overflow-wrap:anywhere;}
  .guild-reasons {margin:0;gap:6px;}
  .guild-reasons .hof-sort {min-height:44px;}
  .guild-sys {list-style:none;text-align:center;padding:4px 0;}
</style>
