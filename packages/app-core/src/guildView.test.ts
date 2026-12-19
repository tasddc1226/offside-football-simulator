import type { GuildMember } from '@offside/contracts';
import { describe, expect, it } from 'vitest';
import {
  guildCreateBlockText,
  guildApplicant,
  guildDateTime,
  guildLastRankText,
  guildLevelTag,
  guildLevelView,
  guildMissionRatio,
  guildMissionRule,
  guildMissionText,
  guildPatchOf,
  guildRankEmptyText,
  guildRankMeta,
  guildRankTitle,
  guildRanked,
  guildRewardItems,
  guildSeenText,
  guildStageRewardLines,
  guildSystemText,
  guildTidyDoneText,
  guildTidyTargets,
} from './guildView.js';
import { setLocale } from '@offside/contracts/i18n';
import { en } from './i18n/en/index.js';
import { ja } from './i18n/ja/index.js';
import { zh } from './i18n/zh/index.js';

const member = (key: string, name: string, ovr: number | null, joinedAt: string): GuildMember => ({
  key,
  name,
  role: 'member',
  joinedAt,
  active: true,
  tier: null,
  team:
    ovr === null ? null : { id: `t${key}`, name: `${name} FC`, logo: null, ovr, rating: ovr * 10 },
  profileTeamId: null,
});

describe('T-11-860 길드 화면 규칙', () => {
  const ms = [
    member('a', '다', 80, '2026-12-01T00:00:00.000Z'),
    member('b', '가', null, '2026-11-01T00:00:00.000Z'),
    member('c', '나', 85, '2026-12-02T00:00:00.000Z'),
    member('d', '라', 80, '2026-12-03T00:00:00.000Z'),
  ];

  it('팀이 있는 사람만 순위를 매기고(같으면 같은 순위), 팀이 없으면 순위 없이 아래에', () => {
    expect(guildRanked(ms, 'ovr').map((r) => [r.member.key, r.rank])).toEqual([
      ['c', 1],
      ['a', 2],
      ['d', 2],
      ['b', null],
    ]);
    expect(guildRanked(ms, 'joined').map((r) => [r.member.key, r.rank])).toEqual([
      ['b', null],
      ['a', null],
      ['c', null],
      ['d', null],
    ]);
  });

  it('T-11-926 마지막 접속 문장 · 최근 접속 순', () => {
    const now = Date.parse('2026-12-12T10:30:00.000Z');
    const at = (seenAt: string | undefined, active = true) =>
      guildSeenText({ seenAt, active }, now);
    expect(at('2026-12-12T09:00:00.000Z')).toBe('1시간 안 접속');
    expect(at('2026-12-12T08:00:00.000Z')).toBe('2시간 전 접속');
    expect(at('2026-12-11T11:00:00.000Z')).toBe('23시간 전 접속');
    expect(at('2026-12-11T10:00:00.000Z')).toBe('1일 전 접속');
    expect(at('2026-11-13T10:00:00.000Z')).toBe('29일 전 접속');
    expect(at('2026-11-12T10:00:00.000Z')).toBe('30일 넘게 접속 안 함');
    // 기기 시계가 조금 늦어도 음수로 나오지 않는다.
    expect(at('2026-12-12T11:00:00.000Z')).toBe('1시간 안 접속');
    // 옛 응답(seenAt 없음)은 7일 미접속만 알린다.
    expect(at(undefined)).toBeNull();
    expect(at(undefined, false)).toBe('7일 넘게 접속 안 함');

    const seen = [
      { ...member('a', '가', 80, '2026-12-01T00:00:00.000Z'), seenAt: '2026-12-10T00:00:00.000Z' },
      { ...member('b', '나', 80, '2026-12-02T00:00:00.000Z'), seenAt: '2026-12-12T00:00:00.000Z' },
      member('c', '다', 80, '2026-12-03T00:00:00.000Z'),
    ];
    expect(guildRanked(seen, 'seen').map((r) => [r.member.key, r.rank])).toEqual([
      ['b', null],
      ['a', null],
      ['c', null],
    ]);
  });

  it('알림 줄 · 만들기 막힘 문장', () => {
    expect(guildSystemText({ kind: 'join', name: '가' })).toBe('가님이 길드에 들어왔어요');
    expect(guildSystemText({ kind: 'leave', name: null })).toBe('구단주님이 길드를 떠났어요');
    expect(guildSystemText({ kind: 'retire', name: '가', player: '손', tier: 'icon' })).toBe(
      '가님의 손 선수가 아이콘으로 은퇴했어요',
    );
    expect(guildSystemText({ kind: 'retire', name: '가', player: null, tier: 'legend' })).toBe(
      '가님의 선수가 레전드로 은퇴했어요',
    );
    expect(guildCreateBlockText(null)).toBeNull();
    expect(guildCreateBlockText('careers')).toContain('3개');
    // T-11-861 쿨다운은 풀리는 시각이 있으면 같이 보인다.
    expect(guildCreateBlockText('cooldown')).toBe('탈퇴한 지 얼마 안 돼 아직 만들 수 없어요.');
    expect(guildCreateBlockText('cooldown', '2026-12-01T03:00:00.000Z')).toMatch(
      /부터 만들 수 있어요\.$/,
    );
  });
});

describe('길드 주간 미션 문구 (T-11-860e)', () => {
  it('보상 묶음 · 단계 보상 · 진행 비율', () => {
    expect(guildRewardItems({ scout: 1, reroll: 2 })).toBe('프리미엄 스카우트권 1장 · 리롤권 2장');
    expect(guildRewardItems({ scout: 0, reroll: 1 })).toBe('리롤권 1장');
    expect(guildStageRewardLines()).toEqual([
      '1단계 보상: 프리미엄 스카우트권 1장',
      '2단계 보상: 프리미엄 스카우트권 1장 · 리롤권 1장',
      '3단계 보상: 프리미엄 스카우트권 1장 · 리롤권 2장',
    ]);
    expect(guildMissionRatio(30, [10, 20, 40])).toBe(0.75);
    expect(guildMissionRatio(99, [10, 20, 40])).toBe(1);
    expect(guildMissionText('legend').name).toBe('레전드 은퇴');
    expect(guildSystemText({ kind: 'mission', stage: 2 })).toContain('2단계');
  });
});

it('신청자 이름이 없으면 번호로 구분하고 옛 캐시와 팀 없음 상태를 구분한다', () => {
  const p = { key: '0000000000000001', name: null, at: '2026-12-07T03:00:00.000Z' };
  expect(guildApplicant(p, 1)).toMatchObject({ name: '신청자 2', club: undefined, seen: null });
  expect(guildApplicant({ ...p, team: null }, 0).club).toBe('이번 시즌 팀 없음');
});

describe('guildDateTime', () => {
  it('화면 언어 형식으로 그린다(영어 · 일본어 · 번체 중국어에 한국어가 남지 않는다)', () => {
    const at = '2026-12-14T12:00:00.000Z'; // 어느 시간대여도 14일
    try {
      expect(guildDateTime(at)).toMatch(/12월 14일/);
      for (const [lang, dict] of [
        ['en', en],
        ['ja', ja],
        ['zh', zh],
      ] as const) {
        setLocale(lang, dict);
        const text = guildDateTime(at);
        expect(text, lang).not.toMatch(/[가-힣]/);
        expect(text, lang).toMatch(/14/);
      }
    } finally {
      setLocale('ko');
    }
  });
});

describe('guildMissionRule (T-11-860i)', () => {
  const launch = { guildLaunchWeek: 20261207, guildLaunchJoinBy: 2026121004 };
  it('오픈 첫 주면 가입 마감 안내, 아니면 기본 규칙', () => {
    expect(guildMissionRule('2026-12-07', launch)).toMatch(/오픈 첫 주는 .+ 전에 가입한/);
    expect(guildMissionRule('2026-12-14', launch)).toBe(
      '그 주가 시작하기 전에 가입해 3일이 지난 길드원의 기록만 들어가요.',
    );
    expect(guildMissionRule('2026-12-07', {})).toBe(
      '그 주가 시작하기 전에 가입해 3일이 지난 길드원의 기록만 들어가요.',
    );
  });
});

describe('T-11-927 자리 정리', () => {
  const at = '2026-12-01T00:00:00.000Z';
  const m = (key: string, role: GuildMember['role'], idle?: boolean): GuildMember => ({
    ...member(key, key, null, at),
    role,
    ...(idle === undefined ? {} : { idle }),
  });
  const ms = [
    m('me', 'officer', true),
    m('lead', 'leader', true),
    m('off', 'officer', true),
    m('mem', 'member', true),
    m('act', 'member', false),
  ];
  const keys = (list: GuildMember[]) => list.map((x) => x.key);

  it('나를 빼고 내 역할로 내보낼 수 있는 미접속자만', () => {
    expect(keys(guildTidyTargets(ms, 'me', 'officer'))).toEqual(['mem']);
    expect(keys(guildTidyTargets(ms, 'lead', 'leader'))).toEqual(['me', 'off', 'mem']);
    expect(guildTidyTargets(ms, 'mem', 'member')).toEqual([]);
  });

  it('idle이 없는 옛 응답이면 빈 목록', () => {
    expect(guildTidyTargets([m('a', 'member'), m('b', 'member')], 'x', 'leader')).toEqual([]);
  });

  it('완료 문장은 실제로 나간 수로 고른다', () => {
    expect(guildTidyDoneText(3, 3)).toBe('3명을 내보냈어요');
    expect(guildTidyDoneText(3, 1)).toBe('1명을 내보냈어요. 최근에 활동한 길드원은 남았어요');
    expect(guildTidyDoneText(2, 0)).toBe('모두 최근에 활동해서 내보낸 길드원이 없어요');
  });
});

describe('T-11-929 길드 레벨 · 주간 순위 문장', () => {
  it('level이 없으면(키가 꺼짐 · 옛 서버) 레벨 표시 · 막대가 없다', () => {
    expect(guildLevelTag({})).toBeNull();
    expect(guildLevelView({})).toBeNull();
    expect(guildLevelView({ level: 2 })).toBeNull();
    expect(guildLevelTag({ level: 3 })).toBe('Lv.3');
  });

  it('경험치 막대는 지금 레벨 시작값부터 다음 레벨까지의 비율, 최고 레벨이면 가득', () => {
    // Lv2 = 30, Lv3 = 80
    expect(guildLevelView({ level: 2, xp: 55, xpNext: 80 })).toEqual({
      tag: 'Lv.2',
      ratio: 0.5,
      text: '다음 레벨까지 25',
    });
    expect(guildLevelView({ level: 1, xp: 0, xpNext: 30 })).toMatchObject({ ratio: 0 });
    expect(guildLevelView({ level: 10, xp: 1500, xpNext: null })).toEqual({
      tag: 'Lv.10',
      ratio: 1,
      text: '최고 레벨이에요',
    });
  });

  it('지난주 순위 한 줄: 없으면 그리지 않고, null이면 순위에 들지 않았다는 문장', () => {
    expect(guildLastRankText({}, true)).toBeNull();
    expect(guildLastRankText({ lastRank: null }, true)).toBe(
      '지난주에는 올린 기록이 없어 순위에 들지 않았어요',
    );
    expect(guildLastRankText({ lastRank: { week: '2026-12-07', rank: 3, score: 640 } }, true)).toBe(
      '우리 길드는 지난주 3위였어요',
    );
  });

  it('지난주 순위 한 줄: 순위 탭이 닫혀 있으면(guildLevel만 켬) 서버가 실어도 그리지 않는다', () => {
    const rank = { week: '2026-12-07', rank: 2, score: 700 };
    expect(guildLastRankText({ lastRank: rank }, undefined)).toBeNull();
    expect(guildLastRankText({ lastRank: rank }, false)).toBeNull();
    expect(guildLastRankText({ lastRank: null }, undefined)).toBeNull();
  });

  it('순위 탭 제목: 표가 지난주면 지난주, 정산 전이라 그 전 주면 주 시작 날짜로', () => {
    const now = Date.parse('2026-12-14T20:00:00.000Z'); // 12-15 05:00 KST, 이번 주 12-14 · 지난주 12-07
    expect(guildRankTitle('2026-12-07', now)).toBe('지난주 길드 순위');
    expect(guildRankTitle(null, now)).toBe('지난주 길드 순위');
    const older = guildRankTitle('2026-11-30', now);
    expect(older).not.toContain('지난주');
    expect(older).toBe('11월 30일부터 한 주 길드 순위');
    try {
      for (const [lang, dict] of [
        ['en', en],
        ['ja', ja],
        ['zh', zh],
      ] as const) {
        setLocale(lang, dict);
        expect(guildRankTitle('2026-11-30', now), lang).not.toMatch(/[가-힣]/);
      }
    } finally {
      setLocale('ko');
    }
  });

  it('순위 줄 부가 정보: 0단계면 참여 인원만', () => {
    expect(guildRankMeta({ active: 3, stage: 2 })).toBe('3명 참여 · 2단계');
    expect(guildRankMeta({ active: 1, stage: 0 })).toBe('1명 참여');
  });

  it('빈 순위 문장은 이번 주 마감 시각을 화면 언어로 그린다', () => {
    const now = Date.parse('2026-12-10T03:00:00.000Z'); // 12-07 주, 마감 12-14 04:00 KST
    const ko = guildRankEmptyText(now);
    expect(ko).toContain('아직 집계된 주가 없어요');
    expect(ko).toContain(guildDateTime('2026-12-13T19:00:00.000Z'));
    try {
      for (const [lang, dict] of [
        ['en', en],
        ['ja', ja],
        ['zh', zh],
      ] as const) {
        setLocale(lang, dict);
        expect(guildRankEmptyText(now), lang).not.toMatch(/[가-힣]/);
        expect(guildRankMeta({ active: 2, stage: 1 }), lang).not.toMatch(/[가-힣]/);
      }
    } finally {
      setLocale('ko');
    }
  });
});

describe('guildPatchOf (T-11-972)', () => {
  const emblem = {
    shape: 's',
    pattern: 'plain',
    text: 'FC',
    bg: '#1c4a35',
    fg: '#f0b437',
  } as const;
  const rest = { intro: '', lang: 'ko', joinMode: 'open', welcomeNew: false } as const;
  const g = { name: '새벽축구회', emblem, renameAt: null };

  it('가입 방식만 바꾸면 이름 · 엠블럼을 싣지 않는다', () => {
    expect(
      guildPatchOf(g, { ...rest, name: g.name, emblem: { ...emblem, bg: '#1C4A35' } }),
    ).toEqual(rest);
  });

  it('바뀐 이름 · 엠블럼은 싣고, 잠긴 동안에는 빼서 나머지가 저장되게 한다', () => {
    const v = { ...rest, name: '저녁축구회', emblem: { ...emblem, text: 'GG' } };
    expect(guildPatchOf(g, v)).toEqual(v);
    expect(guildPatchOf({ ...g, renameAt: '2027-01-01T00:00:00.000Z' }, v)).toEqual(rest);
  });
});
