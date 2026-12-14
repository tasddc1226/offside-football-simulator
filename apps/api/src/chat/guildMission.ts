// T-11-860e 길드 주간 공동 미션 집계. 길드 방 Durable Object(ChatRoom, guild:<id>)의 SQLite에 이번 주 개인 기여만 든다 —
// 업로드마다 D1에 쓰지 않는다(기획 9.2). 마감 때 cron이 close()로 값을 받아 D1(guild_weeks · guild_week_members)에 한 번 쓴다.
// 같은 시즌 · 은퇴가 다시 올라와도(재전송) 두 번 세지 않게 키(seen)를 기억하고, 한 사람 몫은 상한(cap)까지만 센다.
// T-11-928 길드 순위 · 경험치의 재료로 목표를 굳힐 때의 인원(mission_weeks.members)과 그 주에 시즌을 올리거나 은퇴한 길드원
// (mission_active, 미션 종류 · 상한과 상관없이 사람당 한 줄)도 남긴다.
import {
  guildMissionCap,
  guildMissionOf,
  guildMissionStage,
  guildMissionTargets,
  guildWeekShift,
  type GuildMission,
} from '@offside/contracts/guild';

type Row = Record<string, SqlStorageValue>;

/** 길드원 활동 하나(서버가 이미 받는 시즌 업로드 · 첫 은퇴). */
export type GuildActivity =
  | { kind: 'season'; key: string }
  | { kind: 'retire'; key: string; legend: boolean; pos: string | null };

export type GuildMissionState = {
  week: string;
  mission: GuildMission;
  targets: [number, number, number];
  cap: number;
  progress: number;
  stage: number;
};

export function initMissionTables(sql: SqlStorage) {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS mission_weeks (week TEXT PRIMARY KEY, mission TEXT NOT NULL, targets TEXT NOT NULL,
      cap INTEGER NOT NULL, stage INTEGER NOT NULL DEFAULT 0)`,
  );
  sql.exec(
    `CREATE TABLE IF NOT EXISTS mission_people (week TEXT NOT NULL, profile_id TEXT NOT NULL, n INTEGER NOT NULL,
      PRIMARY KEY (week, profile_id))`,
  );
  sql.exec(
    'CREATE TABLE IF NOT EXISTS mission_seen (week TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (week, key))',
  );
  // T-11-928 목표를 굳힐 때의 인원. 이 칸이 생기기 전에 만든 주는 NULL로 남는다(참여 인원을 모르는 주).
  const cols = sql.exec<Row>('PRAGMA table_info(mission_weeks)').toArray();
  if (!cols.some((c) => c.name === 'members'))
    sql.exec('ALTER TABLE mission_weeks ADD COLUMN members INTEGER');
  sql.exec(
    `CREATE TABLE IF NOT EXISTS mission_active (week TEXT NOT NULL, profile_id TEXT NOT NULL,
      PRIMARY KEY (week, profile_id))`,
  );
}

/** 그 주 설정. 처음 부를 때 그때 인원으로 목표를 굳힌다(주 중간에 인원이 바뀌어도 목표는 그대로). */
function weekOf(sql: SqlStorage, week: string, members: number) {
  const row = weekRow(sql, week);
  if (row) return row;
  const mission = guildMissionOf(week);
  const targets = guildMissionTargets(mission, members);
  const cap = guildMissionCap(targets);
  sql.exec(
    'INSERT INTO mission_weeks (week, mission, targets, cap, stage, members) VALUES (?, ?, ?, ?, 0, ?)',
    week,
    mission,
    JSON.stringify(targets),
    cap,
    members,
  );
  // 두 주 전 것은 지운다(지난주는 마감 전까지 남긴다).
  const old = guildWeekShift(week, -1);
  for (const t of ['mission_weeks', 'mission_people', 'mission_seen', 'mission_active'])
    sql.exec(`DELETE FROM ${t} WHERE week < ?`, old);
  return { mission, targets, cap, stage: 0, members: members as number | null };
}

/** 이미 만든 그 주 설정(없으면 null). members는 T-11-928 전에 만든 주면 null. */
function weekRow(sql: SqlStorage, week: string) {
  const [row] = sql.exec<Row>('SELECT * FROM mission_weeks WHERE week = ?', week).toArray();
  if (!row) return null;
  return {
    mission: String(row.mission) as GuildMission,
    targets: JSON.parse(String(row.targets)) as [number, number, number],
    cap: Number(row.cap),
    stage: Number(row.stage),
    members: row.members === null || row.members === undefined ? null : Number(row.members),
  };
}

const progressOf = (sql: SqlStorage, week: string) =>
  Number(
    sql
      .exec<Row>('SELECT COALESCE(SUM(n), 0) AS p FROM mission_people WHERE week = ?', week)
      .toArray()[0]?.p ?? 0,
  );

/** 이 활동이 이번 주 미션에 몇을 더하는가(같은 키는 한 번만). */
function gainOf(sql: SqlStorage, week: string, mission: GuildMission, a: GuildActivity): number {
  const counts =
    mission === 'seasons'
      ? a.kind === 'season'
      : mission === 'retire'
        ? a.kind === 'retire'
        : mission === 'legend'
          ? a.kind === 'retire' && a.legend
          : // 세부 포지션이 없는 옛 커리어는 포지션 미션에 세지 않는다(큰 묶음과 세부가 따로 세지지 않게).
            a.kind === 'retire' && !!a.pos;
  if (!counts) return 0;
  const key = mission === 'positions' && a.kind === 'retire' ? `pos:${a.pos}` : a.key;
  const [seen] = sql
    .exec<Row>('SELECT 1 FROM mission_seen WHERE week = ? AND key = ?', week, key)
    .toArray();
  if (seen) return 0;
  sql.exec('INSERT INTO mission_seen (week, key) VALUES (?, ?)', week, key);
  return 1;
}

/**
 * 활동을 센다. 단계가 새로 오르면 그 단계를 돌려준다(방에 알림 줄을 올리게). `members`는 목표를 처음 정할 때만 쓴다.
 */
export function addActivity(
  sql: SqlStorage,
  input: { week: string; profileId: string; members: number; activity: GuildActivity },
): number | null {
  const w = weekOf(sql, input.week, input.members);
  // T-11-928 그 주에 기록을 올린 길드원(상한에 닿았거나 미션에 안 맞는 활동이어도 사람당 한 번).
  const [active] = sql
    .exec<Row>(
      'SELECT 1 FROM mission_active WHERE week = ? AND profile_id = ?',
      input.week,
      input.profileId,
    )
    .toArray();
  if (!active)
    sql.exec(
      'INSERT INTO mission_active (week, profile_id) VALUES (?, ?)',
      input.week,
      input.profileId,
    );
  const [mine] = sql
    .exec<Row>(
      'SELECT n FROM mission_people WHERE week = ? AND profile_id = ?',
      input.week,
      input.profileId,
    )
    .toArray();
  const have = mine ? Number(mine.n) : 0;
  // 상한에 닿은 사람은 키도 남기지 않는다(다른 길드원의 같은 포지션 은퇴가 셀 수 있게).
  if (have >= w.cap) return null;
  const gain = gainOf(sql, input.week, w.mission, input.activity);
  if (!gain) return null;
  sql.exec(
    `INSERT INTO mission_people (week, profile_id, n) VALUES (?, ?, ?)
     ON CONFLICT (week, profile_id) DO UPDATE SET n = n + excluded.n`,
    input.week,
    input.profileId,
    gain,
  );
  const stage = guildMissionStage(progressOf(sql, input.week), w.targets);
  if (stage <= w.stage) return null;
  sql.exec('UPDATE mission_weeks SET stage = ? WHERE week = ?', stage, input.week);
  return stage;
}

/** 이번 주 진행과 내 기여(활동이 아직 없으면 목표만 정해 둔다). */
export function missionState(
  sql: SqlStorage,
  week: string,
  members: number,
  profileId: string,
): GuildMissionState & { mine: number } {
  const w = weekOf(sql, week, members);
  const progress = progressOf(sql, week);
  const [mine] = sql
    .exec<Row>('SELECT n FROM mission_people WHERE week = ? AND profile_id = ?', week, profileId)
    .toArray();
  return {
    week,
    mission: w.mission,
    targets: w.targets,
    cap: w.cap,
    progress,
    stage: guildMissionStage(progress, w.targets),
    mine: mine ? Number(mine.n) : 0,
  };
}

export type GuildWeekClose = {
  mission: GuildMission;
  progress: number;
  stage: number;
  people: { profileId: string; n: number }[];
  /** T-11-928 그 주 단계 목표(1 · 2 · 3단계, RPC를 지나면 배열이 된다). */
  targets: readonly number[];
  /** T-11-928 목표를 굳힐 때의 인원(T-11-928 전에 만든 주면 null). */
  baseMembers: number | null;
  /** T-11-928 그 주에 시즌을 올리거나 은퇴한 길드원 수(T-11-928 전에 만든 주면 null → 호출 쪽이 people.length로 대신). */
  active: number | null;
};

/** 마감값(그 주 활동이 없었으면 진행 0 · 사람 없음). 지우지 않는다 — 다시 불러도 같은 값을 준다. */
export function closeWeek(sql: SqlStorage, week: string, members: number): GuildWeekClose {
  return closeOf(sql, week, weekOf(sql, week, members));
}

/**
 * T-11-928 그 주 설정이 남아 있을 때만 마감값(없으면 새로 만들지 않고 null). 정산이 이미 지워진 옛 주를 다시 물을 때 빈 줄을
 * 만들어 참여 0으로 읽지 않게 한다.
 */
export function peekWeek(sql: SqlStorage, week: string): GuildWeekClose | null {
  const w = weekRow(sql, week);
  return w ? closeOf(sql, week, w) : null;
}

function closeOf(
  sql: SqlStorage,
  week: string,
  w: { mission: GuildMission; targets: [number, number, number]; members: number | null },
): GuildWeekClose {
  const progress = progressOf(sql, week);
  const people = sql
    .exec<Row>(
      'SELECT profile_id, n FROM mission_people WHERE week = ? AND n > 0 ORDER BY n DESC',
      week,
    )
    .toArray()
    .map((r) => ({ profileId: String(r.profile_id), n: Number(r.n) }));
  const active =
    w.members === null
      ? null
      : Number(
          sql
            .exec<Row>('SELECT count(*) AS n FROM mission_active WHERE week = ?', week)
            .toArray()[0]?.n ?? 0,
        );
  return {
    mission: w.mission,
    progress,
    stage: guildMissionStage(progress, w.targets),
    people,
    targets: w.targets,
    baseMembers: w.members,
    active,
  };
}
