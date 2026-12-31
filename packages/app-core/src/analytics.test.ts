import { describe, expect, it } from 'vitest';
import { termPlatform } from '@offside/contracts/acquisition';
import {
  campaignQuery,
  emptyLedger,
  gameParams,
  prune,
  safeReferrer,
  type Career,
  type Params,
} from './analytics-model.js';
import { createTracker } from './analytics-tracker.js';
const career = (cid = 'local-only-uuid'): Career => ({
  cid,
  pos: 'FW',
  trait: 'late',
  bal: { v: 7 },
  career: [],
  retired: false,
});
function setup() {
  let consent = true;
  let ledger = emptyLedger();
  const events: { name: string; params: Params }[] = [];
  const io = {
    allowed: () => consent,
    read: () => structuredClone(ledger),
    write: (v: typeof ledger) => {
      ledger = structuredClone(v);
    },
    now: () => 1700000000000,
    send: (name: string, params: Params) => {
      events.push({ name, params });
    },
  };
  return {
    io,
    tracker: createTracker(io),
    events,
    deny: () => {
      consent = false;
    },
    grant: () => {
      consent = true;
    },
    state: () => ledger,
  };
}
describe('privacy allowlists', () => {
  it.each(['threads', 'instagram'])('preserves registered season1 tags from %s only', (source) => {
    for (const content of [
      's1_story_01',
      's1_story_02',
      's1_choice_01',
      's1_choice_02',
      's1_update_01',
      's1_update_02',
      's1_bio',
      's1_ig_story_01',
    ]) {
      const query = `?utm_source=${source}&utm_medium=social&utm_campaign=season1_launch&utm_content=${content}`;
      expect(
        campaignQuery(`https://offside-lab.com/${query}&email=PRIVATE&gclid=PRIVATE#PRIVATE`),
      ).toBe(query);
    }
    expect(
      campaignQuery(
        `https://offside-lab.com/?utm_campaign=season1_launch&utm_content=s1_unknown&player=PRIVATE`,
      ),
    ).toBe('?utm_campaign=season1_launch');
  });
  it('T-11-769 keeps a Meta placement term only with an allowlisted source', () => {
    const base =
      '?utm_source=meta&utm_medium=paid&utm_campaign=global_test&utm_content=jp_reels_v2';
    expect(
      campaignQuery(`https://offside-lab.com/${base}&utm_term=IG-Instagram_Reels&fbclid=PRIVATE`),
    ).toBe(`${base}&utm_term=ig-instagram_reels`);
    // 치환되지 않은 동적 값 · 이상한 글자는 버린다.
    expect(campaignQuery(`https://offside-lab.com/${base}&utm_term={{placement}}`)).toBe(base);
    expect(campaignQuery(`https://offside-lab.com/${base}&utm_term=a%20b`)).toBe(base);
    // 출처 없이 utm_term만 있는 방문은 캠페인으로 치지 않는다.
    expect(campaignQuery('https://offside-lab.com/?utm_term=an-an')).toBe('');
    expect(termPlatform('ig-instagram_reels')).toBe('ig');
    expect(termPlatform('{{x}}')).toBe('');
  });
  it('keeps the amachuggu partner popup campaign', () => {
    for (const content of ['bs_a', 'bs_b', 'home_popup_a', 'home_popup_b']) {
      const query = `?utm_source=amachuggu&utm_medium=partner&utm_campaign=amachuggu_collab&utm_content=${content}`;
      expect(campaignQuery(`https://offside-lab.com/${query}&uid=PRIVATE`)).toBe(query);
    }
  });
  it('keeps the creator short-form campaign per platform', () => {
    for (const [source, content] of [
      ['tiktok', 'ethio_tiktok'],
      ['youtube', 'ethio_short'],
    ]) {
      const query = `?utm_source=${source}&utm_medium=partner&utm_campaign=creator_test&utm_content=${content}`;
      expect(campaignQuery(`https://offside-lab.com/${query}&ttclid=PRIVATE`)).toBe(query);
    }
  });
  it('keeps the X account campaign (T-11-726)', () => {
    for (const content of ['x_post', 'x_bio']) {
      const query = `?utm_source=x&utm_medium=social&utm_campaign=x_jp&utm_content=${content}`;
      expect(campaignQuery(`https://offside-lab.com/${query}&twclid=PRIVATE`)).toBe(query);
    }
  });
  it('keeps the meta reels ad content per country', () => {
    for (const content of ['jp_reels', 'uk_reels', 'us_reels', 'kr_reels', 'zh_reels']) {
      const query = `?utm_source=meta&utm_medium=paid&utm_campaign=global_test&utm_content=${content}`;
      expect(campaignQuery(`https://offside-lab.com/${query}&fbclid=PRIVATE`)).toBe(query);
    }
  });
  it.each(['launch', 'retirement_share'])(
    'preserves existing campaign %s and content',
    (campaign) => {
      for (const content of ['career', 'retirement', 'feedback', 'update', 'day5']) {
        const query = `?utm_source=threads&utm_medium=social&utm_campaign=${campaign}&utm_content=${content}`;
        expect(campaignQuery(`https://offside-lab.com/${query}`)).toBe(query);
      }
    },
  );
  it('drops arbitrary query, OAuth, campaign values, fragment and referral path', () => {
    expect(
      campaignQuery(
        'https://offside-lab.com/career/private-id?code=secret&email=me@example.com&utm_source=threads&utm_medium=social&utm_campaign=launch&utm_content=me@example.com#gclid=secret',
      ),
    ).toBe('?utm_source=threads&utm_medium=social&utm_campaign=launch');
    expect(campaignQuery('https://offside-lab.com/?utm_source=me@example.com')).toBe('');
    expect(safeReferrer('https://www.threads.com/@person/post/id?token=secret')).toBe(
      'https://threads.com/',
    );
    expect(safeReferrer('https://person.example.com/private')).toBe('');
    expect(safeReferrer('https://threads.com.evil.example/')).toBe('');
    expect(safeReferrer('not a url')).toBe('');
  });
  it('never forwards game objects, IDs or unknown free text', () => {
    expect(
      gameParams({ ...career(), pos: 'real-name', trait: 'email@example.com', bal: { v: NaN } }),
    ).toEqual({ position: 'unknown', player_trait: 'unknown', balance_version: 'unknown' });
  });
});
describe('career boundaries', () => {
  it('dedupes start, first school season and actual retirement across reloads and tabs', () => {
    const h = setup(),
      s = career();
    h.tracker.start(s, null);
    h.tracker.start(s, null);
    s.career.push({});
    h.tracker.firstSeason(s);
    const tab = createTracker(h.io);
    tab.firstSeason(s);
    s.career.push({});
    tab.firstSeason(s);
    s.retired = true;
    tab.retire(s, 'one');
    h.tracker.retire(s);
    expect(h.events.map((e) => e.name)).toEqual([
      'career_start',
      'first_season_complete',
      'career_retire',
    ]);
    expect(h.events[1]?.params.career_origin).toBe('observed_start');
    expect(h.events[2]?.params.ending).toBe('one');
    expect(JSON.stringify(h.events)).not.toContain(s.cid);
  });
  it('consumes after_retirement once; replacement has its own context', () => {
    const h = setup(),
      s = career();
    h.tracker.start(s, null);
    s.retired = true;
    h.tracker.retire(s);
    const next = { ...career('second'), pos: 'GK' };
    h.tracker.start(next, s, 'retire_quick');
    expect(h.events.at(-1)?.params).toMatchObject({
      start_via: 'retire_quick',
      start_context: 'after_retirement',
      position_changed: 'true',
      trait_changed: 'false',
    });
    h.tracker.replace();
    h.tracker.start(career('third'), null);
    expect(h.events.at(-1)?.params).toMatchObject({
      start_via: 'other',
      start_context: 'replace_active',
      position_changed: 'unknown',
      trait_changed: 'unknown',
    });
    expect(h.events.at(-1)?.params.replaced_seasons).toBe('unknown');
    // T-11-990 버린 선수가 끝낸 시즌 구간을 붙인다. 새 선수의 값이나 식별자는 넣지 않는다.
    const left = { ...career('left'), career: [{}, {}, {}] };
    h.tracker.start(career('after-left'), left);
    expect(h.events.at(-1)?.params).toMatchObject({
      start_context: 'replace_active',
      replaced_seasons: '2-5',
    });
    expect(JSON.stringify(h.events)).not.toContain('left');
    h.tracker.start(career('fourth'), null);
    expect(h.events.at(-1)?.params.start_context).toBe('unknown');
    expect(h.events.at(-1)?.params).not.toHaveProperty('replaced_seasons');
  });
  it('does not backfill actions before consent or treat preexisting careers as observed starts', () => {
    const h = setup(),
      s = career();
    h.deny();
    h.tracker.start(s, null);
    s.career.push({});
    h.tracker.firstSeason(s);
    expect(h.state()).toEqual(emptyLedger());
    h.grant();
    expect(h.events).toEqual([]);
    s.career.push({});
    h.tracker.firstSeason(s);
    s.retired = true;
    h.tracker.retire(s);
    expect(h.events).toHaveLength(1);
    expect(h.events[0]?.params.career_origin).toBe('preexisting_or_unknown');
  });
  it('survives denied storage and tag failure without blocking gameplay or retrying', () => {
    const h = setup();
    let attempts = 0;
    const t = createTracker({
      ...h.io,
      read: () => {
        throw new Error('storage');
      },
      write: () => {
        throw new Error('quota');
      },
      send: () => {
        attempts++;
        throw new Error('tag');
      },
    });
    expect(() => {
      t.start(career(), null);
      t.start(career(), null);
    }).not.toThrow();
    expect(attempts).toBe(1);
  });
  it('keeps active career and at most 200 recent entries; expires old retirement context', () => {
    const l = emptyLedger(),
      now = 40 * 86400000;
    l.entries = Array.from({ length: 220 }, (_, i) => ({ id: String(i), at: now - i }));
    l.entries.push({ id: 'active', at: 0 });
    l.entries.push({ id: 'old', at: 0 });
    l.next = { kind: 'after_retirement', id: 'old', pos: 'FW', trait: 'late' };
    prune(l, now, 'active');
    expect(l.entries).toHaveLength(201);
    expect(l.entries[0]?.id).toBe('active');
    expect(l.next).toBeNull();
  });
});

describe('priority-one gameplay measurement', () => {
  it('records first actual phase once, never on creation or a later phase', () => {
    const h = setup(),
      s = career();
    h.tracker.start(s, null);
    expect(h.events.map((e) => e.name)).toEqual(['career_start']);
    h.tracker.play(s, true);
    createTracker(h.io).play(s, true);
    h.tracker.play(s);
    expect(h.events.filter((e) => e.name === 'first_action_complete')).toHaveLength(1);
    expect(h.events.some((e) => e.name === 'career_resume')).toBe(false);
    const old = career('old');
    h.tracker.play(old);
    expect(h.events.filter((e) => e.name === 'first_action_complete')).toHaveLength(1);
  });
  it('does not replay a first action taken before consent, even after a reload', () => {
    const h = setup(),
      s = career();
    h.deny();
    h.tracker.play(s, true);
    h.grant();
    createTracker(h.io, s.cid).play(s);
    expect(h.events.map((e) => e.name)).toEqual(['career_resume']);
    expect(h.events[0]?.params.career_origin).toBe('preexisting_or_unknown');
  });
  it('only records exact 3/5/10/20 season completions and dedupes across tabs', () => {
    const h = setup(),
      s = career();
    h.tracker.start(s, null);
    for (const n of [2, 3, 3, 4, 5, 10, 20, 21]) {
      s.career = Array.from({ length: n }, () => ({}));
      createTracker(h.io).firstSeason(s);
    }
    const events = h.events.filter((e) => e.name === 'career_progress_milestone');
    expect(events.map((e) => e.params.milestone_seasons)).toEqual([3, 5, 10, 20]);
    expect(events.every((e) => e.params.career_origin === 'observed_start')).toBe(true);
    expect(JSON.stringify(events)).not.toContain(s.cid);
    const old = { ...career('old'), career: Array.from({ length: 11 }, () => ({})) };
    h.tracker.firstSeason(old);
    expect(h.events.filter((e) => e.name === 'career_progress_milestone')).toHaveLength(4);
  });
  it('requires gameplay on a restored career, suppresses reloads and resumes after 30 minutes', () => {
    const h = setup(),
      s = career();
    let now = 1700000000000;
    const io = { ...h.io, now: () => now };
    const restored = createTracker(io, s.cid);
    expect(h.events).toEqual([]); // Loading, opening screens, and continue alone do not count.
    restored.play(s);
    expect(h.events.map((e) => e.name)).toEqual(['career_resume']);
    now += 60_000;
    createTracker(io, s.cid).play(s);
    expect(h.events).toHaveLength(1);
    now += 30 * 60_000 - 1;
    restored.play(s);
    expect(h.events).toHaveLength(1);
    now += 30 * 60_000;
    restored.play(s);
    expect(h.events).toHaveLength(2);
    s.retired = true;
    now += 30 * 60_000;
    restored.play(s);
    expect(h.events).toHaveLength(2);
  });
  it('does not mistake a replacement career for the restored career', () => {
    const h = setup(),
      s = career();
    const t = createTracker(h.io, 'old');
    t.start(s, career('old'));
    t.play(s, true);
    expect(h.events.map((e) => e.name)).toEqual(['career_start', 'first_action_complete']);
  });
  it('marks milestones before failing transmission and accepts older ledger entries', () => {
    const h = setup(),
      s = career();
    h.io.write({
      seenStart: true,
      next: null,
      entries: [{ id: s.cid, at: 1700000000000, start: true }],
    });
    let attempts = 0;
    const t = createTracker({
      ...h.io,
      send: () => {
        attempts++;
        throw new Error('blocked');
      },
    });
    s.career = [{}, {}, {}];
    expect(() => t.firstSeason(s)).not.toThrow();
    t.firstSeason(s);
    expect(attempts).toBe(1);
  });
});

it('retains in-memory dedupe if storage is readable but ledger writes fail', () => {
  const h = setup();
  const t = createTracker({
    ...h.io,
    write: () => {
      throw new Error('quota');
    },
  });
  t.start(career(), null);
  t.start(career(), null);
  expect(h.events.map((e) => e.name)).toEqual(['career_start']);
});

describe('winger first-season cohorts', () => {
  it.each([
    ['trial', 7 * 86400000, true],
    ['control', 7 * 86400000 + 1, false],
  ] as const)(
    'keeps the original %s assignment through resume and the 168-hour boundary',
    (group, elapsed, withinWindow) => {
      const h = setup();
      const s = { ...career(), wingerGroup: group };
      const start = h.io.now();
      const key = group + '_' + new Date(start).toISOString().slice(0, 10);
      h.tracker.start(s, null);
      h.tracker.start(s, null);
      h.io.now = () => start + elapsed;
      const resumed = createTracker(h.io);
      s.career.push({});
      resumed.firstSeason(s);
      resumed.firstSeason(s);
      expect(h.events.map((e) => [e.name, e.params.winger_cohort])).toEqual([
        ['career_start', key],
        ['first_season_complete', withinWindow ? key : undefined],
      ]);
    },
  );
  it('ignores unobserved starts and enrolls a second career independently', () => {
    const h = setup();
    const first = { ...career('one'), wingerGroup: 'trial' as const };
    h.deny();
    h.tracker.start(first, null);
    h.grant();
    first.career.push({});
    h.tracker.firstSeason(first);
    h.tracker.start({ ...career('two'), wingerGroup: 'control' }, first);
    expect(h.events[0]?.params.winger_cohort).toBeUndefined();
    expect(h.events[1]?.params.winger_cohort).toMatch(/^control_/);
  });
});
