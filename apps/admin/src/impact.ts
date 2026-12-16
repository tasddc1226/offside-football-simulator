import type { ImpactReport, KpiReport } from '@offside/contracts';
import { valueOn } from './kpi.ts';
import { viewOf } from './kpi-page.ts';

export const kst = (at: number) => new Date(at + 32400000).toISOString().slice(0, 16);
export const align = (at: number) => Math.ceil(at / 300000) * 300000;
export function releases(raw: string | undefined, now: number) {
  let list: unknown;
  try {
    list = JSON.parse(raw || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.flatMap((x) => {
    if (!Array.isArray(x) || typeof x[0] !== 'string' || !/^v[\d.]+$/.test(x[0])) return [];
    const at = align(Date.parse(x[1]));
    return at <= now && at > now - 26 * 86400000 ? [{ version: x[0], at }] : [];
  });
}

type Window = ImpactReport['windows'][number];
type Metric = Exclude<keyof Window, 'start'>;
export type Line = { label: string; before: number | null; after: number | null; unit: string };
export function compare(windows: Window[], key: Metric, label: string, base?: Metric): Line {
  const calc = (rows: Window[]) => {
    const sum = (k: Metric) => rows.reduce((acc, r) => acc + r[k], 0);
    const d = base ? sum(base) : rows.length;
    return d ? (sum(key) / d) * (base && key !== 'ms' ? 100 : 1) : null;
  };
  return {
    label,
    before: calc(windows.slice(1)),
    after: calc(windows.slice(0, 1)),
    unit: key === 'ms' ? 'ms' : base ? '%' : '',
  };
}
export function daily(rep: KpiReport, at: number) {
  const { idx, days } = viewOf(rep);
  const day = kst(at).slice(0, 10);
  const prev = days
    .filter((x) => x < day)
    .slice(-7)
    .reverse();
  const next = days.filter((x) => x > day).slice(0, 7);
  return (key: string, label: string, base?: string) => {
    const pair = (d: string) => {
      const theme = key.slice(6);
      const n = key.startsWith('theme_')
        ? valueOn(idx, d, 'review_theme') === null && valueOn(idx, d, 'voice_theme') === null
          ? null
          : (valueOn(idx, d, 'review_theme', [theme]) ?? 0) +
            (valueOn(idx, d, 'voice_theme', [theme]) ?? 0)
        : valueOn(idx, d, key);
      const b = base ? valueOn(idx, d, base) : 1;
      return n !== null && b !== null && b > 0 ? { n, b } : null;
    };
    const pairs = next.flatMap((d, i) => {
      const a = prev[i] ? pair(prev[i]!) : null,
        b = pair(d);
      return a && b ? [[a, b] as const] : [];
    });
    const rate = (i: 0 | 1) =>
      pairs.length
        ? (pairs.reduce((s, p) => s + p[i].n, 0) / pairs.reduce((s, p) => s + p[i].b, 0)) *
          (base ? 100 : 1)
        : null;
    const observed = next.map(pair).filter((x) => x !== null);
    return {
      label:
        label +
        ' · ' +
        (pairs.length
          ? pairs.length + '일 비교'
          : observed.length
            ? observed.length + '일 수집'
            : '대기'),
      before: rate(0),
      after:
        rate(1) ??
        (observed.length
          ? (observed.reduce((s, x) => s + x.n, 0) / observed.reduce((s, x) => s + x.b, 0)) *
            (base ? 100 : 1)
          : null),
      unit: base ? '%' : '',
    };
  };
}
