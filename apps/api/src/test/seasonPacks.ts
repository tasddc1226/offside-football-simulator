import { inArray } from 'drizzle-orm';
import { careerSeasonPacks, careerSeasons } from '../db/schema.js';
import { encodeSeasonPack } from '../db/repos/seasonPacks.js';
import type { TestD1 } from './d1.js';

/** T-11-1015 이 선수들의 시즌 줄을 묶음으로 바꾼다(운영에서 묶는 작업은 아직 없어 테스트가 대신 만든다). */
export async function packSeasons(ctx: TestD1, careerIds: string[]): Promise<void> {
  const rows = await ctx.db
    .select()
    .from(careerSeasons)
    .where(inArray(careerSeasons.careerId, careerIds));
  for (const careerId of careerIds)
    await ctx.db.insert(careerSeasonPacks).values({
      careerId,
      ...encodeSeasonPack(rows.filter((r) => r.careerId === careerId)),
      packedAt: '2026-12-31T00:00:00.000Z',
    });
  await ctx.db.delete(careerSeasons).where(inArray(careerSeasons.careerId, careerIds));
}
