import { cancelListing, isStaleListing, type MarketListing } from './api/market.js';

export type MarketMutationError = { message: string; reason?: string | undefined };
export type MarketMutationResult<T> =
  { ok: true; data: T } | { ok: false; error: MarketMutationError };

/** Preserve the trade UI ordering, including the busy lock while stale listings refresh. */
export async function runMarketMutation<T>(
  send: () => Promise<MarketMutationResult<T>>,
  done: string,
  host: {
    sent: MarketListing | null;
    setBusy: (busy: boolean) => void;
    setError: (error: string | null) => void;
    settleStale: (sent: MarketListing | null, error: MarketMutationError) => Promise<void>;
    clearAfterSuccess: () => void;
    notify: (message: string) => void;
    refresh: () => Promise<unknown>;
  },
): Promise<boolean> {
  host.setBusy(true);
  host.setError(null);
  const r = await send();
  if (!r.ok) {
    if (isStaleListing(r.error)) await host.settleStale(host.sent, r.error);
    else host.setError(r.error.message);
    host.setBusy(false);
    return false;
  }
  host.setBusy(false);
  host.clearAfterSuccess();
  host.notify(done);
  await host.refresh();
  return true;
}

/**
 * T-11-1013 같은 매물의 판매 내리기는 한 번만 보낸다. 성공하면 버튼 잠금(busy)이 바로 풀리는데 내 거래는 그 뒤에 다시 받으므로,
 * 그 사이 남아 있는 옛 줄을 누르면 두 번째 요청이 409로 돌아왔다. 보낸 매물을 `sent`에 적어 두고 화면은 그 버튼을 잠근다.
 * 이미 팔렸거나 내린 매물(LISTING_GONE)도 적어 둔 채로 두고, 그 밖의 실패(연결 오류 등)는 지워 다시 누를 수 있게 한다.
 * 지우기는 busy가 풀리기 전에 끝나므로 화면은 busy가 바뀔 때 `sent`를 다시 읽으면 된다.
 */
export async function unlistOnce(
  sent: Set<string>,
  id: string,
  run: (send: () => Promise<MarketMutationResult<undefined>>) => Promise<boolean>,
): Promise<boolean> {
  if (sent.has(id)) return false;
  sent.add(id);
  return run(async () => {
    const r = await cancelListing(id);
    if (!r.ok && !isStaleListing(r.error)) sent.delete(id);
    return r;
  });
}
