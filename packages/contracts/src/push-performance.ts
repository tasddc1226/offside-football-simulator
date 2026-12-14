import { z } from 'zod';

export const PushInteractionSchema = z
  .object({ event: z.enum(['click', 'target_open']), occurredAt: z.iso.datetime().optional() })
  .strict();
export const PushCategorySchema = z.enum([
  'notice',
  'release',
  'team',
  'market',
  'social',
  'community',
  'friend-request',
  'friend-accepted',
  'friendly',
  'return',
  'test',
]);
export const PushPerformanceQuerySchema = z
  .object({
    // T-11-896 알림함 · 발송 기록이 60일 보관이라 운영 도구는 60일까지 고른다. '90'은 옛 앱의 요청을 받으려고 남긴다.
    days: z.enum(['1', '7', '30', '60', '90']).default('7'),
    previous: z.enum(['1']).optional(),
    category: PushCategorySchema.optional(),
    issues: z.enum(['1']).optional(),
    tests: z.enum(['1']).optional(),
    page: z.coerce.number().int().min(0).max(500).default(0),
    through: z.iso.datetime().optional(),
  })
  .strict();
const count = z.number().int().nonnegative();
export const PushMetricsSchema = z.object({
  queued: count,
  pending: count,
  waiting: count.optional(),
  sending: count.optional(),
  checking: count.optional(),
  accepted: count,
  confirmed: count,
  failed: count,
  unknown: count,
  cancelled: count,
  recipients: count,
  acceptedRecipients: count,
  clicked: count,
  targetOpened: count,
});
export const PushPerformanceSchema = z.object({
  generatedAt: z.iso.datetime(),
  trackingStartedAt: z.iso.datetime(),
  from: z.iso.datetime(),
  cohortThrough: z.iso.datetime(),
  totals: PushMetricsSchema,
  categories: z.array(PushMetricsSchema.extend({ category: PushCategorySchema })),
  daily: z.array(PushMetricsSchema.extend({ day: z.string() })).max(90),
  campaigns: z
    .array(
      PushMetricsSchema.extend({
        id: z.string(),
        category: PushCategorySchema,
        title: z.string(),
        createdAt: z.iso.datetime(),
      }),
    )
    .max(20),
  retention: z
    .array(
      PushMetricsSchema.extend({
        stage: z.number().int().min(1).max(3),
        returned: count,
        retired: count,
      }),
    )
    .max(3)
    .optional(),
  /** T-11-501 리텐션 푸시 원장. 캠페인 · 단계마다 보낸 쪽(send)과 비교군(holdout)을 같은 기준으로 센다. */
  nudges: z
    .array(
      z.object({
        campaign: z.enum(['lapsed', 'onboarding']),
        stage: z.number().int().min(1).max(30),
        sent: count,
        held: count,
        delivered: count,
        clicked: count,
        sentReturned: count,
        heldReturned: count,
        sentProgressed: count,
        heldProgressed: count,
      }),
    )
    .max(20)
    .optional(),
  cups: z
    .array(
      PushMetricsSchema.extend({
        cupId: z.string(),
        title: z.string(),
        createdAt: z.iso.datetime(),
        season: z.number().int().nullable(),
        edition: z.number().int().nullable(),
        participants: count,
        predictors: count,
        overlap: count,
        predictionOnly: count,
        predictionEntries: count,
        duplicatesRemoved: count,
        notQueued: count,
      }),
    )
    .max(20)
    .optional(),
  hasMore: z.boolean(),
});
export type PushMetrics = z.infer<typeof PushMetricsSchema>;
export type PushCategory = z.infer<typeof PushCategorySchema>;
export type PushPerformance = z.infer<typeof PushPerformanceSchema>;
export type PushPerformanceQuery = z.infer<typeof PushPerformanceQuerySchema>;
