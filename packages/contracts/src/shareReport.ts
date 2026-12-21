import { z } from 'zod';
const n = z.number().int().nonnegative();
const kind = z.enum([
  'career',
  'player',
  'team',
  'recap',
  'daily',
  'numbers',
  'friend',
  'guild',
  'lounge',
]);
const step = z.enum([
  'click',
  'made',
  'make_fail',
  'sheet',
  'returned',
  'cancel',
  'save',
  'copy',
  'fail',
  'posted',
  'story',
  'preview',
  'native_success',
  'copy_success',
  'failure',
  'fail_link',
  'fail_native',
  'fail_copy',
]);
export const ShareDays = z.enum(['7', '28']).default('28');
export const ShareReportSchema = z.object({
  start: z.iso.date(),
  end: z.iso.date(),
  clicks: n,
  users: n,
  limited: z.boolean(),
  actions: z.array(
    z.object({
      kind,
      step,
      platform: z.enum(['all', 'web', 'android', 'ios']),
      count: n,
      users: n,
    }),
  ),
  traffic: z.array(
    z.object({ kind, sessions: n, users: n, fresh: n, starts: n, retired: n, store: n }),
  ),
});
export type ShareReport = z.infer<typeof ShareReportSchema>;
