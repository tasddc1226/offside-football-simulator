import { DAY_MS } from './time.js';

/**
 * T-11-896 알림함 보관 기간. 알림을 만들 때 expires_at을 이만큼 뒤로 잡고, 매일 정리(cron/notificationsTrim.ts)가
 * 만든 지 이만큼 지난 행을 지운다(읽지 않은 알림도). 12-09 오너 결정으로 90일에서 60일로 줄였다.
 */
export const NOTIFICATION_RETENTION_DAYS = 60;
export const NOTIFICATION_RETENTION_MS = NOTIFICATION_RETENTION_DAYS * DAY_MS;

/** 알림 생성 시각(ISO 또는 epoch ms)에서 알림함 만료 시각(ISO). */
export const notificationExpiry = (createdAt: string | number) =>
  new Date(
    (typeof createdAt === 'string' ? Date.parse(createdAt) : createdAt) + NOTIFICATION_RETENTION_MS,
  ).toISOString();
