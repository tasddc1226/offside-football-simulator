import { z } from 'zod';
const jpeg = z
  .string()
  .max(209960)
  .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/);
export const PortraitRequest = z.strictObject({
  image: jpeg,
  consent: z.literal(true),
  kind: z.enum(['gift', 'paid', 'retry']),
  retryOf: z.uuid().optional(),
  version: z.number().int().nonnegative(),
});
export const PortraitPage = z.strictObject({
  paid: z.number().int(),
  gift: z.number().int(),
  version: z.number().int(),
  busy: z.boolean(),
  sales: z.boolean(),
  enabled: z.boolean(),
  more: z.boolean(),
  entries: z.array(z.strictObject({ id: z.uuid(), image: jpeg, canRetry: z.boolean() })),
});
export type PortraitPageData = z.infer<typeof PortraitPage>;
export type PortraitInput = z.infer<typeof PortraitRequest>;
