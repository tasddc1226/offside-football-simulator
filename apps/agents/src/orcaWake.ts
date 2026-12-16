// T-11-875 바로 알아야 할 것(새 승인 카드 · 새 사건)을 외부 웹훅 하나로 알린다. 받는 쪽은 Orca 봇의 웹훅 자동화다.
// 비밀값 ORCA_WEBHOOK_URL이 없으면 아무 일도 하지 않는다. 주소가 곧 인증이라 코드 · 로그 · 오류 문구에 남기지 않는다.
// 본문에는 종류 이름 · 번호 · 디스코드 링크만 넣고, 유저 글이 섞일 수 있는 제목(작업 이름 · 리뷰 · 문의 · 경보 원문)은 넣지 않는다.
import { threadLink } from './chat.ts';
import type { Env, Role } from './env.ts';
import { ledger, type WakeKind } from './ledger.ts';

export type ApprovalSub = 'merge' | 'deploy' | 'start' | 'review_reply' | 'support_reply';
export type IncidentSub = 'watch' | 'alert';
/** 서버 상태 감시가 연 사건의 판정(정해진 낱말만). */
export type WatchDetail = '오류' | '느림' | '상태 주소 읽기 실패';

export type WakeBody = {
  v: 1;
  source: 'offside-agents';
  kind: WakeKind;
  sub: ApprovalSub | IncidentSub;
  role: Role;
  title: string;
  url: string;
  id: string;
  at: string;
};

export type WakeResult = 'off' | 'sent' | 'dup' | 'capped' | 'failed';

/** 웹훅이 느려도 에이전트 일을 이만큼만 붙잡는다. */
export const WAKE_TIMEOUT_MS = 3_000;

const APPROVAL_TITLE: Record<ApprovalSub, string> = {
  merge: '머지 승인',
  deploy: '운영 배포 승인',
  start: '작업 시작 승인',
  review_reply: '스토어 리뷰 답글 승인',
  support_reply: '고객 문의 답장 승인',
};
const INCIDENT_TITLE: Record<IncidentSub, string> = {
  watch: '서버 상태 사건',
  alert: '경보에서 넘어온 사건',
};
/** 제목 뒤에 붙여도 되는 것: PR 번호 · 커밋 앞 7자뿐이다. */
const SAFE_REF = /^(PR #\d{1,7}|[0-9a-f]{7})$/;
const WATCH_DETAILS: readonly string[] = ['오류', '느림', '상태 주소 읽기 실패'];

const channelLink = (env: Pick<Env, 'DISCORD_GUILD_ID'>, channel: string) =>
  `https://discord.com/channels/${env.DISCORD_GUILD_ID}/${channel}`;

/** 새 승인 카드의 본문. ref는 `PR #123` · 커밋 앞 7자만 받고 다른 글자는 버린다. */
export function approvalWake(
  env: Pick<Env, 'DISCORD_GUILD_ID' | 'APPROVAL_CHANNEL'>,
  sub: ApprovalSub,
  role: Role,
  ts: string,
  ref = '',
  now = Date.now(),
): WakeBody {
  return {
    v: 1,
    source: 'offside-agents',
    kind: 'approval',
    sub,
    role,
    title: SAFE_REF.test(ref) ? `${APPROVAL_TITLE[sub]} ${ref}` : APPROVAL_TITLE[sub],
    url: threadLink(env, env.APPROVAL_CHANNEL, ts),
    id: `approval:${ts}`,
    at: new Date(now).toISOString(),
  };
}

/** 새 사건의 본문. 글이 아직 없으면(서버 상태 감시) 채널 링크를 넣는다. */
export function incidentWake(
  env: Pick<Env, 'DISCORD_GUILD_ID'>,
  sub: IncidentSub,
  o: { id: string; channel: string; ts?: string; detail?: WatchDetail },
  now = Date.now(),
): WakeBody {
  const detail = o.detail && WATCH_DETAILS.includes(o.detail) ? `: ${o.detail}` : '';
  return {
    v: 1,
    source: 'offside-agents',
    kind: 'incident',
    sub,
    role: 'ops',
    title: `${INCIDENT_TITLE[sub]}${detail}`,
    url: o.ts ? threadLink(env, o.channel, o.ts) : channelLink(env, o.channel),
    id: o.id,
    at: new Date(now).toISOString(),
  };
}

/**
 * 웹훅을 한 번 부른다. 던지지 않는다: 주소가 없으면 'off', 이미 보낸 id면 'dup', 한 시간 상한을 넘으면 'capped',
 * 응답이 2xx가 아니거나 시간 안에 안 오면 'failed'(다시 보내지 않는다. 놓친 것은 아침 요약이 다룬다).
 */
export async function sendWake(
  env: Env,
  body: WakeBody,
  now = Date.now(),
  fetcher: typeof fetch = fetch,
): Promise<WakeResult> {
  const url = env.ORCA_WEBHOOK_URL;
  if (!url) return 'off';
  try {
    const verdict = await ledger(env).claimWake(body.id, body.kind, now);
    if (verdict !== 'send') return verdict;
    const r = await fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WAKE_TIMEOUT_MS),
    });
    await r.body?.cancel().catch(() => undefined);
    if (r.ok) return 'sent';
    console.error('orca wake failed', body.kind, r.status);
  } catch (e) {
    // 오류 글에는 주소가 들어 있을 수 있어 이름만 남긴다.
    console.error('orca wake failed', body.kind, e instanceof Error ? e.name : 'error');
  }
  return 'failed';
}

/** 새 승인 카드를 올린 뒤 부른다(카드 고치기 · 승인 대기 묶음에서는 부르지 않는다). */
export const wakeApproval = (env: Env, sub: ApprovalSub, role: Role, ts: string, ref = '') =>
  env.ORCA_WEBHOOK_URL
    ? sendWake(env, approvalWake(env, sub, role, ts, ref))
    : Promise.resolve<WakeResult>('off');

/** 사건을 새로 열 때 부른다(단순 경보 · 복구 안내에서는 부르지 않는다). */
export const wakeIncident = (
  env: Env,
  sub: IncidentSub,
  o: { id: string; channel: string; ts?: string; detail?: WatchDetail },
) =>
  env.ORCA_WEBHOOK_URL
    ? sendWake(env, incidentWake(env, sub, o))
    : Promise.resolve<WakeResult>('off');
