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

export function engagement(rep: KpiReport, now: number) {
  const { idx, days } = viewOf(rep);
  const today = kst(now).slice(0, 10);
  const complete = days.filter((d) => d < today);
  const get = (d: string, key: string) => valueOn(idx, d, 'impact_' + key);
  const last = complete.filter((d) => get(d, 'daily_tile_view') !== null).at(-1);
  const latest = (key: string) => (last ? get(last, key) : null);
  const section = (prefix: string, labels: Record<string, string>) =>
    Object.entries(labels).map(([key, label]) => ({ label, count: latest(prefix + key) }));
  const slots = Object.entries({
    candidates: '후보',
    peek: '미리 보기',
    boost: '잠재력 강화',
    repick: '상대 변경',
    season: '시즌 결산',
    attendance: '출석',
    prime: '전성기 연장',
    auction: '경매',
    income: '경기 수입',
  }).flatMap(([dim, label]) => {
    const read = (k: string) => (last ? valueOn(idx, last, 'impact_adslot_' + k, [dim]) : null);
    const press = read('press'),
      earned = read('earned'),
      closed = read('closed'),
      failed = read('failed'),
      long = read('long'),
      short = read('short');
    if (!press && !earned && !closed && !failed && !long && !short) return [];
    return [
      {
        label,
        press,
        earned,
        closed,
        failed,
        long,
        timed: long !== null && short !== null ? long + short : null,
      },
    ];
  });
  const groups = ['pick', 'skip'].map((g) => {
    const rate = (offset: number) => {
      let total = 0,
        returns = 0;
      for (const d of complete.slice(-14)) {
        const target = new Date(Date.parse(d) + offset * 86400000).toISOString().slice(0, 10);
        if (target >= today) continue;
        const n = get(d, 'goal_enroll_' + g),
          r = get(target, 'goal_d' + offset + '_' + g);
        if (!n || r === null) continue;
        total += n;
        returns += r;
      }
      return total ? { total, returns, pct: Math.round((1000 * returns) / total) / 10 } : null;
    };
    const enrolled = complete.slice(-14).reduce<number | null>((n, d) => {
      const v = get(d, 'goal_enroll_' + g);
      return v === null ? n : (n ?? 0) + v;
    }, null);
    return { enrolled, label: g === 'pick' ? '선택 유지' : '미선택', d1: rate(1), d7: rate(7) };
  });
  return {
    last,
    groups,
    slots,
    sections: [
      {
        title: '새 커리어',
        items: section('create_', {
          pos: '포지션',
          focus: '주력',
          trait: '특성',
          info: '정보',
          candidates: '후보',
          start: '시작 확정',
        }),
      },
      {
        title: '오늘의 커리어',
        items: section('daily_', {
          tile_view: '홈 노출',
          tile_press: '홈 클릭',
          intro_view: '소개',
          start: '시작',
          resume: '이어하기',
          phase_one: '첫 구간',
          season_one: '시즌 1 완료',
          season_five: '시즌 5 완료',
          finish: '은퇴',
          submitted: '제출 성공',
          submit_failed: '제출 실패',
          submit_late: '마감 후 제출',
        }),
      },
      {
        title: '보상 광고 실패',
        items: section('reward_reason_', {
          no_fill: '광고 없음',
          network: '네트워크',
          timeout: '시간 초과',
          show: '표시 오류',
          consent: '동의',
          no_unit: '단위 없음',
          paused: '일시 중단',
          other: '기타',
        }),
      },
      {
        title: '광고창 체류',
        items: section('reward_open_', {
          lt30: '30초 미만',
          '30_59': '30~59초',
          '60_119': '60~119초',
          '120plus': '120초 이상',
        }),
      },
    ],
  };
}
