// T-11-875 새 승인 카드 · 새 사건을 외부 웹훅으로 알리기. 주소는 모두 가짜다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { postDeployCard } from './deploy.ts';
import type { Env } from './env.ts';
import type { Gh } from './github.ts';
import {
  claimWake,
  WAKE_HOUR_MAX,
  WAKE_INCIDENT_HOUR_MAX,
  type WakeEntry,
  type WakeKind,
  type WatchState,
} from './ledger.ts';
import { approvalWake, incidentWake, sendWake, WAKE_TIMEOUT_MS } from './orcaWake.ts';
import { watchStatus } from './team.ts';
import { fakeChat } from './testChat.ts';

afterEach(() => vi.unstubAllGlobals());

const NOW = Date.parse('2026-12-03T01:00:00Z');
const HOOK = 'https://hook.test/in/fake-secret';
const GUILD = { DISCORD_GUILD_ID: 'G1', APPROVAL_CHANNEL: 'CAPPR' };

/** 원장 대역: 알림 기록 · 승인 대기 · 서버 상태 감시만. */
const fakeBook = (w: WatchState = { bad: 0, fail: 0 }) => {
  const book = {
    log: [] as WakeEntry[],
    w,
    claimWake: async (id: string, kind: WakeKind, now: number) => {
      const r = claimWake(book.log, id, kind, now);
      book.log = r.log;
      return r.verdict;
    },
    pendingAdd: async () => undefined,
    watch: async () => book.w,
    setWatch: async (n: WatchState) => void (book.w = n),
    claimIncident: async () => true,
  };
  return book;
};
const envOf = (book: ReturnType<typeof fakeBook>, url?: string) =>
  ({
    ...GUILD,
    API_BASE: 'https://api.test',
    DESK_CHANNEL: 'CDESK',
    GITHUB_REPO: 'o/r',
    DISCORD: fakeChat,
    LEDGER: { idFromName: () => 'id', get: () => book },
    THREAD: { idFromName: () => 'id', get: () => ({ enqueue: async () => undefined }) },
    ...(url ? { ORCA_WEBHOOK_URL: url } : {}),
  }) as unknown as Env;

/** 전역 fetch 대역: 디스코드 글(`chat/…`)은 올린 것으로 답하고, 웹훅 호출은 모아 둔다. */
const stubFetch = (hook: (init: RequestInit) => Promise<Response> | Response = () => ok()) => {
  const hooks: { url: string; init: RequestInit }[] = [];
  const chats: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    if (url.startsWith('chat/')) {
      chats.push(url);
      return Response.json({ ok: true, ts: '9001' });
    }
    hooks.push({ url, init });
    return hook(init);
  });
  return { hooks, chats };
};
const ok = () => new Response('', { status: 200 });
const noTag = (async () => ({ data: {} })) as unknown as Gh;
const slowBuckets = (async () =>
  Response.json({
    data: {
      buckets: [10, 5].map((min) => ({
        at: new Date(NOW - min * 60_000).toISOString(),
        requests: 500,
        avgMs: 1200,
        slow: 100,
        errors: 0,
      })),
    },
  })) as unknown as typeof fetch;

describe('주소가 없을 때', () => {
  it('아무것도 부르지 않고 원장도 건드리지 않는다', async () => {
    const book = fakeBook();
    const { hooks } = stubFetch();
    const body = approvalWake(GUILD, 'merge', 'dev', '9001', 'PR #12', NOW);
    expect(await sendWake(envOf(book), body, NOW)).toBe('off');
    expect(hooks).toHaveLength(0);
    expect(book.log).toHaveLength(0);
  });

  it('승인 카드 · 사건은 지금처럼 올라간다', async () => {
    const book = fakeBook();
    const { hooks, chats } = stubFetch();
    const r = await postDeployCard(envOf(book), noTag, 'abcdef1234567');
    expect(r.posted).toBe(true);
    expect(await watchStatus(envOf(book), NOW, slowBuckets)).toBe('incident');
    expect(chats).toEqual(['chat/chat.postMessage']);
    expect(hooks).toHaveLength(0);
  });
});

describe('승인 카드', () => {
  it('새 카드를 올리면 종류 · 역할 · 링크 · 고정 id를 한 번 보낸다', async () => {
    const book = fakeBook();
    const { hooks } = stubFetch();
    await postDeployCard(envOf(book, HOOK), noTag, 'abcdef1234567');
    expect(hooks).toHaveLength(1);
    expect(hooks[0]!.url).toBe(HOOK);
    expect(hooks[0]!.init.method).toBe('POST');
    expect(hooks[0]!.init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(String(hooks[0]!.init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      v: 1,
      source: 'offside-agents',
      kind: 'approval',
      sub: 'deploy',
      role: 'dev',
      title: '운영 배포 승인 abcdef1',
      url: 'https://discord.com/channels/G1/CAPPR/9001',
      id: 'approval:9001',
    });
    expect(Number.isNaN(Date.parse(String(body.at)))).toBe(false);
    expect(Object.keys(body).sort()).toEqual(
      ['at', 'id', 'kind', 'role', 'source', 'sub', 'title', 'url', 'v'].sort(),
    );
  });

  it('세부 종류마다 정해진 제목만 쓴다', () => {
    const title = (sub: Parameters<typeof approvalWake>[1], ref = '') =>
      approvalWake(GUILD, sub, 'plan', '1', ref, NOW).title;
    expect(title('merge', 'PR #1341')).toBe('머지 승인 PR #1341');
    expect(title('start')).toBe('작업 시작 승인');
    expect(title('review_reply')).toBe('스토어 리뷰 답글 승인');
    expect(title('support_reply')).toBe('고객 문의 답장 승인');
  });
});

describe('사건', () => {
  it('서버 상태 감시가 사건을 열면 채널 링크로 알린다', async () => {
    const book = fakeBook();
    const { hooks } = stubFetch();
    expect(await watchStatus(envOf(book, HOOK), NOW, slowBuckets)).toBe('incident');
    expect(hooks).toHaveLength(1);
    expect(JSON.parse(String(hooks[0]!.init.body))).toMatchObject({
      kind: 'incident',
      sub: 'watch',
      role: 'ops',
      title: '서버 상태 사건: 느림',
      url: 'https://discord.com/channels/G1/CDESK',
      id: `incident:watch:${NOW}`,
    });
  });

  it('경보에서 넘어온 사건은 그 스레드 링크와 스레드 id를 쓴다', () => {
    expect(
      incidentWake(GUILD, 'alert', { id: 'incident:77', channel: 'CAL', ts: '77' }, NOW),
    ).toEqual({
      v: 1,
      source: 'offside-agents',
      kind: 'incident',
      sub: 'alert',
      role: 'ops',
      title: '경보에서 넘어온 사건',
      url: 'https://discord.com/channels/G1/CAL/77',
      id: 'incident:77',
      at: '2026-12-03T01:00:00.000Z',
    });
  });
});

describe('중복 · 상한', () => {
  it('같은 id는 한 번만 보낸다', async () => {
    const book = fakeBook();
    const { hooks } = stubFetch();
    const env = envOf(book, HOOK);
    const body = approvalWake(GUILD, 'merge', 'dev', '9001', 'PR #12', NOW);
    expect(await sendWake(env, body, NOW)).toBe('sent');
    expect(await sendWake(env, body, NOW + 60_000)).toBe('dup');
    expect(hooks).toHaveLength(1);
  });

  it('한 시간에 사건은 정해진 수까지만, 전체도 상한이 있다', async () => {
    const book = fakeBook();
    const { hooks } = stubFetch();
    const env = envOf(book, HOOK);
    const incident = (n: number, at: number) =>
      sendWake(
        env,
        incidentWake(GUILD, 'alert', { id: `incident:${n}`, channel: 'C', ts: `${n}` }),
        at,
      );
    for (let i = 0; i < WAKE_INCIDENT_HOUR_MAX; i++) expect(await incident(i, NOW)).toBe('sent');
    expect(await incident(90, NOW + 1)).toBe('capped');
    // 사건 상한에 걸려도 승인 카드는 나간다.
    expect(await sendWake(env, approvalWake(GUILD, 'start', 'plan', 'a0'), NOW + 2)).toBe('sent');
    // 한 시간이 지나면 다시 나간다.
    expect(await incident(91, NOW + 3600_000)).toBe('sent');
    expect(hooks).toHaveLength(WAKE_INCIDENT_HOUR_MAX + 2);

    let log: WakeEntry[] = [];
    for (let i = 0; i < WAKE_HOUR_MAX; i++)
      log = claimWake(log, `approval:${i}`, 'approval', NOW).log;
    expect(log).toHaveLength(WAKE_HOUR_MAX);
    expect(claimWake(log, 'approval:x', 'approval', NOW).verdict).toBe('capped');
    expect(claimWake(log, 'approval:x', 'approval', NOW + 3600_000).verdict).toBe('send');
  });
});

describe('실패 · 시간 초과', () => {
  const silence = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

  it('웹훅이 5xx여도 카드는 올라가고 던지지 않으며 다시 보내지 않는다', async () => {
    const book = fakeBook();
    const logged = silence();
    const { hooks, chats } = stubFetch(() => new Response('', { status: 500 }));
    const env = envOf(book, HOOK);
    const r = await postDeployCard(env, noTag, 'abcdef1234567');
    expect(r.posted).toBe(true);
    expect(chats).toHaveLength(1);
    expect(hooks).toHaveLength(1);
    expect(await sendWake(env, approvalWake(GUILD, 'deploy', 'dev', '9001'), NOW)).toBe('dup');
    expect(JSON.stringify(logged.mock.calls)).not.toContain('hook.test');
    logged.mockRestore();
  });

  it('시간 안에 답이 없으면 끊고 failed로 끝낸다(주소는 로그에 남기지 않는다)', async () => {
    vi.useFakeTimers();
    try {
      const book = fakeBook();
      const logged = silence();
      // 신호가 끊길 때까지 답하지 않는 웹훅. 오류 글에 주소를 넣어 로그에 새지 않는지 본다.
      stubFetch(
        (init) =>
          new Promise<Response>((_, reject) => {
            const fail = () => reject(new Error(`timeout calling ${HOOK}`));
            init.signal?.addEventListener('abort', fail);
            setTimeout(fail, WAKE_TIMEOUT_MS);
          }),
      );
      const sent = sendWake(envOf(book, HOOK), approvalWake(GUILD, 'start', 'plan', '5'), NOW);
      await vi.advanceTimersByTimeAsync(WAKE_TIMEOUT_MS);
      expect(await sent).toBe('failed');
      expect(JSON.stringify(logged.mock.calls)).not.toContain('hook.test');
      logged.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  it('원장이 실패해도 던지지 않는다', async () => {
    const logged = silence();
    const { hooks } = stubFetch();
    const env = {
      ...GUILD,
      ORCA_WEBHOOK_URL: HOOK,
      LEDGER: {
        idFromName: () => 'id',
        get: () => ({ claimWake: () => Promise.reject(new Error('x')) }),
      },
    } as unknown as Env;
    expect(await sendWake(env, approvalWake(GUILD, 'start', 'plan', '5'), NOW)).toBe('failed');
    expect(hooks).toHaveLength(0);
    logged.mockRestore();
  });
});

describe('개인정보', () => {
  it('제목에는 정해진 낱말과 PR 번호 · 커밋 앞자리만 들어간다', () => {
    const leaks = [
      'user@example.com 환불 문의',
      '별점 1점 리뷰: 최악이에요',
      'prf_4ded04f6',
      'PR #12 <b>',
    ];
    for (const ref of leaks) {
      const body = approvalWake(GUILD, 'support_reply', 'plan', '9001', ref, NOW);
      expect(body.title).toBe('고객 문의 답장 승인');
      expect(JSON.stringify(body)).not.toContain(ref);
    }
    const body = incidentWake(
      GUILD,
      'watch',
      { id: 'incident:watch:1', channel: 'C', detail: 'user@example.com' as never },
      NOW,
    );
    expect(body.title).toBe('서버 상태 사건');
  });
});
