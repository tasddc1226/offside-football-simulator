// 데일리 시드 챌린지 PR-0: 대량 '기록 → 재현 → 같은 해시' 점검.
// 판마다 화면처럼 입력을 저널로 기록하고(표시 함수 감시 · 세이브 다시 불러오기 · 최신 밸런스 · 전력표 흔들기 포함), 전부 기록한 뒤
// 다른 순서로 저널만 가지고 다시 돌려(replayDaily) 결과 상태 해시가 같은지 본다.
//   pnpm --filter @offside/fulltime-sim daily-replay            # 1만 판
//   N=500 pnpm --filter @offside/fulltime-sim daily-replay
import { createHash } from 'node:crypto';
import { setLatestBalance } from '@offside/game/balance';
import { setLatestClubStrength, latestClubStrength } from '@offside/game/clubStrength';
import {
  dailyCanonical,
  replayDaily,
  type DailyJournal,
  type DailySpec,
} from '@offside/game/daily';
import { dailySpecOf, playDaily } from '@offside/game/__fixtures__/play-daily';
import { legendScore } from '@offside/game/legend';

const N = Number(process.env.N ?? 10_000);
const hash = (x: string) => createHash('sha256').update(x).digest('hex').slice(0, 16);

/** 입력 사이에 '서버 최신' 밸런스 · 전력표를 바꾼다. 데일리 판은 고정 값이라 결과가 바뀌면 안 된다. */
let bump = 100;
const between = (r: () => number) => {
  if (r() < 0.02)
    setLatestBalance({
      version: ++bump,
      values: { potMean: 60 + Math.floor(r() * 30), premiumSMult: 1 + Math.floor(r() * 4) },
    });
  if (r() < 0.01) {
    const cur = latestClubStrength();
    const values = Object.fromEntries(
      Object.entries(cur.values).map(([k, v]) => [
        k,
        Math.max(1, Math.min(99, v + (r() < 0.5 ? -3 : 3))),
      ]),
    );
    setLatestClubStrength({ ...cur, v: cur.v + 1, values });
  }
};

type Rec = { spec: DailySpec; j: string; digest: string; score: number; ops: number };
const recs: Rec[] = [];
let stray = 0;
let mutated = 0;
const strayAt = new Set<string>();
const t0 = performance.now();
for (let i = 0; i < N; i++) {
  const spec = dailySpecOf(i);
  const res = playDaily(spec, 0x51ed + i * 31, {
    audit: process.env.AUDIT !== '0',
    reload: process.env.RELOAD === '0' ? 0 : 0.05,
    between: process.env.BETWEEN === '0' ? undefined : between,
  });
  stray += res.stray;
  mutated += res.mutated;
  res.strayAt.forEach((s) => strayAt.add(s));
  recs.push({
    spec,
    j: JSON.stringify(res.run.j),
    digest: hash(dailyCanonical(res.run.s, res.rng)),
    score: legendScore(res.run.s),
    ops: res.run.j.ops.length,
  });
}
const t1 = performance.now();
// 다른 '최신' 값을 걸어 둔 채 거꾸로 재현한다(판 사이 전역 상태가 새지 않는지).
setLatestBalance({ version: 999, values: { potMean: 90 } });
let ok = 0;
const fails: { i: number; why: string }[] = [];
for (let i = N - 1; i >= 0; i--) {
  const rec = recs[i]!;
  const rep = replayDaily(rec.spec, JSON.parse(rec.j) as DailyJournal);
  if (!rep.ok) fails.push({ i, why: `op ${rep.at}: ${rep.error}` });
  else if (hash(dailyCanonical(rep.s, rep.rng)) !== rec.digest)
    fails.push({ i, why: `digest (score ${legendScore(rep.s)} vs ${rec.score})` });
  else ok++;
}
const t2 = performance.now();
const ops = recs.map((r) => r.ops).sort((a, b) => a - b);
const bytes = recs.map((r) => r.j.length).sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      careers: N,
      reproduced: ok,
      rate: `${((ok / N) * 100).toFixed(2)}%`,
      strayDraws: stray,
      mutatingRenders: mutated,
      strayAt: [
        ...new Set(
          [...strayAt].map((x) =>
            x
              .split(' | ')
              .slice(2, 5)
              .map((y) => y.trim().replace(/\(.*\//, '('))
              .join(' < '),
          ),
        ),
      ],
      fails: fails.slice(0, 10),
      recordMs: Math.round(t1 - t0),
      replayMs: Math.round(t2 - t1),
      replayMsPerCareer: +((t2 - t1) / N).toFixed(2),
      opsP50: ops[N >> 1],
      opsMax: ops[N - 1],
      journalBytesP50: bytes[N >> 1],
      journalBytesMax: bytes[N - 1],
    },
    null,
    2,
  ),
);
if (ok !== N || stray || mutated) process.exit(1);
