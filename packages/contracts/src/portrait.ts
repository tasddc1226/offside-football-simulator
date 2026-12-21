import { z } from 'zod';
const jpeg = z
  .string()
  .max(209960)
  .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/);
export const PortraitRequest = z.strictObject({
  image: jpeg,
  consent: z.literal('screen-and-generate'),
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

export const PortraitId = z.strictObject({ id: z.uuid() });
const profile = z.string().regex(/^prf_[\da-f-]{36}$/i);
export const PortraitControl = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('stop'),
    scope: z.union([profile, z.enum(['generation', 'sales'])]),
    paused: z.boolean(),
  }),
  z.strictObject({
    action: z.literal('review'),
    profile,
    id: z.uuid(),
    decision: z.enum(['view', 'dismiss', 'delete']),
  }),
]);

// Only explicit UI milestones. Never accept image data, file names or arbitrary metadata.
export const FeatureMilestones = z
  .object({
    steps: z
      .array(
        z.enum([
          'portrait_view',
          'portrait_open',
          'portrait_pick',
          'portrait_crop',
          'portrait_consent',
          'portrait_request',
          'portrait_success',
          'portrait_failure',
          'portrait_apply',
          'guild_view',
          'guild_play',
          'guild_share',
          'guild_war',
        ]),
      )
      .min(1)
      .max(13),
  })
  .strict();
export type FeatureStep = z.infer<typeof FeatureMilestones>['steps'][number];

export const PortraitTrashItem = PortraitId.extend({ expires: z.iso.datetime() });
export const PortraitTrashPage = z.strictObject({
  entries: z.array(PortraitTrashItem.extend({ image: jpeg })),
  more: z.boolean(),
});
export type PortraitBin = z.infer<typeof PortraitTrashPage>;
