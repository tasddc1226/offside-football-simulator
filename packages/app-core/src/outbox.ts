// ───────── 플레이 데이터 업로드 아웃박스 (T-9-009) ─────────
// 커리어 요약 + 시즌 이벤트 로그를 서버(D1)에 올리는 네트워킹 코드를 게임 로직에서 분리한 작은
// 모듈이다. `@offside/contracts`는 타입만 가져온다(런타임 zod 값 import 없음 — type-only import는
// 컴파일 시 제거돼 번들 비용이 없다). 웹은 동적 import로만 불러 메인 청크를 무겁게 하지 않는다.
// 실패는 절대 게임 루프로 throw하지 않는다 — 실패해도 게임은 그대로 진행돼야 한다(fire-and-forget).
// T-11-002 웹·앱 공용. 서버 주소·인증(웹 쿠키 / 앱 Bearer)·UI 알림은 configureOutbox로 클라이언트가 넣는다.
import type {
  PutCareerSeasonBody,
  PutRetirementBody,
  RetiredNumberMiss,
  RetiredNumberResult,
} from '@offside/contracts';
import { SEASON_GAUGE } from '@offside/contracts/season-gauge';
import { notePassRetired } from './passNudge.js';
import { noteStampResult } from './completionStamp.js';
import { markAchDirty } from './achDirty.js';
import { apiAuth, apiBaseUrl, clearApiCache, fetchWithTimeout, noteSession } from './api/client.js';
import { retiredNumberProgressSynced } from './api/retiredNumberProgress.js';
import {
  loadOutbox,
  loadRejected,
  markSending,
  saveOutbox,
  saveRejected,
  persistUpload,
  type OutboxItem,
  type UploadRejection,
} from './outboxStore.js';
export type { OutboxItem, UploadStatus, RejectReason } from './outboxStore.js';
export { retirementUploadStatus, onUploadStatus } from './outboxStore.js';

/** T-11-182 못 보낸 항목이 남으면 앱이 켜져 있는 동안 이 간격으로 다시 보낸다(마지막 값에서 멈춘다). */
const RETRY_MS = [30_000, 60_000, 120_000, 300_000] as const;
/** T-11-301 업로드 요청 하나가 응답 없이 매달릴 수 있는 최대 시간(시즌 이벤트 로그는 수십 KB라 API 기본값보다 길다). */
const UPLOAD_TIMEOUT_MS = 20_000;
/** T-11-301 한 회차가 한 항목에서 이보다 오래 멈춰 있으면 매달린 것으로 보고 다음 flush가 새 회차를 연다(앱 복귀 flush가 실제로 다시 보낸다).
 * 항목을 하나 보낼 때마다 다시 잰다 — 회차 전체 시간으로 재면 큐가 길 때(요청당 2초면 31건부터) 멀쩡한 회차가 매달린 것으로 보여
 * 새 회차가 겹쳐 열리고 같은 시즌이 여러 번 나갔다. */
const STALE_RUN_MS = 60_000;

/**
 * T-10-076 영구결번 심사 결과 이벤트. result가 null이면 자격 없음.
 * T-11-029 serviceSeason은 서버가 정한 선수의 시즌(0 = 프리시즌, 휴식기에 올라왔으면 null, 옛 응답엔 없다).
 */
export type RetiredNumberEvent = {
  careerId: string;
  result: RetiredNumberResult | null;
  serviceSeason?: number | null;
  title?: string | null;
  /** T-11-180 결번을 못 받은 이유(기준의 절반 이상일 때만, 옛 응답엔 없다). */
  miss?: RetiredNumberMiss;
};

/** 클라이언트가 넣는 UI 알림(서버 주소·인증은 api/client의 configureApi를 따른다). */
export interface OutboxHost {
  /** T-10-013 다른 계정 소유라 서버가 거절한 항목. */
  onConflict?(items: OutboxItem[]): void;
  /** T-10-076 은퇴 응답의 영구결번 심사 결과. */
  onRetiredNumber?(ev: RetiredNumberEvent): void;
}
let host: OutboxHost = {};
export function configureOutbox(h: OutboxHost): void {
  host = h;
}

/* T-11-182 은퇴 기록이 서버에 올라간 뒤 알릴 곳(구단주 화면이 넣을 수 있는 선수 목록을 다시 받는다). */
const retiredListeners = new Set<() => void>();
/** 한 회차에 은퇴 기록이 하나라도 올라가면 fn을 한 번 부른다(여러 건이어도 다시 받기는 한 번). 해제 함수를 돌려준다. */
export function onRetirementSynced(fn: () => void): () => void {
  retiredListeners.add(fn);
  return () => void retiredListeners.delete(fn);
}

function pathFor(item: OutboxItem): string {
  return item.kind === 'season'
    ? `/v1/careers/${item.careerId}/seasons/${item.year}`
    : `/v1/careers/${item.careerId}/retirement`;
}

/** GET /v1/profile을 먼저 호출해 세션·익명 프로필이 있는지 확인한다(account.ts와 같은 흐름 — 실패해도
 * throw하지 않는다). 쿠키가 없으면 이 호출이 새로 발급한다. */
let profileReady = false;

async function ensureProfile(): Promise<boolean> {
  // 페이지당 한 번만 확인한다 — 세션이 한번 확인되면 이후 flush는 추가 GET 없이 보낸다.
  if (profileReady) return true;
  try {
    const res = await fetchWithTimeout(`${apiBaseUrl()}/v1/profile`, {
      method: 'GET',
      ...apiAuth(),
    });
    profileReady = res.ok;
    if (res.ok) noteSession(true);
    return res.ok;
  } catch {
    return false;
  }
}

/** T-11-1004 은퇴 응답의 완주 도장 결과를 기기에 남기고, T-10-076 영구결번 심사 결과를 UI에 알린다(배포 전 서버 응답엔 필드가 없어 알리지 않는다). */
async function announceRetirement(careerId: string, res: Response): Promise<void> {
  const body = (await res.json().catch(() => null)) as {
    data?: {
      retiredNumber?: RetiredNumberResult | null;
      retiredNumberMiss?: RetiredNumberMiss;
      serviceSeason?: number | null;
      title?: string | null;
      stamp?: unknown;
    };
  } | null;
  // 큐에서 빠지기 전에 남겨야 은퇴 화면이 업로드 끝 알림(onUploadStatus)에서 바로 읽는다.
  noteStampResult(careerId, body?.data?.stamp);
  const result = body?.data?.retiredNumber;
  if (result === undefined) return;
  const serviceSeason = body?.data?.serviceSeason;
  host.onRetiredNumber?.({
    careerId,
    result,
    ...(serviceSeason !== undefined ? { serviceSeason } : {}),
    ...(body?.data?.title !== undefined ? { title: body.data.title } : {}),
    ...(body?.data?.retiredNumberMiss ? { miss: body.data.retiredNumberMiss } : {}),
  });
}

/** retry: 이 커리어만 다음 회차로 미룬다(5xx). abort: 이번 회차를 멈춘다(오프라인·세션 만료 — 뒤 항목도 같은 결과다).
 * T-11-433 drop은 서버가 돌려준 거절 사유를 함께 돌려준다(은퇴 화면 · 공유 링크가 이유를 보여 준다). */
type SendResult = 'ok' | 'retry' | 'abort' | 'conflict' | { drop: UploadRejection };

/** 4xx 응답 본문에서 오류 코드와 details.reason만 꺼낸다(메시지·값은 남기지 않는다). */
async function rejectionOf(res: Response): Promise<UploadRejection> {
  const body = (await res.json().catch(() => null)) as {
    error?: { code?: unknown; details?: { reason?: unknown } };
  } | null;
  const code = body?.error?.code;
  const reason = body?.error?.details?.reason;
  return {
    status: res.status,
    ...(typeof code === 'string' ? { code } : {}),
    ...(typeof reason === 'string' ? { reason } : {}),
    at: Date.now(),
  };
}

/** 거절 기록을 남긴다. 같은 기록(은퇴는 커리어, 시즌은 커리어 · 연도)의 지난 거절은 새 본문 · 사유로 바꾼다. */
const slotOf = (i: OutboxItem) => `${i.kind}:${i.careerId}:${i.kind === 'season' ? i.year : ''}`;
function quarantine(item: OutboxItem, rejected: UploadRejection): boolean {
  const slot = slotOf(item);
  const items = loadRejected().filter((i) => slotOf(i) !== slot);
  items.push({ ...item, rejected });
  return saveRejected(items);
}

/** 은퇴가 올라가면 그 커리어의 지난 은퇴 거절 기록을 지운다(이름 공개를 끄고 다시 올린 경우 등). */
function clearRetirementRejections(careerId: string): void {
  const items = loadRejected();
  const kept = items.filter((i) => !(i.kind === 'retirement' && i.careerId === careerId));
  if (kept.length !== items.length) saveRejected(kept);
}

async function sendItem(item: OutboxItem): Promise<SendResult> {
  try {
    const { headers, ...auth } = apiAuth();
    const body = JSON.stringify(item.body);
    const res = await fetchWithTimeout(
      `${apiBaseUrl()}${pathFor(item)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(item.kind === 'season' && item.revision
            ? { 'X-Upload-Revision': String(item.revision) }
            : {}),
          ...headers,
        },
        body,
        ...auth,
        // Browsers reject keepalive bodies above 64 KiB. The durable queue survives closure.
        // Three UTF-8 bytes per UTF-16 code unit is a safe upper bound, including surrogate pairs.
        // Avoid requiring TextEncoder in older native JS runtimes.
        keepalive: body.length <= 20_000,
      },
      UPLOAD_TIMEOUT_MS,
    );
    if (res.ok) {
      // 은퇴가 올라가면 명예의 전당 · 내 선수 메모가 낡는다(T-10-015).
      if (item.kind === 'retirement') {
        clearApiCache();
        markAchDirty(); // T-11-034 은퇴로 오른 업적을 다음 화면에서 알린다.
        await announceRetirement(item.careerId, res);
      }
      return 'ok';
    }
    // T-10-013: 다른 계정 소유 커리어. 버리되 UI에 알린다(이 계정으로 이어서 기록할지 고르게).
    const rejection =
      res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 429
        ? await rejectionOf(res)
        : null;
    if (rejection?.code === 'CAREER_OWNER_MISMATCH') return 'conflict';
    // 4xx(검증 실패·409 소유권 충돌 포함)는 재시도해도 같은 결과이므로 버린다. 429(업로드 한도)는 시간이 지나면 풀리므로 큐에 남긴다.
    // T-11-182 한도는 한 시간 창이라 짧은 간격으로 다시 보내 봐야 또 막힌다 — 다음 재시도를 가장 긴 간격으로 미룬다.
    if (res.status === 503) {
      const seconds = Number(res.headers?.get('Retry-After'));
      if (Number.isFinite(seconds) && seconds > 0) {
        overloadedUntil = Date.now() + Math.min(seconds, 300) * 1000;
        return 'abort';
      }
    }
    if (res.status === 429) retryStep = RETRY_MS.length - 1;
    if (res.status >= 500 || res.status === 429) return 'retry';
    // 세션 만료: 다음 flush에서 프로필을 다시 확인하고 재시도한다(버리지 않는다).
    if (res.status === 401) {
      profileReady = false;
      return 'abort';
    }
    return { drop: rejection ?? { status: res.status, at: Date.now() } };
  } catch {
    // 브라우저가 오프라인이라고 알려 주면 뒤 항목도 같다 — 회차를 멈춘다. 그 밖의 예외(한 항목에서만 나는
    // 오류일 수 있다)와 시간 초과는 그 커리어만 미뤄 다른 커리어의 업로드를 막지 않는다.
    return (globalThis.navigator as { onLine?: boolean } | undefined)?.onLine === false
      ? 'abort'
      : 'retry';
  }
}

/** 큐 항목 하나를 가리키는 키. revision은 큐에 넣을 때마다 새로 붙는다(옛 저장값엔 없어 본문 전체로 견준다). */
const keyOf = (i: OutboxItem) => (i.revision ? `${slotOf(i)}#${i.revision}` : JSON.stringify(i));
/** 지금 보내는 중인 항목과 보내기 시작한 때. 회차가 겹쳐도 같은 항목을 두 번 보내지 않게 한다. */
const inFlight = new Map<string, { at: number }>();
/** 큐에서 항목을 뺀 횟수. 회차가 목록을 읽은 뒤 다른 회차가 뺀 것이 있는지 견준다. */
let settles = 0;

let running: Promise<void> | null = null;
let runningSince = 0;
let runId = 0;
let again = false;

/** 큐를 순서대로 전송한다. 네트워크 오류·5xx는 큐에 남겨 다음 flush에서 재시도하고, 4xx는 큐에서 빼
 * 사유와 함께 거절 기록(ft_outbox:rejected)에 남긴다(T-11-433 은퇴 화면이 읽는다). 진행 중에 다시 부르면(전송 중 새 항목 enqueue 등) 지금 회차가 끝난 뒤 한 번 더
 * 돌리고, 호출한 쪽은 그 회차까지 끝나기를 기다린다.
 * T-11-301 회차가 STALE_RUN_MS보다 오래 돌고 있으면 매달린 것으로 보고 새 회차를 연다 — 요청마다 시간 상한이
 * 있어도 런타임이 abort를 무시하면 영원히 끝나지 않을 수 있고, 그 약속에 묶이면 앱을 완전히 다시 켤 때까지
 * 시즌·은퇴 기록이 하나도 안 올라갔다. 옛 회차가 나중에 끝나도 새 회차의 상태를 건드리지 않는다.
 * 옛 회차가 아직 보내는 중인 항목은 새 회차가 건너뛰고, 올라간 항목은 그때그때 큐에서 빠져 다시 나가지 않는다. */
let overloadedUntil = 0;
export function flushOutbox(): Promise<void> {
  if (Date.now() < overloadedUntil) {
    scheduleRetry();
    return Promise.resolve();
  }
  if (running && Date.now() - runningSince < STALE_RUN_MS) {
    again = true;
    return running;
  }
  const id = ++runId;
  runningSince = Date.now();
  const run = (async () => {
    const syncedSeasons = new Set<string>();
    try {
      do {
        again = false;
        await flushOnce(syncedSeasons, () => {
          if (runId === id) runningSince = Date.now();
        });
      } while (again && runId === id && Date.now() >= overloadedUntil);
    } finally {
      if (runId === id) running = null;
    }
    for (const careerId of syncedSeasons) retiredNumberProgressSynced(careerId);
    if (runId === id) scheduleRetry();
  })();
  running = run;
  return run;
}

/** T-11-301 사용자가 "다시 올리기"를 눌렀을 때. 기다리던 재시도 타이머를 지우고 바로 한 회차 돈다.
 * 돌고 있는 회차가 있으면 그 회차를 기다리고, 매달린 회차는 flushOutbox가 새로 연다. */
export function retryOutboxNow(): Promise<void> {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  retryStep = 0;
  return flushOutbox();
}

/* T-11-182 다시 보내는 때가 앱 시작·복귀뿐이라, 한도(429)·5xx·끊김으로 남은 은퇴 기록이 다시 켤 때까지
 * 서버에 없어 구단주 화면에서 선수가 안 보였다. 큐가 남으면 간격을 늘려 가며 다시 보내고, 비면 처음 간격으로 돌린다. */
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryStep = 0;
function scheduleRetry(): void {
  if (!loadOutbox().length) {
    retryStep = 0;
    return;
  }
  if (retryTimer) return;
  const base = RETRY_MS[Math.min(retryStep++, RETRY_MS.length - 1)]!;
  const ms = Math.round(Math.max(base, overloadedUntil - Date.now()) * (1 + Math.random() * 0.2));
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flushOutbox();
  }, ms);
}

async function flushOnce(syncedSeasons: Set<string>, beat: () => void): Promise<void> {
  try {
    const items = loadOutbox();
    if (!items.length) return;
    // Retry the durable write before attempting delivery. A reload must not lose a new item.
    if (!saveOutbox(items)) return;
    const profileOk = await ensureProfile();
    if (!profileOk) return; // 세션 확인 실패 — 큐는 그대로 두고 다음 기회에 다시 시도한다.

    // 이 목록을 읽은 뒤 다른 회차가 큐에서 뺀 것이 있으면 목록이 낡았다(매달렸다 뒤늦게 깨어난 회차 포함).
    const settlesAtLoad = settles;
    let mine = 0;
    const conflicts: OutboxItem[] = [];
    let retired = false;
    // T-11-770c 서버에 올라간 은퇴 가운데 시즌 패스 진행도에 드는 것(끝까지 뛴 커리어) 수.
    let fullRetired = 0;
    // T-10-045: 한 커리어의 항목은 순서대로만 보낸다. 첫 시즌 PUT이 재시도 대상인데 은퇴를 이어서 보내면
    // 서버에 커리어가 아직 없어 400(CAREER_NOT_FOUND)으로 버려진다 — 그 커리어의 뒤 항목은 다음 회차로 미룬다.
    const blocked = new Set<string>();
    try {
      for (const item of items) {
        if (blocked.has(item.careerId)) continue;
        const key = keyOf(item);
        // 다른 회차가 보내는 중이면 건너뛴다(그 커리어의 뒤 항목도 순서를 지켜 미룬다). 오래 매달린 요청은 다시 보낸다.
        const other = inFlight.get(key);
        if (other && Date.now() - other.at < STALE_RUN_MS) {
          blocked.add(item.careerId);
          continue;
        }
        // 다른 회차가 이미 끝낸 항목은 보내지 않는다(목록이 낡았을 때만 큐를 다시 읽는다).
        if (settles - settlesAtLoad !== mine && !loadOutbox().some((i) => keyOf(i) === key))
          continue;
        const claim = { at: Date.now() };
        inFlight.set(key, claim);
        beat();
        markSending(item.careerId);
        let result: SendResult;
        try {
          result = await sendItem(item);
        } finally {
          if (inFlight.get(key) === claim) inFlight.delete(key);
        }
        if (result === 'abort') break;
        if (result === 'retry') {
          blocked.add(item.careerId);
          continue;
        }
        if (typeof result === 'object') {
          if (!quarantine(item, result.drop)) continue;
          console.warn('[outbox] rejected; record quarantined', item.kind, result.drop.status);
        }
        // 끝낸(보냄·버림·충돌) 항목은 바로 큐에서 뺀다. 회차가 끝날 때 한꺼번에 빼면 그 사이에 열린 회차가 같은 항목을
        // 다시 보낸다. T-10-034: 시작할 때 읽은 목록으로 덮어쓰지 않고 지금 큐에서 이 항목만 뺀다(전송 중 enqueue 보존).
        const queued = loadOutbox();
        const rest = queued.filter((i) => keyOf(i) !== key);
        // 매달렸던 요청이 뒤늦게 끝났는데 다른 회차가 이미 올리고 뺐으면 뒤처리(알림 · 진행도)를 다시 하지 않는다.
        if (rest.length === queued.length) continue;
        saveOutbox(rest);
        settles++;
        mine++;
        if (result === 'conflict') {
          const conflict = { ...item };
          delete conflict.revision;
          conflicts.push(conflict);
          // T-11-433 다른 계정 소유라 못 올린 은퇴도 은퇴 화면에 이유를 보여 준다(본문은 이미 기기 세이브에 있다).
          if (item.kind === 'retirement')
            quarantine(item, { status: 409, code: 'CAREER_OWNER_MISMATCH', at: Date.now() });
        } else if (result === 'ok' && item.kind === 'retirement') {
          retired = true;
          if (item.body.retireAge >= SEASON_GAUGE.fullAge) fullRetired++;
          clearRetirementRejections(item.careerId);
        } else if (result === 'ok' && item.kind === 'season') syncedSeasons.add(item.careerId);
      }
    } finally {
      markSending(null);
    }
    if (conflicts.length) host.onConflict?.(conflicts);
    // 큐에서 뺀 뒤에 알린다 — 받는 쪽이 pendingRetirementIds를 다시 읽어도 이미 빠져 있다.
    if (retired) for (const fn of retiredListeners) fn();
    if (fullRetired) notePassRetired(fullRetired);
  } catch (err) {
    console.error('[outbox] flush 실패', err);
  }
}

function enqueue(item: OutboxItem): boolean {
  const saved = persistUpload(item);
  void flushOutbox();
  return saved;
}

/** T-10-013. 아직 서버에 못 보낸 은퇴 기록의 커리어 ID(명예의 전당 '내 선수'가 계정 목록에 잠깐 더한다). */
export function pendingRetirementIds(): Set<string> {
  return new Set(loadOutbox().flatMap((i) => (i.kind === 'retirement' ? [i.careerId] : [])));
}

export function enqueueSeason(careerId: string, year: number, body: PutCareerSeasonBody): boolean {
  return enqueue({ kind: 'season', careerId, year, body });
}

export function enqueueRetirement(careerId: string, body: PutRetirementBody): boolean {
  return enqueue({ kind: 'retirement', careerId, body });
}
