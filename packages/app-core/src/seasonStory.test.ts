import type { SeasonRecap } from '@offside/contracts';
import { SeasonRecapSchema, STORY_TOP_LEVELS } from '@offside/contracts';
import { FORMATIONS, type FormationId } from '@offside/contracts/owner-team';
import { applySeasonSchedule } from '@offside/contracts/service-seasons';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { funnelParams, type FunnelEvent } from './funnelEvents.js';
import { setLocale } from './i18n/core.js';
import {
  cardHasNames,
  hasStory,
  quizOptions,
  squadSpots,
  storyCards,
  storyKind,
  storyPages,
  storyRanks,
  storyShareText,
  storyTracker,
  watchTime,
  type StoryRecap,
} from './seasonStory.js';
import { STORY_ACTIONS } from './storyActions.js';
import { storyRecap } from './__fixtures__/seasonStory.js';

const keys = (r: SeasonRecap) => (hasStory(r) ? storyPages(r).map((p) => p.key) : null);
const full = storyRecap() as StoryRecap;

describe('T-11-1005 이야기 결산', () => {
  beforeEach(() => {
    applySeasonSchedule([
      {
        id: 1,
        startsAt: '2026-10-05T15:00:00.000Z',
        endsAt: '2026-10-30T15:00:00.000Z',
        retireAt: 45,
      },
      {
        id: 2,
        startsAt: '2026-10-30T15:00:00.000Z',
        endsAt: '2026-12-31T15:00:00.000Z',
        retireAt: 46,
      },
      { id: 3, startsAt: '2026-12-31T15:00:00.000Z', endsAt: null, retireAt: 47 },
    ]);
  });
  afterEach(() => applySeasonSchedule([]));

  it('예시 결산은 서버 응답 모양과 같다', () => {
    expect(() => SeasonRecapSchema.parse(full)).not.toThrow();
  });

  it('기록이 있는 장만 순서대로 만든다', () => {
    expect(keys(full)).toEqual([
      'open',
      'mine',
      'quiz',
      'goal',
      'fulltime',
      'squad',
      'team',
      'position',
      'rank',
      'kind',
      'champ',
      'cards',
      'next',
    ]);
    expect(keys({ ...full, story: undefined } as never)).toBeNull();
    // 한 명만 은퇴 · 팀 없음: 퀴즈와 최다 득점 장이 없다.
    const one = storyRecap({ retired: 1, team: null, lineup: false, seasonBest: false });
    expect(keys(one)).toEqual([
      'open',
      'mine',
      'fulltime',
      'position',
      'rank',
      'kind',
      'cards',
      'next',
    ]);
    // 은퇴 선수도 팀도 없으면 진행 중인 선수 수만 말하고 공유 카드는 없다.
    const none = storyRecap({ retired: 0, team: null, lineup: false, seasonBest: false });
    expect(keys(none)).toEqual(['open', 'mine', 'next']);
    expect(hasStory(storyRecap({ retired: 0, players: 0, team: null, lineup: false }))).toBe(false);
  });

  it('값은 서버 기록 그대로다', () => {
    const at = (k: string) => storyPages(full).find((p) => p.key === k)!;
    expect(at('open').led).toBe('2,230만');
    expect(at('mine')).toMatchObject({
      led: '600골',
      body: '1,842경기 · 우승 31회 · A매치 187경기',
    });
    expect(at('quiz').quiz).toEqual({ options: [238, 360, 479], right: 360 });
    expect(at('goal')).toMatchObject({ title: '이태오', led: '360골', tenths: 6, card: 'scorer' });
    expect(at('fulltime').led).toBe('115일');
    expect(at('team')).toMatchObject({
      led: '7연승',
      rows: [
        { label: '승', value: '28' },
        { label: '무', value: '3' },
        { label: '패', value: '9' },
        { label: '승률', value: '70%' },
      ],
    });
    expect(at('squad').legend!.map((l) => l.text)).toEqual([
      '직접 키운 선수 3명',
      '영입 6명',
      '유스 2명',
    ]);
    expect(at('squad').squad).toHaveLength(11);
    expect(at('rank')).toMatchObject({ led: '상위 1%', seats: 1 });
    expect(at('kind')).toMatchObject({ led: '연승 본능' });
    expect(at('next')).toMatchObject({ title: '시즌 3이 열렸어요', led: '47세' });
  });

  it('순위는 단계 값에 닿았을 때만, 유형은 채운 것 가운데 가장 드문 것을 고른다', () => {
    if (!hasStory(full)) throw new Error('story');
    expect(storyRanks(full).map((x) => [x.metric, x.pct])).toEqual([
      ['streak', 1],
      ['goals', 5],
      ['apps', 10],
      ['trophies', 20],
    ]);
    const cuts = Object.fromEntries(
      ['goals', 'apps', 'trophies', 'streak'].map((k) => [k, STORY_TOP_LEVELS.map(() => null)]),
    ) as never;
    const none = { ...full.story!, totals: { ...full.story!.totals, cuts } };
    expect(storyRanks({ ...full, story: none } as StoryRecap)).toEqual([]);
    const m = full.story!.mine;
    expect(storyKind({ ...full.story!, mine: { ...m, kinds: { ...m.kinds, streak: 4 } } })).toBe(
      'loyal',
    );
    expect(
      storyKind({
        ...full.story!,
        mine: { ...m, kinds: { streak: 0, veteran: 0, positions: 0, leagues: 0, loyal: 0 } },
      }),
    ).toBeNull();
  });

  it('스쿼드 자리는 어떤 포메이션에서도 겹치지 않게 편다', () => {
    const lineup = full.story.lineup!;
    for (const formation of Object.keys(FORMATIONS) as FormationId[]) {
      const spots = squadSpots({
        ...full,
        story: { ...full.story, lineup: { ...lineup, formation } },
      });
      expect(new Set(spots.map((s) => s.y)).size).toBeLessThanOrEqual(5);
      for (const a of spots)
        for (const b of spots)
          if (a !== b && a.y === b.y) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(16);
      for (const s of spots) {
        expect(s.x).toBeGreaterThanOrEqual(8);
        expect(s.x).toBeLessThanOrEqual(92);
      }
      expect(spots[0]!.y).toBe(91);
    }
  });

  it('한 선수가 상을 여럿 받아도 그림은 한 번만 세운다', () => {
    const r = storyRecap();
    const mvp = r.seasonBest!.find((b) => b.special.kind === 'mvp')!;
    const page = storyPages({
      ...r,
      seasonBest: (['mvp', 'top_scorer', 'top_assist'] as const).map((kind) => ({
        ...mvp,
        special: { ...mvp.special, kind },
      })),
    } as StoryRecap).find((x) => x.key === 'champ')!;
    expect(page.figures!.map((f) => f.careerId)).toEqual([mvp.card.careerId]);
    expect(page.rows).toHaveLength(3);
  });

  it('퀴즈 보기는 서로 다르고 전체 골을 넘지 않는다', () => {
    for (let right = 1; right < 400; right += 7)
      for (const total of [right, right + 1, right * 2, 5000]) {
        const o = quizOptions(right, total);
        if (!o) continue;
        expect(new Set(o).size).toBe(3);
        expect(o).toContain(right);
        expect(Math.max(...o)).toBeLessThanOrEqual(total);
        expect(Math.min(...o)).toBeGreaterThan(0);
      }
    expect(quizOptions(3, 10)).toBeNull();
    expect(quizOptions(600, 600)).toBeNull();
    expect([watchTime(1), watchTime(31), watchTime(32), watchTime(1842)]).toEqual([
      '2시간',
      '47시간',
      '2일',
      '115일',
    ]);
  });

  it('공유 카드는 이름을 빼면 선수 · 팀 이름이 남지 않는다', () => {
    if (!hasStory(full)) throw new Error('story');
    const cards = storyCards(full);
    expect(cards.map((c) => c.key)).toEqual(['scorer', 'squad', 'time', 'rank', 'kind']);
    expect(cards.filter(cardHasNames).map((c) => c.key)).toEqual(['scorer', 'squad']);
    for (const c of cards) {
      const text = [c.small, c.title[1], c.led, c.line, c.ask, storyShareText(c, 2, false)].join(
        ' ',
      );
      expect(text).not.toMatch(/이태오|첫걸음FC|백승하/);
      expect(text).toContain('https://offside-lab.com/');
    }
    expect(storyShareText(cards[0]!, 2, true)).toContain('이태오');
  });

  it.each(['en', 'ja', 'zh'] as const)('%s에서도 장 수가 같고 문구가 비지 않는다', async (lang) => {
    await vi.importActual(`./i18n/${lang}/index.js`);
    if (!hasStory(full)) throw new Error('story');
    const before = storyPages(full).length;
    try {
      setLocale(lang);
      expect(storyPages(full)).toHaveLength(before);
    } finally {
      setLocale('ko');
    }
  });

  it('계측은 허용 목록만, 한 번 여는 동안 한 번씩 보낸다', () => {
    const sent: FunnelEvent[] = [];
    const track = storyTracker(2, (e) => sent.push(e));
    for (const a of ['open', 'page_open', 'page_open', 'quiz_wrong', 'quiz_right', 'react_fun'])
      track(a);
    expect(sent.map((e) => funnelParams(e)!.name)).toEqual([
      'recap_story_open_s2',
      'recap_story_page_open_s2',
      'recap_story_quiz_wrong_s2',
      'recap_story_react_fun_s2',
    ]);
    expect(funnelParams({ kind: 'story', action: '이태오', season: 2 })).toBeNull();
    expect(funnelParams({ kind: 'story', action: 'open', season: 1.5 })).toBeNull();
    for (const action of STORY_ACTIONS) {
      const e = funnelParams({ kind: 'story', action, season: 99 })!;
      expect(e.name).toMatch(/^recap_story_[a-z_]+_s99$/);
      expect(e.name.length).toBeLessThanOrEqual(40);
      expect(e.params).toEqual({});
    }
  });
});
