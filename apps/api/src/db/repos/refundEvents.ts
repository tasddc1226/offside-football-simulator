// T-11-862 Apple 환불 · 환불 취소 알림의 순서 표시(iap_refund_events).
// 알림마다 먼저 이 줄을 "내 알림"으로 바꾼다(claimRefundEvent). 그보다 옛 알림(같은 거래의 더 앞선 서명 시각)은 여기서 멈춘다.
// 상품별 회수 · 반환 문장은 refundGate 조건을 같이 걸어, 그사이 더 새 알림이 줄을 가져갔으면 아무것도 바꾸지 않는다.
// 같은 알림의 재전송(같은 서명 시각 · 같은 종류)은 다시 통과하고, 그때 상품별 문장은 각자의 한 번 처리 규칙으로 멱등이다.
import type { Db } from '../client.js';

export type RefundGate = {
  store: string;
  transactionId: string;
  eventMs: number;
  kind: 'refund' | 'reversal';
};

/** 이 알림을 받아들인다(더 새 알림을 이미 받았으면 false). */
export async function claimRefundEvent(db: Db, g: RefundGate, now: string) {
  const r = await db.$client
    .prepare(
      `INSERT INTO iap_refund_events (store, transaction_id, event_ms, kind, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (store, transaction_id) DO UPDATE SET
         event_ms = excluded.event_ms, kind = excluded.kind, updated_at = excluded.updated_at
       WHERE iap_refund_events.event_ms < excluded.event_ms
          OR (iap_refund_events.event_ms = excluded.event_ms AND iap_refund_events.kind = excluded.kind)`,
    )
    .bind(g.store, g.transactionId, Math.trunc(g.eventMs), g.kind, now)
    .run();
  return (r.meta.changes ?? 0) > 0;
}

/**
 * 상품별 문장에 붙이는 조건: 순서 표시가 아직 이 알림을 가리킨다. 게이트가 없으면(Google · 엑솔라 · 운영 도구) 늘 참.
 * 이름 없는 자리표시(?)만 쓰므로 ?N 번호를 쓰는 문장에는 맨 끝에 붙인다.
 */
export const refundGate = (g?: RefundGate): { sql: string; params: unknown[] } =>
  g
    ? {
        sql: `EXISTS (SELECT 1 FROM iap_refund_events
                WHERE store = ? AND transaction_id = ? AND event_ms = ? AND kind = ?)`,
        params: [g.store, g.transactionId, Math.trunc(g.eventMs), g.kind],
      }
    : { sql: '1', params: [] };
