import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  runMarketMutation,
  unlistOnce,
  type MarketMutationError,
  type MarketMutationResult,
} from './marketMutation.js';
import type { MarketListing } from './api/market.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
function setup() {
  const events: unknown[] = [];
  const listing = { id: 'sent-listing' } as MarketListing;
  const host = {
    sent: listing,
    setBusy: (value: boolean) => events.push(['busy', value]),
    setError: (value: string | null) => events.push(['error', value]),
    settleStale: async (sent: MarketListing | null, error: MarketMutationError) => {
      events.push(['stale', sent, error.reason]);
    },
    clearAfterSuccess: () => {
      events.push('clear');
    },
    notify: (message: string) => {
      events.push(['notify', message]);
    },
    refresh: async () => {
      events.push('refresh');
    },
  };
  return { events, listing, host };
}

describe('market mutation UI ordering', () => {
  it('unlocks, clears selection and notifies before awaiting the success refresh', async () => {
    const { events, host } = setup();
    const refresh = deferred<void>();
    host.refresh = () => {
      events.push('refresh');
      return refresh.promise;
    };
    let finished = false;
    const result = runMarketMutation(async () => ({ ok: true, data: {} }), 'done', host).then(
      (r) => {
        finished = true;
        return r;
      },
    );
    await Promise.resolve();
    expect(events).toEqual([
      ['busy', true],
      ['error', null],
      ['busy', false],
      'clear',
      ['notify', 'done'],
      'refresh',
    ]);
    expect(finished).toBe(false);
    refresh.resolve();
    expect(await result).toBe(true);
  });

  it.each(['PRICE_CHANGED', 'LISTING_GONE'])(
    'keeps the busy lock throughout %s reconciliation',
    async (reason) => {
      const { events, host, listing } = setup();
      const stale = deferred<void>();
      host.settleStale = (sent, error) => {
        events.push(['stale', sent, error.reason]);
        return stale.promise;
      };
      const response = deferred<MarketMutationResult<never>>();
      const result = runMarketMutation(() => response.promise, 'done', host);
      response.resolve({ ok: false, error: { message: 'stale', reason } });
      await Promise.resolve();
      expect(events).toEqual([
        ['busy', true],
        ['error', null],
        ['stale', listing, reason],
      ]);
      stale.resolve();
      expect(await result).toBe(false);
      expect(events.at(-1)).toEqual(['busy', false]);
      expect(events).not.toContain('clear');
      expect(events).not.toContain('refresh');
    },
  );

  it('shows ordinary errors without refreshing or clearing the current selection', async () => {
    const { events, host } = setup();
    expect(
      await runMarketMutation(
        async () => ({ ok: false, error: { message: 'unavailable' } }),
        'done',
        host,
      ),
    ).toBe(false);
    expect(events).toEqual([
      ['busy', true],
      ['error', null],
      ['error', 'unavailable'],
      ['busy', false],
    ]);
  });
});

// T-11-1013 판매 내리기. 화면은 busy이거나 `sent`에 든 매물의 버튼을 잠근다. 서버는 fetch로 흉내 낸다.
describe('unlistOnce', () => {
  afterEach(() => vi.unstubAllGlobals());

  const gone = () =>
    Response.json(
      {
        error: {
          code: 'CONFLICT',
          message: '이미 팔렸거나 내린 선수예요.',
          details: { reason: 'LISTING_GONE' },
        },
      },
      { status: 409 },
    );
  function screen(answers: (() => Response | Promise<Response>)[]) {
    const requests: string[] = [];
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      requests.push(`${init.method} ${url.split('/').pop()}`);
      return Promise.resolve().then(answers.shift() ?? gone);
    });
    const sent = new Set<string>();
    const s = {
      requests,
      sent,
      busy: false,
      errors: [] as string[],
      stale: [] as string[],
      toasts: [] as string[],
      refreshed: deferred<void>(),
      tap: (id: string) =>
        unlistOnce(sent, id, (send) =>
          runMarketMutation(send, 'unlisted', {
            sent: null,
            setBusy: (next) => (s.busy = next),
            setError: (next) => next && s.errors.push(next),
            settleStale: async (_, e) => void s.stale.push(e.message),
            clearAfterSuccess: () => {},
            notify: (m) => s.toasts.push(m),
            refresh: () => s.refreshed.promise,
          }),
        ),
    };
    return s;
  }
  const done = () => new Response(null, { status: 204 });

  it('화면이 잠기기 전에 연달아 눌러도 한 번만 보낸다', async () => {
    const s = screen([done]);
    const first = s.tap('a');
    await expect(s.tap('a')).resolves.toBe(false);
    s.refreshed.resolve();
    await expect(first).resolves.toBe(true);
    expect(s.requests).toEqual(['DELETE a']);
  });

  it('성공 뒤 목록을 새로 받기 전에도 그 매물은 막고 다음 매물은 바로 내린다', async () => {
    const s = screen([done, done, done]);
    const runs = [];
    for (const id of ['a', 'b', 'c']) {
      runs.push(s.tap(id));
      await vi.waitFor(() => expect(s.toasts).toHaveLength(runs.length));
      expect(s.busy).toBe(false);
      expect(s.sent.has(id)).toBe(true);
      await expect(s.tap(id)).resolves.toBe(false);
    }
    s.refreshed.resolve();
    await expect(Promise.all(runs)).resolves.toEqual([true, true, true]);
    expect(s.requests).toEqual(['DELETE a', 'DELETE b', 'DELETE c']);
    expect(s.stale).toEqual([]);
  });

  it('이미 팔린 매물은 서버 안내를 그대로 넘기고 성공으로 알리지 않는다', async () => {
    const s = screen([gone]);
    await expect(s.tap('a')).resolves.toBe(false);
    expect(s.stale).toEqual(['이미 팔렸거나 내린 선수예요.']);
    expect(s.toasts).toEqual([]);
    await s.tap('a');
    expect(s.requests).toEqual(['DELETE a']);
  });

  it('연결 오류 뒤에는 busy가 풀릴 때 이미 다시 누를 수 있다', async () => {
    const s = screen([() => Promise.reject(new TypeError('offline')), done]);
    await expect(s.tap('a')).resolves.toBe(false);
    expect(s.errors).toHaveLength(1);
    expect(s.sent.has('a')).toBe(false);
    s.refreshed.resolve();
    await expect(s.tap('a')).resolves.toBe(true);
    expect(s.requests).toEqual(['DELETE a', 'DELETE a']);
  });
});
