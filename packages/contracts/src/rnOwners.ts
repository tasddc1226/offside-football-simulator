import { z } from 'zod';

export const RnPageSchema = z.coerce.number().int().min(1).max(100000).default(1);
const owner = z.object({
  anchor: z.string().nullable(),
  nickname: z.string().nullable(),
  rank: z.number(),
  count: z.number(),
  lifetime: z.number(),
});
export const RnBoardSchema = z.object({ rows: z.array(owner), pages: z.number() });
export const RnBookSchema = z
  .object({
    owner,
    items: z.array(
      z.object({
        clubId: z.string(),
        number: z.number(),
        season: z.number(),
        grantedAt: z.string(),
        name: z.string().nullable(),
        careerId: z.string().nullable(),
      }),
    ),
  })
  .nullable();
export type RnBoard = z.infer<typeof RnBoardSchema>;
export type RnBook = NonNullable<z.infer<typeof RnBookSchema>>;
