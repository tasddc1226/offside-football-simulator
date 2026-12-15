import { DurableObject } from 'cloudflare:workers';
import type { OwnerTier } from '@offside/contracts/owner-tier';
import {
  CHAT_HISTORY,
  CHAT_KEEP_MS,
  CHAT_REPLY_SNIPPET,
  CHAT_SHARE_GAP_MS,
  CHAT_TICKET_MS,
  GUILD_CHAT_KEEP_MS,
  GUILD_CHAT_UNREAD_MAX,
  isGuildRoomName,
  type ChatMessage,
  type ChatNotice,
  type ChatSystem,
  type ChatRejectCode,
  type ChatReply,
  type ChatServerEvent,
  type ChatNewsShare,
  type ChatShare,
} from '@offside/contracts/chat';
import { LIVE_PING, LIVE_PONG } from '@offside/contracts/polling';
import type { Bindings } from '../env.js';
import { MAX_SOCKETS } from '../live/hub.js';
import { checkSend } from './rules.js';
import {
  addActivity,
  closeWeek,
  initMissionTables,
  missionState,
  peekWeek,
  type GuildWeekClose,
} from './guildMission.js';
import {
  communityOwnerEmail,
  communityRecipients,
  communityStatements,
  type CommunityEvent,
} from '../push/community.js';
import { publishCommunityPush } from '../push/communityQueue.js';

// T-11-015 채팅방. 언어마다 방 하나(이름 chatRoomName, T-11-583)가 소켓을 모두 붙들고, 받은 줄을 SQLite에 적은 뒤 모두에게 보낸다.
// LiveHub처럼 Hibernation API로 받는다 — 조용하면 잠들어 비용이 없고, 핑에는 깨지 않고 런타임이 pong을 돌려준다.
// 누구나 읽고, 쓰려면 API가 발급한 입장권(issueTicket)을 소켓 주소에 붙여 온다. 소켓마다 누가 쓰는지와 최근
// 전송 시각(도배 방지)을 attachment에 둔다 — 잠들었다 깨도 남는다.

/** 쓸 수 있는 사람. */
export type ChatWriter = {
  profileId: string;
  author: string;
  nickname: string;
  admin: boolean;
  /** T-11-128 입장권을 받을 때의 지난 시즌 티어. */
  tier?: OwnerTier | null;
  /** T-11-150 입장권을 받을 때의 대표 칭호. */
  title?: string | null;
  avatarId?: string | null;
};
/** pid(T-11-860): 길드 방에서 읽기만 하는 길드원의 프로필(추방 · 탈퇴 때 소켓을 닫는다). */
type Attachment = { w: ChatWriter | null; sent: number[]; pid?: string };
/** T-11-860 길드 방의 읽기 전용 입장권(정지 · 닉네임 없음 등으로 쓰지는 못하는 길드원). */
type Reader = { reader: true; profileId: string };
/** 신고·차단할 때 API가 읽는 메시지 한 줄(작성자 프로필 포함). */
type StoredMessage = ChatMessage & { profileId: string };

type Row = Record<string, string | number | null>;
/** T-11-573 원문과 붙여 읽는 칸 — r_로 시작하는 칸이 원문(가려졌거나 지워졌으면 null)이다. */
const WITH_REPLY = `SELECT m.*, r.author AS r_author, r.nickname AS r_nickname, r.admin AS r_admin,
  r.body AS r_body FROM messages m LEFT JOIN messages r ON r.id = m.reply_to AND r.hidden = 0`;
const replyOf = (id: string, author: string, nickname: string, admin: boolean, body: string) =>
  ({ id, author, nickname, admin, body: body.slice(0, CHAT_REPLY_SNIPPET) }) satisfies ChatReply;
const toMessage = (r: Row): StoredMessage => ({
  id: String(r.id),
  at: Number(r.at),
  author: String(r.author),
  nickname: String(r.nickname),
  body: String(r.body),
  admin: r.admin === 1,
  tier: (r.tier as OwnerTier | null) ?? null,
  title: (r.title as string | null) ?? null,
  avatarId: (r.avatar_id as string | null) ?? null,
  // 답장이 아닌 줄엔 두 칸을 싣지 않는다.
  ...(r.reply_to != null && {
    replyTo: String(r.reply_to),
    reply:
      r.r_author != null
        ? replyOf(
            String(r.reply_to),
            String(r.r_author),
            String(r.r_nickname),
            r.r_admin === 1,
            String(r.r_body),
          )
        : null,
  }),
  ...(r.share_json != null &&
    shareField(JSON.parse(String(r.share_json)) as ChatShare | ChatNewsShare)),
  ...(r.system_json != null && { system: JSON.parse(String(r.system_json)) as ChatSystem }),
  profileId: String(r.profile_id),
});
/** T-11-652 리그 기사는 news 칸으로(옛 앱이 share의 모르는 종류에서 멈추지 않게). 저장은 같은 share_json이다. */
const shareField = (s: ChatShare | ChatNewsShare) =>
  s.kind === 'leagueMatch' ? { news: s } : { share: s };
const publicOf = ({ profileId: _, ...m }: StoredMessage): ChatMessage => m;
const send = (ws: WebSocket, message: string) => {
  try {
    ws.send(message);
  } catch {
    // 이미 닫히는 중 — webSocketClose가 정리한다.
  }
};

const sendAll = (sockets: WebSocket[], event: ChatServerEvent) => {
  const message = JSON.stringify(event);
  for (const ws of sockets) send(ws, message);
};

/** T-11-583 운영자 채팅 알림에 붙이는 방 표시. 한국어 방(예전 이름)은 붙이지 않는다. */
export const roomTag = (name: string | undefined): string => {
  const lang = name?.split(':')[1];
  return lang ? `[${lang.toUpperCase()}] ` : '';
};

export class ChatRoom extends DurableObject<Bindings> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Bindings) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LIVE_PING, LIVE_PONG));
    this.sql = ctx.storage.sql;
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, at INTEGER NOT NULL, profile_id TEXT NOT NULL,
        author TEXT NOT NULL, nickname TEXT NOT NULL, body TEXT NOT NULL, admin INTEGER NOT NULL,
        hidden INTEGER NOT NULL DEFAULT 0)`,
    );
    this.sql.exec('CREATE INDEX IF NOT EXISTS messages_at ON messages (at)');
    // T-11-128 티어 칸. 이미 있는 방에는 한 번 더한다.
    const cols = this.sql.exec<Row>('PRAGMA table_info(messages)').toArray();
    if (!cols.some((c) => c.name === 'tier'))
      this.sql.exec('ALTER TABLE messages ADD COLUMN tier TEXT');
    // T-11-150 대표 칭호 칸.
    if (!cols.some((c) => c.name === 'title'))
      this.sql.exec('ALTER TABLE messages ADD COLUMN title TEXT');
    if (!cols.some((c) => c.name === 'avatar_id'))
      this.sql.exec('ALTER TABLE messages ADD COLUMN avatar_id TEXT');
    // T-11-573 답장한 원문 id.
    if (!cols.some((c) => c.name === 'reply_to'))
      this.sql.exec('ALTER TABLE messages ADD COLUMN reply_to TEXT');
    // 라운지에 올린 팀 · 선수(ChatShare JSON).
    if (!cols.some((c) => c.name === 'share_json'))
      this.sql.exec('ALTER TABLE messages ADD COLUMN share_json TEXT');
    // T-11-860 길드 방 알림 줄(ChatSystem JSON).
    if (!cols.some((c) => c.name === 'system_json'))
      this.sql.exec('ALTER TABLE messages ADD COLUMN system_json TEXT');
    // T-11-860 방 설정(kind = guild · 길드 공지).
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS messages_profile ON messages (profile_id)');
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS community_push_outbox (id TEXT PRIMARY KEY REFERENCES messages(id), at INTEGER NOT NULL)`,
    );
    this.sql.exec(
      'CREATE INDEX IF NOT EXISTS community_push_outbox_at ON community_push_outbox(at)',
    );
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, writer TEXT NOT NULL)`,
    );
    // T-11-636 라운지 영구결번 배너를 없애며 저장해 둔 배너도 지운다.
    this.sql.exec('DROP TABLE IF EXISTS notices');
    // T-11-860e 길드 주간 미션 집계(길드 방에서만 쓴다).
    if (isGuildRoomName(ctx.id?.name)) initMissionTables(this.sql);
    // T-11-944 길드원이 이 방을 마지막으로 본 시각(소켓을 열 때 · 닫을 때). 기기가 여러 대여도 같은 값을 본다. D1에 쓰지 않는다.
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS reads (profile_id TEXT PRIMARY KEY, at INTEGER NOT NULL)',
    );
  }

  /** T-11-944 길드 방에서 그 길드원이 지금까지 본 것으로 적는다. */
  private markRead(profileId: string | undefined, at = Date.now()) {
    if (!profileId || !this.isGuild()) return;
    this.sql.exec(
      'INSERT INTO reads (profile_id, at) VALUES (?, ?) ON CONFLICT (profile_id) DO UPDATE SET at = max(at, excluded.at)',
      profileId,
      at,
    );
  }

  /**
   * T-11-944 마지막으로 본 뒤 온 남의 메시지 수(알림 줄 · 가린 줄 제외, GUILD_CHAT_UNREAD_MAX에서 멈춘다). 지금 소켓을 열어 두고
   * 있으면 0. 한 번도 열지 않았으면 들고 있는 기간 전체를 센다. 시각 인덱스 범위만 읽는다.
   */
  unread(profileId: string, now = Date.now()): number {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att && (att.pid ?? att.w?.profileId) === profileId) return 0;
    }
    const [read] = this.sql
      .exec<Row>('SELECT at FROM reads WHERE profile_id = ?', profileId)
      .toArray();
    const since = read ? Number(read.at) : now - this.keepMs();
    const [row] = this.sql
      .exec<Row>(
        `SELECT count(*) n FROM (SELECT 1 FROM messages WHERE at > ? AND profile_id != ? AND hidden = 0
          AND system_json IS NULL LIMIT ?)`,
        since,
        profileId,
        GUILD_CHAT_UNREAD_MAX,
      )
      .toArray();
    return Number(row?.n ?? 0);
  }

  /** T-11-860e 길드원 활동을 이번 주 미션에 센다. 단계가 오르면 방에 알림 줄을 올린다. */
  missionAdd(input: Parameters<typeof addActivity>[1]): number | null {
    initMissionTables(this.sql);
    const stage = addActivity(this.sql, input);
    if (stage) this.postSystem({ kind: 'mission', stage });
    return stage;
  }
  /** T-11-860e 이번 주 진행 · 내 기여. */
  missionState(week: string, members: number, profileId: string) {
    initMissionTables(this.sql);
    return missionState(this.sql, week, members, profileId);
  }
  /** T-11-860e 지난주 마감값. */
  missionClose(week: string, members: number): GuildWeekClose {
    initMissionTables(this.sql);
    return closeWeek(this.sql, week, members);
  }
  /** T-11-928 지난 주 마감값(그 주 설정이 이미 지워졌으면 null, 새로 만들지 않는다). */
  missionPeek(week: string): GuildWeekClose | null {
    initMissionTables(this.sql);
    return peekWeek(this.sql, week);
  }

  private metaGet(k: string): string | null {
    const [row] = this.sql.exec<Row>('SELECT v FROM meta WHERE k = ?', k).toArray();
    return row ? String(row.v) : null;
  }
  private metaSet(k: string, v: string | null) {
    if (v === null) this.sql.exec('DELETE FROM meta WHERE k = ?', k);
    else
      this.sql.exec(
        'INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v',
        k,
        v,
      );
  }
  /**
   * T-11-860 길드 방인가. 방 이름(guild:<id>)이나, 길드 입장권을 처음 받을 때 적어 둔 표시로 안다. 길드 방은 입장권이 있어야
   * 들어오고(읽기도 길드원만), GUILD_CHAT_KEEP_MS 동안 들고, 운영자 새 글 알림을 보내지 않는다.
   */
  private isGuild(): boolean {
    return isGuildRoomName(this.ctx.id?.name) || this.metaGet('kind') === 'guild';
  }
  private keepMs(): number {
    return this.isGuild() ? GUILD_CHAT_KEEP_MS : CHAT_KEEP_MS;
  }
  private notice(): ChatNotice | null {
    const v = this.metaGet('notice');
    return v ? (JSON.parse(v) as ChatNotice) : null;
  }

  async updateAvatar(profileId: string, avatarId: string | null): Promise<void> {
    const rows = this.sql
      .exec<Row>('SELECT author FROM messages WHERE profile_id = ? LIMIT 1', profileId)
      .toArray();
    this.sql.exec('UPDATE messages SET avatar_id = ? WHERE profile_id = ?', avatarId, profileId);
    let author = rows[0]?.author as string | undefined;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment;
      if (att.w?.profileId === profileId) {
        author = att.w.author;
        ws.serializeAttachment({ ...att, w: { ...att.w, avatarId } });
      }
    }
    for (const row of this.sql.exec<Row>('SELECT id, writer FROM tickets').toArray()) {
      const writer = JSON.parse(String(row.writer)) as ChatWriter;
      if (writer.profileId === profileId)
        this.sql.exec(
          'UPDATE tickets SET writer = ? WHERE id = ?',
          JSON.stringify({ ...writer, avatarId }),
          String(row.id),
        );
    }
    if (author) this.broadcast({ t: 'avatar', author, avatarId });
  }

  /** 입장권을 만든다. 한 번 쓰면 사라지고, CHAT_TICKET_MS 안에 써야 한다. */
  issueTicket(writer: ChatWriter): string {
    return this.storeTicket(writer);
  }

  /**
   * T-11-860 길드 방 입장권. writer가 있으면 쓰고, null이면 profileId로 읽기만 한다(정지 · 닉네임 없음). 처음 부르면 이 방을
   * 길드 방으로 적어 둔다.
   */
  issueGuildTicket(writer: ChatWriter | null, profileId: string): string {
    if (this.metaGet('kind') !== 'guild') this.metaSet('kind', 'guild');
    return this.storeTicket(writer ?? ({ reader: true, profileId } satisfies Reader));
  }

  private storeTicket(writer: ChatWriter | Reader): string {
    const now = Date.now();
    const id = crypto.randomUUID();
    this.sql.exec('DELETE FROM tickets WHERE expires < ?', now);
    this.sql.exec(
      'INSERT INTO tickets (id, expires, writer) VALUES (?, ?, ?)',
      id,
      now + CHAT_TICKET_MS,
      JSON.stringify(writer),
    );
    return id;
  }

  override async fetch(req: Request): Promise<Response> {
    const others = this.ctx.getWebSockets();
    const online = others.length;
    if (online >= MAX_SOCKETS) return new Response(null, { status: 503 });
    const url = new URL(req.url);
    const ticket = url.searchParams.get('t');
    const used = ticket ? this.useTicket(ticket) : null;
    // T-11-860 길드 방은 입장권(쓰기 · 읽기)이 있어야 들어온다.
    const guild = this.isGuild() || url.searchParams.has('guild');
    if (guild && !used) return new Response(null, { status: 403 });
    const w = used && !('reader' in used) ? used : null;
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      w,
      sent: [],
      ...(used ? { pid: used.profileId } : {}),
    } satisfies Attachment);
    if (guild) this.markRead(used?.profileId);
    const hello: ChatServerEvent = {
      t: 'hello',
      ...this.page(),
      online: online + 1,
      write: !!w,
      ...(guild ? { notice: this.notice() } : {}),
    };
    send(server, JSON.stringify(hello));
    // 새 소켓은 hello로 이미 받았다.
    sendAll(others, { t: 'online', n: online + 1 });
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): void {
    if (typeof data !== 'string') return;
    let body: unknown;
    let replyTo: unknown;
    try {
      const event = JSON.parse(data) as Record<string, unknown>;
      if (event.t === 'older') {
        if (typeof event.before === 'string')
          send(
            ws,
            JSON.stringify({ t: 'older', ...this.page(event.before) } satisfies ChatServerEvent),
          );
        return;
      }
      if (event.t !== 'send') return;
      body = event.body;
      replyTo = event.replyTo;
    } catch {
      return;
    }
    const att = ws.deserializeAttachment() as Attachment;
    if (!att.w) return this.reject(ws, 'readonly');
    const now = Date.now();
    const check = checkSend(body, att.sent, now, att.w.admin);
    if (!check) return;
    if (!check.ok) return this.reject(ws, check.code);
    ws.serializeAttachment({ ...att, sent: check.sent } satisfies Attachment);
    // T-11-573 답장은 가려지지 않은 원문에만 단다. 원문이 없으면 보통 메시지로 올린다.
    const [parent] =
      typeof replyTo === 'string' && replyTo
        ? this.sql
            .exec<Row>(
              'SELECT id, author, nickname, admin, body FROM messages WHERE id = ? AND hidden = 0 AND system_json IS NULL',
              replyTo,
            )
            .toArray()
        : [];
    const reply = parent
      ? replyOf(
          String(parent.id),
          String(parent.author),
          String(parent.nickname),
          parent.admin === 1,
          String(parent.body),
        )
      : null;
    this.post(att.w, check.body, now, reply);
  }

  /** 라운지에 팀 · 선수를 올린다(API가 내용을 만들어 부른다). 올렸으면 메시지 id, 너무 잦으면 null. */
  postShare(writer: ChatWriter, body: string, share: ChatShare | ChatNewsShare): string | null {
    const now = Date.now();
    const [recent] = this.sql
      .exec<Row>(
        'SELECT 1 FROM messages WHERE profile_id = ? AND share_json IS NOT NULL AND at > ? LIMIT 1',
        writer.profileId,
        now - CHAT_SHARE_GAP_MS,
      )
      .toArray();
    if (recent && !writer.admin) return null;
    return this.post(writer, body, now, null, share);
  }

  /** T-11-860 길드 방 알림 줄(가입 · 탈퇴 · 레전드 은퇴 · 미션 단계). 길드 방이 아니면 무시한다. */
  postSystem(system: ChatSystem): string | null {
    // 길드 방 주소(guildRoom)로만 불린다. 입장권을 받기 전에 온 알림 줄도 길드 방으로 표시해 둔다.
    if (this.metaGet('kind') !== 'guild') this.metaSet('kind', 'guild');
    return this.post(
      { profileId: 'system', author: 'system', nickname: '', admin: false },
      '',
      Date.now(),
      null,
      undefined,
      system,
    );
  }

  /** T-11-860 길드 공지를 걸거나(null이면 내린다) 모두에게 알린다. */
  setNotice(notice: ChatNotice | null): void {
    this.metaSet('notice', notice ? JSON.stringify(notice) : null);
    this.broadcast({ t: 'notice', notice });
  }

  /** T-11-860 추방 · 탈퇴한 길드원의 소켓(쓰기 · 읽기 모두)을 닫는다. 닫은 수를 돌려준다. */
  evict(profileId: string): number {
    let n = 0;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att?.pid !== profileId && att?.w?.profileId !== profileId) continue;
      ws.serializeAttachment({ w: null, sent: [] } satisfies Attachment);
      this.reject(ws, 'readonly');
      try {
        ws.close(4003, 'left');
      } catch {
        // 이미 닫히는 중.
      }
      n++;
    }
    const like = profileId.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    this.sql.exec("DELETE FROM tickets WHERE writer LIKE ? ESCAPE '\\'", `%"profileId":"${like}"%`);
    return n;
  }

  /** T-11-927 자리 정리로 나간 길드원들의 소켓을 한 번의 호출로 닫는다. 닫은 수를 돌려준다. */
  evictMany(profileIds: string[]): number {
    let n = 0;
    for (const id of profileIds) n += this.evict(id);
    return n;
  }

  /** 한 줄을 적고 모두에게 보낸다. */
  private post(
    writer: ChatWriter,
    body: string,
    now: number,
    reply: ChatReply | null,
    share?: ChatShare | ChatNewsShare,
    system?: ChatSystem,
  ): string {
    const {
      profileId,
      author,
      nickname,
      admin,
      tier = null,
      title = null,
      avatarId = null,
    } = writer;
    const m: ChatMessage = {
      id: crypto.randomUUID(),
      at: now,
      author,
      nickname,
      body,
      admin,
      tier,
      title,
      avatarId,
      ...(reply ? { replyTo: reply.id, reply } : {}),
      ...(share ? shareField(share) : {}),
      ...(system ? { system } : {}),
    };
    // T-11-860 길드 방 글은 운영자 새 글 알림에 넣지 않는다(운영자는 신고된 줄만 본다).
    const notify = !admin && !system && !this.isGuild() && !!communityOwnerEmail(this.env);
    const keep = this.keepMs();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        'INSERT INTO messages (id, at, profile_id, author, nickname, body, admin, tier, title, avatar_id, reply_to, share_json, system_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        m.id,
        m.at,
        profileId,
        author,
        nickname,
        m.body,
        admin ? 1 : 0,
        tier,
        title,
        avatarId,
        reply?.id ?? null,
        share ? JSON.stringify(share) : null,
        system ? JSON.stringify(system) : null,
      );
      if (notify)
        this.sql.exec('INSERT INTO community_push_outbox (id, at) VALUES (?, ?)', m.id, now);
      this.sql.exec('DELETE FROM community_push_outbox WHERE at < ?', now - 86400_000);
      this.sql.exec('DELETE FROM messages WHERE at < ?', now - keep);
    });
    // No await between SQL and setAlarm: storage write coalescing persists both atomically.
    if (notify) this.ctx.waitUntil(this.ctx.storage.setAlarm(now));
    this.broadcast({ t: 'msg', m });
    return m.id;
  }

  private async ensureCommunityAlarm() {
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null) await this.ctx.storage.setAlarm(Date.now() + 1000);
  }

  /** DO and D1 cannot share a transaction. Persist locally first, retry idempotently by message ID. */
  override async alarm() {
    // Reserve the next attempt before crossing the D1 boundary, including abrupt failures.
    await this.ctx.storage.setAlarm(Date.now() + 60_000);
    this.sql.exec('DELETE FROM community_push_outbox WHERE at < ?', Date.now() - 86400_000);
    const rows = this.sql
      .exec<Row>(
        `SELECT m.* FROM community_push_outbox q
      JOIN messages m ON m.id = q.id ORDER BY q.at LIMIT 50`,
      )
      .toArray();
    if (rows.length) {
      const recipients = await communityRecipients(this.env);
      const stmts = rows
        .filter((r) => r.hidden === 0)
        .flatMap((r) => {
          const m = toMessage(r);
          const event: CommunityEvent = {
            ...m,
            body: roomTag(this.ctx.id?.name) + m.body,
            type: 'chat',
            now: new Date(m.at).toISOString(),
          };
          return communityStatements(this.env, recipients, event);
        });
      if (stmts.length) {
        await this.env.DB.batch(stmts);
        await publishCommunityPush(
          this.env,
          rows.filter((r) => r.hidden === 0).map((r) => `admin-community-chat:${String(r.id)}`),
        );
      }
      this.ctx.storage.transactionSync(() => {
        for (const r of rows)
          this.sql.exec('DELETE FROM community_push_outbox WHERE id = ?', String(r.id));
      });
    }
    const [pending] = this.sql.exec<Row>('SELECT id FROM community_push_outbox LIMIT 1').toArray();
    if (!pending) {
      await this.ctx.storage.deleteAlarm();
      // A websocket write may have interleaved while deleting the old alarm.
      if (this.sql.exec<Row>('SELECT id FROM community_push_outbox LIMIT 1').toArray().length)
        await this.ensureCommunityAlarm();
    }
  }

  override webSocketClose(ws: WebSocket, code: number): void {
    // 1005(코드 없음)·1006(비정상)은 되돌려 보낼 수 없는 예약 코드다.
    ws.close(code === 1005 || code === 1006 ? 1000 : code);
    const att = ws.deserializeAttachment() as Attachment | null;
    this.markRead(att?.pid ?? att?.w?.profileId);
    const rest = this.ctx.getWebSockets().filter((s) => s !== ws);
    sendAll(rest, { t: 'online', n: rest.length });
  }

  /** T-11-693 운영 지표: 그 구간의 메시지 수와 쓴 사람 수(시각 인덱스 범위). 가린 메시지도 쓴 것으로 센다. */
  countBetween(startMs: number, endMs: number): { messages: number; writers: number } {
    const [row] = this.sql
      .exec<Row>(
        'SELECT count(*) messages, count(DISTINCT profile_id) writers FROM messages WHERE at >= ? AND at < ?',
        startMs,
        endMs,
      )
      .toArray();
    return { messages: Number(row?.messages ?? 0), writers: Number(row?.writers ?? 0) };
  }

  /** 가려지지 않은 메시지 한 줄(신고·차단 대상 확인). */
  message(id: string): StoredMessage | null {
    const [row] = this.sql
      .exec<Row>('SELECT * FROM messages WHERE id = ? AND hidden = 0', id)
      .toArray();
    return row ? toMessage(row) : null;
  }

  /**
   * T-11-277 슬랙 에이전트(@plan)가 읽는 최근 줄(오래된 순). 가린 줄 · 운영자 줄은 빼고 닉네임 · 표시 이름 없이
   * 작성자 프로필만 넘긴다(라우트가 가명으로 바꾼다).
   */
  recent(
    since: number,
    limit: number,
  ): { id: string; at: number; profileId: string; body: string }[] {
    return this.sql
      .exec<Row>(
        'SELECT id, at, profile_id, body FROM messages WHERE hidden = 0 AND admin = 0 AND at > ? ORDER BY at, rowid LIMIT ?',
        since,
        limit,
      )
      .toArray()
      .map((r) => ({
        id: String(r.id),
        at: Number(r.at),
        profileId: String(r.profile_id),
        body: String(r.body),
      }));
  }

  /** 메시지를 가리고 모두의 화면에서 뺀다. 이미 가렸거나 없으면 false. */
  hide(id: string): boolean {
    const { rowsWritten } = this.sql.exec(
      'UPDATE messages SET hidden = 1 WHERE id = ? AND hidden = 0',
      id,
    );
    if (!rowsWritten) return false;
    this.broadcast({ t: 'hide', id });
    return true;
  }

  /** 채팅 정지 — 그 사람의 열린 소켓을 읽기 전용으로 바꾼다. 바꾼 소켓 수를 돌려준다. */
  revoke(profileId: string): number {
    let n = 0;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att?.w?.profileId !== profileId) continue;
      ws.serializeAttachment({ ...att, w: null } satisfies Attachment);
      this.reject(ws, 'muted');
      n++;
    }
    return n;
  }

  private useTicket(id: string): ChatWriter | Reader | null {
    const [row] = this.sql
      .exec<{ writer: string; expires: number }>(
        'DELETE FROM tickets WHERE id = ? RETURNING writer, expires',
        id,
      )
      .toArray();
    return row && row.expires >= Date.now()
      ? (JSON.parse(row.writer) as ChatWriter | Reader)
      : null;
  }

  /**
   * 가려지지 않은 줄 CHAT_HISTORY개(오래된 순)와 그 이전 줄이 더 있는지. before(메시지 id)가 있으면 그 줄보다 이전
   * 줄(T-11-180 위로 올리기, 같은 시각이면 먼저 들어온 줄)이고, before가 지워졌으면 빈 페이지다.
   */
  private page(before?: string): {
    messages: ChatMessage[];
    more: boolean;
  } {
    const rows = this.sql
      .exec<Row>(
        `${WITH_REPLY} WHERE m.hidden = 0${
          before ? ' AND (m.at, m.rowid) < (SELECT at, rowid FROM messages WHERE id = ?)' : ''
        } ORDER BY m.at DESC, m.rowid DESC LIMIT ?`,
        ...(before ? [before] : []),
        CHAT_HISTORY + 1,
      )
      .toArray();
    const more = rows.length > CHAT_HISTORY;
    const messages = rows
      .slice(0, CHAT_HISTORY)
      .reverse()
      .map((r) => publicOf(toMessage(r)));
    return { messages, more };
  }

  private reject(ws: WebSocket, code: ChatRejectCode) {
    send(ws, JSON.stringify({ t: 'err', code } satisfies ChatServerEvent));
  }

  private broadcast(event: ChatServerEvent) {
    sendAll(this.ctx.getWebSockets(), event);
  }
}
