import { valueOn, type Index } from './kpi.ts';

export const labels = {
  first_run: ['첫 방문·실행', '커리어 시작', '첫 훈련 진행', '첫 시즌 완료'],
  first_build: [
    '첫 방문·실행',
    '포지션 화면',
    '후보 화면',
    '선수 확정',
    '첫 훈련 진행',
    '첫 시즌 완료',
  ],
};
export const platforms = ['web', 'ios', 'android'];
export type Path = keyof typeof labels;
export function firstCareer(idx: Index, day: string, path: Path, platform: string) {
  const dims = platform === 'all' ? platforms : [platform];
  const counts: number[] = [];
  for (const [i] of labels[path].entries()) {
    let n = 0;
    for (const dim of dims) {
      const raw = valueOn(idx, day, path + '_' + i, [dim]);
      if (raw === null || raw < 0 || !Number.isSafeInteger(raw)) return null;
      n += raw;
    }
    if (i && n > counts[i - 1]!) return null;
    counts.push(n);
  }
  const start = path === 'first_run' ? 0 : 1;
  const base = counts[start]!;
  const steps = labels[path]
    .map((label, i) => ({
      label,
      n: counts[i]!,
      lost: i > start ? counts[i - 1]! - counts[i]! : null,
      rate: i > start && counts[i - 1] ? counts[i]! / counts[i - 1]! : null,
      share: base ? counts[i]! / base : 0,
    }))
    .slice(start);
  const largest = steps
    .slice(1)
    .reduce((a, b) => ((b.lost ?? 0) > (a.lost ?? 0) ? b : a), steps[0]!);
  return {
    steps,
    base,
    first: counts[0]!,
    done: counts.at(-1)!,
    largest: largest.lost ? largest : null,
  };
}
