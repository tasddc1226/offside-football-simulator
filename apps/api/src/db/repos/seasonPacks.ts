import { eq, getTableColumns, inArray, sql, type SQLWrapper } from 'drizzle-orm';
import type { Db } from '../client.js';
import { careerSeasonPacks, careerSeasons } from '../schema.js';
import { signalTotals } from './automation.js';

// T-11-1015 은퇴한 지 오래된 선수의 시즌 기록 묶음(career_season_packs). 한 선수의 시즌은 career_seasons 줄과 묶음 한 줄 가운데
// 한쪽에만 있다. 은퇴 선수의 시즌을 읽는 코드는 career_seasons를 직접 읽지 말고 이 파일을 지난다(seasonPacks.test.ts가 직접 읽는
// 파일 목록을 고정한다). 묶는 작업은 아직 없다(docs/tracking/career-season-pack-plan.md 2단계).

type Row = typeof careerSeasons.$inferSelect;

/**
 * 묶음 한 시즌의 칸 순서(v1). 운영에 저장된 묶음이 이 순서를 따르므로 순서를 바꾸거나 중간에 끼우지 않는다. 새 칸은 맨 뒤에
 * 더한다(옛 묶음에서는 NULL로 읽힌다).
 */
export const PACK_FIELDS = [
  'year',
  'age',
  'club',
  'clubId',
  'league',
  'apps',
  'goals',
  'assists',
  'rating',
  'rank',
  'ovr',
  'honorsJson',
  'mil',
  'cs',
  'lgApps',
  'lgGoals',
  'caps',
  'createdAt',
] as const satisfies readonly (keyof Row)[];
export type PackField = (typeof PACK_FIELDS)[number];
type Picked<K extends PackField> = Pick<Row, 'careerId' | K>;
type Cell = string | number | null;
type Pack = Pick<typeof careerSeasonPacks.$inferSelect, 'careerId' | 'seasons'>;

const at = new Map<string, number>(PACK_FIELDS.map((f, i) => [f, i]));

/** 한 선수의 시즌 줄 전부를 묶음 값으로. 값은 바꾸지 않는다(수상은 저장된 JSON 글자 그대로). */
export function encodeSeasonPack(
  rows: readonly (Pick<Row, PackField> & { signalsJson: string | null })[],
) {
  const sorted = [...rows].sort((a, b) => a.year - b.year);
  const totals = signalTotals(sorted.map((r) => r.signalsJson));
  return {
    n: sorted.length,
    seasons: JSON.stringify(sorted.map((r) => PACK_FIELDS.map((f) => r[f]))),
    signals: totals && JSON.stringify(totals),
  };
}

/** 묶음을 시즌 줄 모양으로(연도 순). 고른 칸만 담는다. */
export function decodeSeasonPack<K extends PackField>(
  pack: Pack,
  fields: readonly K[],
): Picked<K>[] {
  return (JSON.parse(pack.seasons) as Cell[][]).map((cells) => {
    const row: Record<string, Cell> = { careerId: pack.careerId };
    for (const f of fields) row[f] = cells[at.get(f)!] ?? null;
    return row as Picked<K>;
  });
}

type Ids = string[] | SQLWrapper;

/** 묶음 조회문(기본 키). 시즌 줄 조회문과 한 batch로 보내고 withPacked로 합친다. */
export const seasonPacksQuery = (db: Db, ids: Ids) =>
  db
    .select({
      careerId: careerSeasonPacks.careerId,
      seasons: careerSeasonPacks.seasons,
      signals: careerSeasonPacks.signals,
    })
    .from(careerSeasonPacks)
    .where(inArray(careerSeasonPacks.careerId, ids));

/** 시즌 줄 조회문. 혼자 쓰면 묶인 선수가 빠진다. seasonPacksQuery와 함께 쓴다. */
export const seasonRowsQuery = <K extends PackField>(db: Db, ids: Ids, fields: readonly K[]) => {
  const columns = Object.fromEntries(
    ['careerId' as const, ...fields].map((f) => [f, careerSeasons[f]]),
  ) as { [P in 'careerId' | K]: (typeof careerSeasons)[P] };
  return db.select(columns).from(careerSeasons).where(inArray(careerSeasons.careerId, ids));
};

/** 시즌 줄에 묶인 선수의 시즌을 이어 붙인다. */
export const withPacked = <K extends PackField, R extends Picked<K>>(
  rows: R[],
  packs: readonly Pack[],
  fields: readonly K[],
): (R | Picked<K>)[] =>
  packs.length ? [...rows, ...packs.flatMap((p) => decodeSeasonPack(p, fields))] : rows;

/** 여러 선수의 시즌(묶인 선수와 안 묶인 선수가 섞여도 된다). 두 표를 한 왕복으로 읽는다. ids는 D1 바인딩 한도(100) 아래로. */
export async function seasonRowsOf<K extends PackField>(
  db: Db,
  ids: string[],
  fields: readonly K[],
): Promise<Picked<K>[]> {
  const [rows, packs] = await db.batch([
    seasonRowsQuery(db, ids, fields),
    seasonPacksQuery(db, ids),
  ]);
  return withPacked(rows as unknown as Picked<K>[], packs, fields);
}

/** SQL에서 묶음 한 시즌의 칸(j = json_each(p.seasons)). */
export const packedCell = (f: PackField) => `json_extract(j.value, '$[${at.get(f)}]')`;
const packed = (fields: readonly PackField[]) =>
  fields.map((f) => `${packedCell(f)} AS ${careerSeasons[f].name}`).join(', ');

/** 묶음만 시즌 줄 모양으로 펼치는 SELECT(열 이름은 career_seasons와 같다). where는 p(career_season_packs)를 본다. */
export const packedSeasonsSql = (fields: readonly PackField[], where = '') =>
  `SELECT p.career_id AS career_id, ${packed(fields)} FROM career_season_packs p, json_each(p.seasons) j ${where && `WHERE ${where}`}`;

/** 한 선수의 시즌을 두 표에서 찾는 SELECT. careerId는 SQL 식(`?1`, `careers.id`)이고 두 갈래 모두 기본 키로 찾는다. */
export const seasonsOfSql = (fields: readonly PackField[], careerId: string) =>
  `SELECT career_id, ${fields.map((f) => careerSeasons[f].name).join(', ')} FROM career_seasons WHERE career_id = ${careerId}
   UNION ALL ${packedSeasonsSql(fields, `p.career_id = ${careerId}`)}`;

/**
 * 푼 줄의 upload_hash. 묶을 때 업로드 확인값을 버려서, 비워 두면 같은 시즌이 다시 올라올 때마다 새 기록으로 착각해 커리어
 * 갱신 시각과 측정 기록을 다시 쓴다. 은퇴 선수의 시즌은 어차피 고치지 않으므로 이 표시가 있으면 이미 받은 시즌으로 본다.
 */
export const UNPACKED_HASH = 'packed';

/**
 * 묶음을 시즌 줄로 풀고 묶음을 지우는 문장 둘(한 batch에 함께 넣는다). 묶음이 없으면 아무것도 쓰지 않는다. 조작 요약 원문은 묶음에
 * 없어 비워 둔다. 같은 연도의 줄이 이미 있으면 그 줄을 지킨다.
 */
export function unpackStatements(db: Db, careerId: string) {
  const values = Object.keys(getTableColumns(careerSeasons)).map((f) =>
    f === 'careerId'
      ? 'p.career_id'
      : at.has(f)
        ? packedCell(f as PackField)
        : f === 'eventsJson'
          ? `'[]'`
          : f === 'uploadHash'
            ? `'${UNPACKED_HASH}'`
            : f === 'uploadRevision'
              ? '0'
              : 'NULL',
  );
  return [
    db
      .insert(careerSeasons)
      .select(
        sql`SELECT ${sql.raw(values.join(', '))} FROM career_season_packs p, json_each(p.seasons) j WHERE p.career_id = ${careerId}`,
      )
      .onConflictDoNothing(),
    db.delete(careerSeasonPacks).where(eq(careerSeasonPacks.careerId, careerId)),
  ] as const;
}
