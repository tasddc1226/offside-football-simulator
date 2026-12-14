import { guildRoomName } from '@offside/contracts/chat';
import { guildMissionCap, guildMissionTargets } from '@offside/contracts/guild';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeRoom, fakeSql } from '../test/chatRoom.js';
import { addActivity, closeWeek, initMissionTables } from './guildMission.js';

// T-11-928 길드 방 DO가 남기는 정산 재료: 목표를 굳힐 때의 인원(members)과 그 주에 기록을 올린 길드원(mission_active).

/** 레전드 미션 주(2026-12-14)와 시즌 미션 주(2026-11-30). */
const LEGEND_WEEK = '2026-12-14';
const SEASON_WEEK = '2026-11-30';

describe('길드 방 정산 재료 (T-11-928)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const room = () => fakeRoom().named(guildRoomName('g1')).room;
  const season = (r: ReturnType<typeof room>, week: string, profileId: string, key: string) =>
    r.missionAdd({ week, profileId, members: 6, activity: { kind: 'season', key } });

  it('레전드 주에 시즌만 올린 길드원도 참여 인원에 든다(미션 기여자는 아니다)', () => {
    const r = room();
    season(r, LEGEND_WEEK, 'a', 's:1');
    season(r, LEGEND_WEEK, 'b', 's:2');
    r.missionAdd({
      week: LEGEND_WEEK,
      profileId: 'c',
      members: 6,
      activity: { kind: 'retire', key: 'r:1', legend: true, pos: 'ST' },
    });
    const closed = r.missionClose(LEGEND_WEEK, 9);
    expect(closed.mission).toBe('legend');
    expect(closed.people).toEqual([{ profileId: 'c', n: 1 }]);
    expect(closed.active).toBe(3);
    // 목표는 처음 굳힌 인원(6명)으로, 마감 때 넘긴 9명은 쓰지 않는다.
    expect(closed.baseMembers).toBe(6);
    expect(closed.targets).toEqual(guildMissionTargets('legend', 6));
  });

  it('상한에 닿은 사람도 같은 사람이 여러 번 올려도 참여는 한 번만 센다', () => {
    const r = room();
    const cap = guildMissionCap(guildMissionTargets('seasons', 6));
    for (let i = 0; i < cap + 5; i++) season(r, SEASON_WEEK, 'a', `s:${i}`);
    season(r, SEASON_WEEK, 'a', 's:0');
    const closed = r.missionClose(SEASON_WEEK, 6);
    expect(closed.people).toEqual([{ profileId: 'a', n: cap }]);
    expect(closed.active).toBe(1);
  });

  it('T-11-928 전에 만든 주(members NULL)는 인원 · 참여를 null로 준다', () => {
    const r = room();
    season(r, SEASON_WEEK, 'a', 's:1');
    // 칸이 생기기 전에 만든 줄을 흉내 낸다.
    (r as unknown as { sql: SqlStorage }).sql.exec('UPDATE mission_weeks SET members = NULL');
    const closed = r.missionClose(SEASON_WEEK, 8);
    expect(closed).toMatchObject({ baseMembers: null, active: null, progress: 1 });
    expect(closed.people).toHaveLength(1);
  });

  it('옛 표(members 칸 없음)를 가진 길드 방은 칸을 한 번만 더하고, 옛 주는 null · 새 주는 인원을 남긴다', () => {
    const sql = fakeSql() as unknown as SqlStorage;
    // T-11-928 전 initMissionTables가 만든 표 그대로.
    sql.exec(
      `CREATE TABLE mission_weeks (week TEXT PRIMARY KEY, mission TEXT NOT NULL, targets TEXT NOT NULL,
        cap INTEGER NOT NULL, stage INTEGER NOT NULL DEFAULT 0)`,
    );
    sql.exec(
      `CREATE TABLE mission_people (week TEXT NOT NULL, profile_id TEXT NOT NULL, n INTEGER NOT NULL,
        PRIMARY KEY (week, profile_id))`,
    );
    sql.exec(
      'CREATE TABLE mission_seen (week TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (week, key))',
    );
    const targets = guildMissionTargets('seasons', 4);
    sql.exec(
      'INSERT INTO mission_weeks (week, mission, targets, cap, stage) VALUES (?, ?, ?, ?, 0)',
      SEASON_WEEK,
      'seasons',
      JSON.stringify(targets),
      guildMissionCap(targets),
    );
    sql.exec(
      'INSERT INTO mission_people (week, profile_id, n) VALUES (?, ?, ?)',
      SEASON_WEEK,
      'a',
      2,
    );

    initMissionTables(sql);
    initMissionTables(sql);
    const cols = sql
      .exec<{ name: string }>('PRAGMA table_info(mission_weeks)')
      .toArray()
      .map((c) => c.name);
    expect(cols.filter((c) => c === 'members')).toHaveLength(1);

    // 옛 줄은 members NULL — 마감은 인원 · 참여를 null로 주고 목표 · 진행은 그대로.
    const old = closeWeek(sql, SEASON_WEEK, 9);
    expect(old).toMatchObject({ baseMembers: null, active: null, progress: 2, targets });
    expect(old.people).toEqual([{ profileId: 'a', n: 2 }]);

    // 칸이 생긴 뒤 처음 부른 주는 그때 인원을 남긴다.
    const next = '2026-12-07';
    addActivity(sql, {
      week: next,
      profileId: 'b',
      members: 5,
      activity: { kind: 'season', key: 's:1' },
    });
    expect(closeWeek(sql, next, 7)).toMatchObject({ baseMembers: 5, active: 1 });
  });

  it('peek은 지워진 주를 새로 만들지 않고 null을 준다', () => {
    const r = room();
    expect(r.missionPeek(SEASON_WEEK)).toBeNull();
    season(r, SEASON_WEEK, 'a', 's:1');
    expect(r.missionPeek(SEASON_WEEK)).toMatchObject({ active: 1, baseMembers: 6, progress: 1 });
    // 두 주 뒤 새 주가 생기면 옛 주는 지워진다.
    season(r, '2026-12-14', 'a', 's:2');
    expect(r.missionPeek(SEASON_WEEK)).toBeNull();
  });
});
