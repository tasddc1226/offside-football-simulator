// T-11-860 길드 채팅(웹 GuildChat.svelte). 라운지와 같은 채팅방(길드마다 하나)에 이 탭이 열려 있는 동안만 붙는다. 읽기도 길드원만 —
// 입장권을 못 받거나 방이 나를 내보내면(탈퇴 · 추방) 닫힌다. 남의 줄은 신고 · 차단(앱스토어 UGC), 길드장 · 부길드장은 줄 가리기 ·
// 공지 고정. 알림 줄(가입 · 탈퇴 · 레전드 은퇴 · 미션)은 가운데 회색 줄로 그린다.
import { RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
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
import {
  blockGuildChatAuthor,
  joinGuildChat,
  reportGuildChat,
} from '@offside/app-core/api/guildChat';
import { hideGuildChat, setGuildNotice } from '@offside/app-core/api/guild';
import { REPORT_REASON_LABEL } from '@offside/app-core/boardText';
import { guildSystemText } from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { hofStart } from '@offside/app-core/state';
import {
  ADMIN_NICKNAME,
  COMMENT_REPORT_REASONS,
  type CommentReportReason,
} from '@offside/contracts/board-limits';
import { CHAT_BODY_MAX, GUILD_NOTICE_MAX } from '@offside/contracts/chat';
import { guildCan, type GuildRole } from '@offside/contracts/guild';
import { trackFunnel } from '../../analytics';
import { ChatShareCard } from '../../components/ChatShareCard';
import { OwnerAvatar } from '../../components/OwnerAvatar';
import { toast } from '../../game/host';
import { go, goMarketListing } from '../../game/nav';
import { appState } from '../../store';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Pill, Row, Txt } from '../../ui';
import { PopSheet } from '../../ui/PopSheet';
import { Skeleton } from '../../ui/Skeleton';
import { TextBox } from '../board/parts';

type Done = { ok: true } | { ok: false; error: { message: string } };

export function GuildChat({ role, onclosed }: { role: GuildRole; onclosed: () => void }) {
  const c = useColors();
  const [view, setView] = useState<ChatView>(EMPTY_CHAT);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<ChatMessage | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeDraft, setNoticeDraft] = useState('');
  const session = useRef<ChatSession | null>(null);
  const list = useRef<ScrollView>(null);
  const atBottom = useRef(true);
  const closedRef = useRef(onclosed);
  closedRef.current = onclosed;
  const mod = guildCan.moderate(role);
  const mine = (m: ChatMessage) => !!view.me && m.author === view.me.author;

  useEffect(() => {
    let wasClosed = false;
    session.current = openChat(
      (v) => {
        setView(v);
        if (v.status === 'closed' && !wasClosed) {
          wasClosed = true;
          closedRef.current();
        }
      },
      (code, restore) => {
        toast(CHAT_REJECT_TEXT[code]);
        if (restore) setText((t) => t || restore);
      },
      joinGuildChat,
    );
    return () => session.current?.close();
  }, []);

  function send() {
    const body = text.trim();
    if (!body || !session.current?.send(body)) return;
    trackFunnel({ kind: 'guild', action: 'chat_send' });
    atBottom.current = true;
    setText('');
  }
  async function run(p: Promise<Done>, done: string) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    if (!r.ok) {
      toast(r.error.message);
      return false;
    }
    setPicked(null);
    toast(done);
    return true;
  }
  async function report(m: ChatMessage, reason: CommentReportReason) {
    if (await run(reportGuildChat(m.id, { reason }), L.reportMsgDone)) session.current?.drop(m.id);
  }
  async function block(m: ChatMessage) {
    setBusy(true);
    const r = await blockGuildChatAuthor(m.id);
    setBusy(false);
    if (!r.ok) return toast(r.error.message);
    session.current?.block(r.data.author);
    setPicked(null);
    toast(L.blocked({ name: m.nickname }));
  }
  async function saveNotice(body: string) {
    if (await run(setGuildNotice(body), body ? L.noticeSet : L.noticeCleared)) setNoticeOpen(false);
  }
  const openTeam = (team: string) => {
    appState.hof = { ...hofStart(), tab: 'teams', team, owner: false, squad: true };
    go('hof');
  };

  if (view.status === 'closed')
    return (
      <Card testID="guild-chat-closed">
        <Txt tone="muted">{L.chatClosed}</Txt>
      </Card>
    );

  return (
    <Card testID="guild-chat">
      <Row gap={8} wrap={false} style={{ justifyContent: 'space-between' }}>
        <Txt v="xs" tone="muted" testID="guild-chat-status">
          {view.status === 'open'
            ? L.online({ n: view.online })
            : view.status === 'retrying'
              ? L.retrying
              : L.connecting}
        </Txt>
        {mod && view.status === 'open' ? (
          <Btn
            sm
            kind="ghost"
            testID="guild-notice-edit"
            onPress={() => {
              setNoticeDraft(view.notice?.body ?? '');
              setNoticeOpen(true);
            }}
          >
            {L.noticeEdit}
          </Btn>
        ) : null}
      </Row>
      {view.notice ? (
        <View
          testID="guild-notice"
          style={{
            borderLeftWidth: 3,
            borderLeftColor: c.pitch,
            borderRadius: RADIUS.sm,
            backgroundColor: c.surface2,
            paddingVertical: 8,
            paddingHorizontal: 10,
          }}
        >
          <Txt v="sm">
            <Txt v="sm" bold>
              {L.notice}
            </Txt>{' '}
            {view.notice.body}
          </Txt>
        </View>
      ) : null}
      <ScrollView
        ref={list}
        nestedScrollEnabled
        style={{ height: 380 }}
        contentContainerStyle={{ gap: 10, paddingVertical: 4 }}
        // 처음 열 때 · 맨 아래를 보고 있을 때만 새 줄을 따라간다. 위 줄을 받아도 보던 자리를 지킨다.
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        onContentSizeChange={() => {
          if (atBottom.current) list.current?.scrollToEnd({ animated: false });
        }}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          atBottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 80;
          if (e.nativeEvent.contentOffset.y < 120) session.current?.older();
        }}
        scrollEventThrottle={200}
        testID="guild-chat-list"
      >
        {view.messages.length ? (
          view.messages.map((m) =>
            m.system ? (
              <Txt key={m.id} v="xs" tone="muted" center testID={`guild-sys-${m.system.kind}`}>
                {guildSystemText(m.system)}
              </Txt>
            ) : (
              <View
                key={m.id}
                testID={`guild-chat-msg-${m.id}`}
                style={{ gap: 4, alignItems: mine(m) ? 'flex-end' : 'flex-start' }}
              >
                <Row gap={6} wrap={false}>
                  <OwnerAvatar avatarId={m.avatarId} name={m.nickname} />
                  {m.admin ? (
                    <Pill tone="good">{ADMIN_NICKNAME}</Pill>
                  ) : (
                    <Txt v="sm" bold>
                      {m.nickname}
                    </Txt>
                  )}
                  {!mine(m) && !m.admin ? (
                    <Btn
                      sm
                      kind="ghost"
                      accessibilityLabel={L.msgMenu({ name: m.nickname })}
                      testID="guild-chat-more"
                      onPress={() => setPicked(m)}
                    >
                      ⋯
                    </Btn>
                  ) : null}
                </Row>
                {m.share ? (
                  <ChatShareCard
                    share={m.share}
                    label={m.body}
                    onteam={openTeam}
                    onlisting={goMarketListing}
                  />
                ) : (
                  <View
                    style={{
                      maxWidth: '85%',
                      backgroundColor: mine(m) ? c.pitch : c.surface2,
                      borderRadius: RADIUS.lg,
                      paddingVertical: 8,
                      paddingHorizontal: 12,
                    }}
                  >
                    <Txt style={mine(m) ? { color: c.onPitch } : undefined}>{m.body}</Txt>
                  </View>
                )}
                <Txt v="xs" tone="muted" num>
                  {chatTime(m.at)}
                </Txt>
              </View>
            ),
          )
        ) : view.status === 'open' ? (
          <Txt v="sm" tone="muted">
            {L.chatEmpty}
          </Txt>
        ) : (
          <Skeleton rows={4} />
        )}
      </ScrollView>
      {view.write ? (
        <Row gap={8} wrap={false}>
          <TextBox
            style={{ flex: 1 }}
            accessibilityLabel={L.chatPh}
            placeholder={L.chatPh}
            maxLength={CHAT_BODY_MAX}
            value={text}
            onChangeText={setText}
            multiline
            testID="guild-chat-input"
          />
          <Btn kind="primary" testID="guild-chat-send" disabled={!text.trim()} onPress={send}>
            {L.send}
          </Btn>
        </Row>
      ) : view.status === 'open' && view.me ? (
        <Txt v="sm" tone="muted" testID="guild-chat-gate">
          {view.me.reason === 'muted'
            ? chatMutedText(view.me.mutedUntil)
            : view.me.reason === 'nickname'
              ? L.readonlyNickname
              : L.readonlyLogin}
        </Txt>
      ) : null}

      {noticeOpen ? (
        <PopSheet
          label={L.noticeEdit}
          onClose={() => setNoticeOpen(false)}
          testID="guild-notice-sheet"
        >
          <View style={{ gap: 8 }}>
            <TextBox
              multiline
              maxLength={GUILD_NOTICE_MAX}
              placeholder={L.noticePh}
              accessibilityLabel={L.notice}
              value={noticeDraft}
              onChangeText={setNoticeDraft}
              testID="guild-notice-input"
            />
            <Btn
              kind="primary"
              testID="guild-notice-save"
              disabled={busy || !noticeDraft.trim()}
              onPress={() => void saveNotice(noticeDraft.trim())}
            >
              {L.noticeEdit}
            </Btn>
            {view.notice ? (
              <Btn testID="guild-notice-clear" disabled={busy} onPress={() => void saveNotice('')}>
                {L.noticeClear}
              </Btn>
            ) : null}
            <Btn onPress={() => setNoticeOpen(false)}>{L.cancel}</Btn>
          </View>
        </PopSheet>
      ) : null}

      {picked ? (
        <PopSheet
          label={L.msgMenu({ name: picked.nickname })}
          onClose={() => setPicked(null)}
          testID="guild-chat-sheet"
        >
          <View style={{ gap: 10 }}>
            <Txt bold>{picked.nickname}</Txt>
            {mod ? (
              <Btn
                testID="guild-chat-hide"
                disabled={busy}
                onPress={() => void run(hideGuildChat(picked.id), L.hidden)}
              >
                {L.hide}
              </Btn>
            ) : null}
            <Txt v="sm">{L.reportReason}</Txt>
            <Row gap={6}>
              {COMMENT_REPORT_REASONS.map((reason) => (
                <Btn
                  key={reason}
                  sm
                  testID={`guild-report-${reason}`}
                  disabled={busy}
                  onPress={() => void report(picked, reason)}
                >
                  {REPORT_REASON_LABEL[reason]}
                </Btn>
              ))}
            </Row>
            <Btn testID="guild-chat-block" disabled={busy} onPress={() => void block(picked)}>
              {L.block}
            </Btn>
            <Btn onPress={() => setPicked(null)}>{L.cancel}</Btn>
          </View>
        </PopSheet>
      ) : null}
    </Card>
  );
}
