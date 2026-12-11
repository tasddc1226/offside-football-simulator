import { beforeEach, describe, expect, it } from 'vitest';
import { loadHOF } from './hof-store.js';
import { legendSnapshot } from './legend.js';
import { saveKey, loadKey } from './storage.js';
import { newGame } from './engine.js';
import { createRng, setActiveRng } from './rng.js';

// vitest의 node 환경에는 localStorage가 없다 — saveKey/loadKey가 쓰는 만큼만 메모리로 흉내낸다.
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  clear() {
    this.store.clear();
  }
}

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();
});

describe('저장/불러오기 라운드트립', () => {
  it('저장한 상태를 그대로 복원한다', () => {
    setActiveRng(createRng(7));
    const g = newGame(
      { name: '홍길동', number: 9, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      7,
    );
    saveKey('ft_save', g);
    const loaded = loadKey<typeof g>('ft_save');
    expect(loaded).not.toBeNull();
    expect(loaded!.name).toBe('홍길동');
    expect(loaded!.attrs).toEqual(g.attrs);
    expect(loaded!.sub).toEqual(g.sub);
    expect(loaded!.rng).toEqual({ seed: 7 });
  });

  it('구버전 저장(sub/rng 없음)도 파싱은 그대로 성공한다 — 마이그레이션은 ui.ts 로드 시점 책임', () => {
    const legacySave = {
      v: 1,
      name: '옛날선수',
      pos: 'MF',
      attrs: { pac: 60, sho: 55, pas: 65, dri: 60, def: 50, phy: 58 },
      // sub, rng, seasonStartSub, bloom, halves 필드가 없는 옛 저장 형식
    };
    saveKey('ft_save', legacySave);
    const loaded = loadKey<typeof legacySave>('ft_save');
    expect(loaded).not.toBeNull();
    expect(loaded!.name).toBe('옛날선수');
    expect((loaded as Record<string, unknown>).sub).toBeUndefined();
    expect((loaded as Record<string, unknown>).rng).toBeUndefined();
  });

  it('없는 키를 불러오면 null', () => {
    expect(loadKey('nope')).toBeNull();
  });

  it('명예의 전당 데이터는 ft_hof 키로 남는다', () => {
    const hof = [{ name: 'A', score: 100 }];
    saveKey('ft_hof', hof);
    expect(loadKey('ft_hof')).toEqual(hof);
  });
});

describe('T-10-005 은퇴 스냅샷', () => {
  it('서버 계약(LegendSnapshotSchema)을 통과하고 CareerRecord 부가 필드는 빠진다', async () => {
    const { LegendSnapshotSchema } = await import('@offside/contracts');

    setActiveRng(createRng(3));
    const g = newGame(
      { name: '스냅샷', number: 11, pos: 'DF', foot: '왼발', type: 'stopper', trait: 'late' },
      3,
    );
    g.career.push({
      year: 2026,
      age: 18,
      club: 'A',
      league: '고교리그',
      apps: 10,
      goals: 1,
      assists: 2,
      cs: 4,
      lgApps: 8,
      rating: 7,
      rank: 2,
      ovr: 60,
      honors: [],
      pro: false,
      comps: [],
      ch: ['cs'],
    } as never);
    g.career.push({ ...g.career[0]!, year: 2027, club: 'B', clubId: 'pl-15' });
    g.trophies.push({ year: 2026, t: '우승', club: 'A' });
    g.trophies.push({ year: 2027, t: '우승', club: 'B', clubId: 'pl-15' });
    const snap = legendSnapshot(g);
    expect(() => LegendSnapshotSchema.parse(snap)).not.toThrow();
    expect(snap.career[0]).not.toHaveProperty('lgApps');
    expect(snap.career[0]).not.toHaveProperty('comps');
    expect(snap).not.toHaveProperty('name');
    // T-10-066: 클럽 id는 있는 기록에만 옮긴다(옛 기록엔 키 자체가 없다).
    expect(snap.lastClubId).toBe(g.club.id);
    expect(snap.career[0]).not.toHaveProperty('clubId');
    expect(snap.career[1]?.clubId).toBe('pl-15');
    expect(snap.trophies[0]).not.toHaveProperty('clubId');
    expect(snap.trophies[1]?.clubId).toBe('pl-15');
    // T-10-086: A매치 골·도움도 남긴다.
    expect(snap.nat).toEqual({ caps: g.nat.caps, goals: g.nat.goals, assists: g.nat.assists });
  });
});

// T-10-034: 진학할 때 1학년으로 시작해 시즌 끝마다 +1 되는 바람에 3시즌 만에 졸업하고, 학년 표시가 한 해씩 앞섰다.
describe('대학 4년', () => {
  it('진학 후 네 시즌을 뛸 수 있고, 학년 표시가 마친 학년과 같다', async () => {
    await import('./index.js');
    const { acceptOption, endSeason, market } = await import('./season.js');
    setActiveRng(createRng(3));
    const s = newGame(
      { name: '대학생', number: 7, pos: 'MF', foot: '오른발', type: 'maker', trait: 'late' },
      3,
    );
    acceptOption(s, { kind: 'uni', name: '대학 진학', desc: '' });
    const notes: string[] = [];
    for (let year = 1; year <= 4; year++) {
      endSeason(s);
      const m = market(s);
      notes.push(m.note);
      const stay = m.options.find((o) => o.kind === 'stay');
      if (year < 4) {
        expect(stay?.desc).toBe(`${year + 1}학년으로 한 시즌 더`);
        acceptOption(s, stay!);
      } else {
        expect(stay).toBeUndefined();
      }
    }
    expect(notes[0]).toContain('대학 1학년을 마쳤습니다');
  });
});

describe('로컬 명예의 전당 30명 한도', () => {
  it('30명이 찬 상태에서 점수가 낮은 선수로 은퇴해도 방금 은퇴한 선수는 남는다', async () => {
    const { retire } = await import('./season.js');
    saveKey(
      'ft_hof',
      Array.from({ length: 30 }, (_, i) => ({ name: `고수${i}`, score: 5000 - i })),
    );
    setActiveRng(createRng(5));
    const g = newGame(
      { name: '막내', number: 7, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      5,
    );
    g.age = 25;
    const entry = retire(g);
    const hof = loadHOF();
    expect(hof).toHaveLength(30);
    expect(hof.at(-1)).toMatchObject({ name: '막내', id: entry.id });
    expect(hof.some((h) => h.name === '고수29')).toBe(false);
    // T-11-266 30명 밖으로 밀려나도 이름표(ft_names)에 남아 화면이 이름을 그린다.
    const { localCareerNames, rememberCareerName, CAREER_NAMES_KEY, CAREER_NAMES_MAX } =
      await import('./hof-store.js');
    expect(localCareerNames().get(entry.id!)).toBe('막내');
    saveKey(
      'ft_hof',
      Array.from({ length: 30 }, (_, i) => ({ name: `고수${i}`, score: 5000 - i })),
    );
    expect(localCareerNames().get(entry.id!)).toBe('막내');
    // 가득 찬 이름표에 하나를 더하면 가장 오래된 이름(방금 은퇴한 선수보다 먼저 들어온 첫 항목)부터 지운다.
    const full = loadKey<Record<string, string>>(CAREER_NAMES_KEY)!;
    for (let i = 1; i < CAREER_NAMES_MAX; i++) full[`c${i}`] = `선수${i}`;
    saveKey(CAREER_NAMES_KEY, full);
    rememberCareerName('new', '새 선수');
    const names = loadKey<Record<string, string>>(CAREER_NAMES_KEY)!;
    expect(Object.keys(names)).toHaveLength(CAREER_NAMES_MAX);
    expect(names[entry.id!]).toBeUndefined();
    expect(names.new).toBe('새 선수');
  });
  it('같은 커리어가 다시 은퇴하면 기록을 바꾸고, 예전에 겹친 기록은 하나로 읽는다(T-10-107)', async () => {
    const { retire } = await import('./season.js');
    saveKey('ft_hof', [
      { name: '겹침', id: 'dup', score: 900 },
      { name: '겹침', id: 'dup', score: 900 },
      { name: '옛 기록', score: 100 },
      { name: '옛 기록', score: 100 },
    ]);
    expect(loadHOF().map((h) => h.name)).toEqual(['겹침', '옛 기록', '옛 기록']);
    setActiveRng(createRng(5));
    const g = newGame(
      { name: '두 번', number: 7, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      5,
    );
    g.age = 25;
    retire(g);
    const again = retire(g);
    expect(loadHOF().filter((h) => h.id === again.id)).toHaveLength(1);
  });
});

describe('T-11-072 은퇴 선수 국적 저장', () => {
  it.each(['BR', 'GB-ENG', 'KR'])(
    '%s 국적을 새 은퇴 기록에 명시하고 기존 스냅샷 계약을 유지한다',
    async (nation) => {
      const { retire } = await import('./season.js');
      const { LegendSnapshotSchema } = await import('@offside/contracts');
      setActiveRng(createRng(5));
      const g = newGame(
        {
          name: '국적 확인',
          number: 7,
          pos: 'FW',
          foot: '오른발',
          type: 'poacher',
          trait: 'late',
          nation,
        },
        5,
      );
      g.age = 25;
      const h = retire(g);
      expect(h.nation).toBe(nation);
      expect(loadHOF().find((x) => x.id === h.id)?.nation).toBe(nation);
      expect(LegendSnapshotSchema.parse(h.detail)).toEqual(h.detail);
      expect(h.detail).not.toHaveProperty('nation');
    },
  );

  it('loadHOF는 같은 커리어 원본으로만 보완하고 저장된 옛 기록을 덮어쓰지 않는다', async () => {
    setActiveRng(createRng(5));
    const g = newGame(
      {
        name: '국적 확인',
        number: 7,
        pos: 'FW',
        foot: '오른발',
        type: 'poacher',
        trait: 'late',
        nation: 'BR',
      },
      5,
    );
    g.retired = true;
    saveKey('ft_save', g);
    const old = [
      { id: g.cid, name: g.name, score: 100, title: '기존 칭호' },
      { id: 'other', name: g.name, score: 50 },
    ];
    saveKey('ft_hof', old);
    expect(loadHOF()[0]).toEqual({ ...old[0], nation: 'BR' });
    expect(loadHOF()[1]).toEqual(old[1]);
    expect(loadKey('ft_hof')).toEqual(old);
  });
});

// T-11-224: 고교·대학에서 너무 잘 크면 제의 후보가 비어 K3 최약체 입단 테스트만 남았다.
describe('아마추어 고OVR 제의', () => {
  it('하한에 걸려도 갈 수 있는 구단 중 센 곳에서 제의가 온다', async () => {
    await import('./index.js');
    const { acceptOption, makeOffers } = await import('./season.js');
    const { clubsIn } = await import('./engine.js');
    setActiveRng(createRng(5));
    const s = newGame(
      { name: '대학생', number: 9, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      5,
    );
    acceptOption(s, { kind: 'uni', name: '대학 진학', desc: '' });
    for (const key of Object.keys(s.sub)) s.sub[key] = 99;
    const weakestK3 = clubsIn('k3').sort((a, b) => a.str - b.str)[0]!;
    const offers = makeOffers(s);
    expect(offers.length).toBeGreaterThan(0);
    expect(offers.map((o) => o.name)).not.toContain(weakestK3.name);
  });
});

// T-11-737: 평가값이 최상위 구단보다 훨씬 높으면(OVR 99 + 좋은 평점) 하한에 걸려 제의가 0개였다(라운지 '로마 감옥').
describe('최상위 선수 자유계약 제의', () => {
  it('OVR 99에 평점이 좋아도 다른 최상위 구단의 제의가 온다', async () => {
    await import('./index.js');
    const { makeOffers } = await import('./season.js');
    const { CLUBS } = await import('./data.js');
    const top = Math.max(...CLUBS.map((c) => c.str));
    const roma = CLUBS.find((c) => c.leagueId === 'sa' && c.str < top - 5)!;
    for (let seed = 1; seed <= 30; seed++) {
      setActiveRng(createRng(seed));
      const s = newGame(
        { name: '전성기', number: 3, pos: 'FW', foot: '왼발', type: 'poacher', trait: 'normal' },
        seed,
      );
      Object.assign(s, { club: { ...roma }, leagueId: 'sa', age: 27, contract: null, fame: 100 });
      for (const key of Object.keys(s.sub)) s.sub[key] = 99;
      s.career.push({
        ...s.career[0],
        y: s.year,
        age: 26,
        apps: 34,
        rating: 7.8,
        mil: false,
      } as never);
      const offers = makeOffers(s);
      expect(offers.length).toBeGreaterThan(0);
      for (const o of offers) {
        expect(o.clubId).not.toBe(roma.id);
        expect(o.str).toBeGreaterThanOrEqual(top - 6);
      }
    }
  });
});

// T-11-925 오퍼 다양화(건의 vox_9570): 밸런스 offerSpread · offerEliteFloor · offerPlayedMult. 기본값은 예전 동작 그대로다
// (golden · daily 스냅샷이 지킨다). 여기서는 켠 값에서의 동작과 난수 소비가 같다는 것을 본다.
describe('T-11-925 오퍼 다양화 밸런스', () => {
  const topPlayer = async (seed: number) => {
    await import('./index.js');
    const { CLUBS } = await import('./data.js');
    const top = Math.max(...CLUBS.map((c) => c.str));
    const roma = CLUBS.find((c) => c.leagueId === 'sa' && c.str < top - 5)!;
    setActiveRng(createRng(seed));
    const s = newGame(
      { name: '전성기', number: 3, pos: 'FW', foot: '왼발', type: 'poacher', trait: 'normal' },
      seed,
    );
    Object.assign(s, { club: { ...roma }, leagueId: 'sa', age: 27, contract: null, fame: 100 });
    for (const key of Object.keys(s.sub)) s.sub[key] = 99;
    s.career.push({ ...s.career[0], age: 26, apps: 34, rating: 7.8, mil: false } as never);
    return { s, top };
  };
  const withBal = async <T>(values: Record<string, number>, fn: () => T | Promise<T>) => {
    const { applyBalance } = await import('./balance.js');
    applyBalance(values);
    try {
      return await fn();
    } finally {
      applyBalance({});
    }
  };

  it('offerEliteFloor를 넓히면 최상위 선수에게 전력 최상위-6 아래 구단도 제의한다(하한은 그 폭까지)', async () => {
    const { makeOffers } = await import('./season.js');
    let below = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { s, top } = await topPlayer(seed);
      const offers = await withBal({ offerEliteFloor: 12, offerSpread: 60 }, () => makeOffers(s));
      expect(offers.length).toBeGreaterThan(0);
      for (const o of offers) {
        expect(o.str).toBeGreaterThanOrEqual(top - 12);
        if (o.str < top - 6) below++;
      }
    }
    expect(below).toBeGreaterThan(0);
  });

  it('켠 값에서도 뽑기마다 난수를 한 번만 쓴다(제의 수가 같으면 뒤따르는 난수도 같다)', async () => {
    const { makeOffers } = await import('./season.js');
    const { rnd } = await import('./rng.js');
    // 기본 후보가 이미 3곳 넘게 있는 최상위 선수라 하한을 넓혀도 제의 수(ri(1,3))가 같다. 후보가 3곳보다 적은 선수는
    // 하한을 넓히면 제의가 늘 수 있다(그때는 뒤 난수가 밀린다 — 기본값에선 생기지 않는다).
    for (let seed = 1; seed <= 20; seed++) {
      const a = await topPlayer(seed);
      const base = makeOffers(a.s).length;
      const nextBase = rnd();
      const b = await topPlayer(seed);
      const wide = await withBal(
        { offerSpread: 60, offerEliteFloor: 12, offerPlayedMult: 0.1 },
        () => makeOffers(b.s).length,
      );
      expect(wide).toBe(base);
      expect(rnd()).toBe(nextBase);
    }
  });

  it('offerPlayedMult를 낮추면 이미 뛴 구단의 제의가 줄어든다', async () => {
    const { makeOffers } = await import('./season.js');
    const { CLUBS } = await import('./data.js');
    const count = async (values: Record<string, number>, played: string[]) => {
      let hits = 0;
      for (let seed = 1; seed <= 150; seed++) {
        const { s } = await topPlayer(seed);
        for (const id of played)
          s.career.push({ ...s.career[0], clubId: id, pro: true, mil: false, age: 22 } as never);
        const offers = await withBal(values, () => makeOffers(s));
        hits += offers.filter((o) => played.includes(o.clubId)).length;
      }
      return hits;
    };
    const top = Math.max(...CLUBS.map((c) => c.str));
    const played = CLUBS.filter((c) => c.str >= top - 3 && c.leagueId !== 'sa').map((c) => c.id);
    const base = await count({}, played);
    const low = await count({ offerPlayedMult: 0.1 }, played);
    expect(base).toBeGreaterThan(20);
    expect(low).toBeLessThan(base * 0.6);
  });

  it('이미 뛴 구단 배수: clubId 없는 옛 시즌은 이름으로 맞추고, 임대 시즌은 세지 않는다', async () => {
    const { makeOffers } = await import('./season.js');
    const { CLUBS } = await import('./data.js');
    const top = Math.max(...CLUBS.map((c) => c.str));
    const targets = CLUBS.filter((c) => c.str >= top - 3 && c.leagueId !== 'sa');
    const run = async (rec: (c: (typeof CLUBS)[number]) => Record<string, unknown>) => {
      let hits = 0;
      for (let seed = 1; seed <= 150; seed++) {
        const { s } = await topPlayer(seed);
        for (const c of targets)
          s.career.push({ ...s.career[0], pro: true, mil: false, age: 22, ...rec(c) } as never);
        const offers = await withBal({ offerPlayedMult: 0.1 }, () => makeOffers(s));
        hits += offers.filter((o) => targets.some((c) => c.id === o.clubId)).length;
      }
      return hits;
    };
    const byId = await run((c) => ({ clubId: c.id, club: c.name }));
    const byName = await run((c) => ({ clubId: undefined, club: c.name }));
    const loan = await run((c) => ({ clubId: c.id, club: c.name, loan: true }));
    expect(byName).toBe(byId);
    expect(loan).toBeGreaterThan(byId * 2);
  });
});

describe('T-11-257 임대', () => {
  const setup = async () => {
    await import('./index.js');
    const season = await import('./season.js');
    const { CLUBS } = await import('./data.js');
    setActiveRng(createRng(9));
    const s = newGame(
      { name: '임대생', number: 9, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      9,
    );
    const parent = CLUBS.find((c) => c.leagueId === 'pl' && c.str >= 80)!;
    Object.assign(s, { club: { ...parent }, leagueId: 'pl', age: 21, phase: 0 });
    s.contract = { years: 2, salary: 5000 };
    s.flags.loanReq = s.year - 1;
    return { s, parent, ...season };
  };
  it('요청한 다음 시장에 임대 제의가 오고, 잘 뛰고 돌아오면 복귀·완전 이적을 고른다', async () => {
    const { s, parent, market, acceptOption } = await setup();
    const m = market(s);
    const loans = m.options.filter((o) => o.kind === 'offer' && o.loan === 'out');
    expect(loans.length).toBeGreaterThan(0);
    for (const o of loans) expect(o).toMatchObject({ years: 1, salary: 5000, fee: 0 });
    const pick = loans[0]!;
    acceptOption(s, pick, m.options);
    expect(s.loan?.club.id).toBe(parent.id);
    expect(s.club.id).toBe(pick.kind === 'offer' ? pick.clubId : '');
    expect(s.contract).toEqual({ years: 2, salary: 5000 });

    s.career.push({
      ...{ year: s.year, age: s.age, club: s.club.name, clubId: s.club.id, league: '-' },
      ...{ apps: 30, goals: 6, assists: 3, cs: 0, rating: 7.1, rank: 3, ovr: 60, honors: [] },
      ...{ pro: true, loan: true },
    });
    s.year++;
    s.age++;
    s.contract = { years: 1, salary: 5000 };
    const m2 = market(s);
    const back = m2.options.find((o) => o.kind === 'stay' && o.loanBack);
    const buy = m2.options.find((o) => o.kind === 'offer' && o.loan === 'buy');
    expect(back).toBeTruthy();
    expect(buy && buy.kind === 'offer' && buy.clubId).toBe(s.club.id);
    expect(m2.options.some((o) => o.kind === 'offer' && o.clubId === parent.id && !o.loan)).toBe(
      false,
    );
    const bought = structuredClone(s);
    acceptOption(bought, buy!, m2.options);
    expect(bought.chains?.some((c) => c.id === 'loan-return-talk')).toBeFalsy();
    acceptOption(s, back!, m2.options);
    expect(s.club.id).toBe(parent.id);
    expect(s.loan).toBeUndefined();
    expect(s.trust).toBe(2);
    const { playPhase } = await import('./turn.js');
    const { resolveChoice } = await import('./event-runner.js');
    const { loadSave } = await import('./save.js');
    expect(playPhase(s).ev).toBe('loan-return-talk');
    for (const [i, id] of ['loan-review-starts', 'loan-review-minutes'].entries()) {
      const copy = structuredClone(s);
      resolveChoice(copy, 'loan-return-talk', i);
      const loaded = loadSave(JSON.parse(JSON.stringify(copy)))!.G;
      expect(playPhase(loaded).ev).toBe(id);
      const stat = i === 0 ? 'starts' : 'mins';
      const target = i === 0 ? 5 : 450;
      loaded.season[stat] = target - 1;
      const miss = structuredClone(loaded);
      const trust = miss.trust;
      resolveChoice(miss, id, 0);
      expect(miss.trust).toBe(trust);
      loaded.season[stat] = target;
      loaded.trust = 0;
      resolveChoice(loaded, id, 0);
      expect(loaded.trust).toBeGreaterThan(0);
      expect(loaded.chains?.some((c) => c.id === id)).toBe(false);
    }
  });
  it('요청하지 않았거나 임대 중에 입대 기한이 오면 임대 제의가 없다', async () => {
    const { s, loanEligible } = await setup();
    expect(loanEligible(s)).toBe(true);
    expect(loanEligible({ ...s, flags: {} })).toBe(false);
    expect(loanEligible({ ...s, age: 27 })).toBe(false);
    expect(loanEligible({ ...s, contract: { years: 0, salary: 5000 } })).toBe(false);
  });
});
