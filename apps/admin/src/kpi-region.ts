// T-11-976 해외 비중: GA4 국가 묶음(`묶음:플랫폼`) · 기기 언어 지표와 스토어 국가별 아이템 결제를 기간 표로 접는다.
import { KPI_LANGS, KPI_REGIONS } from '@offside/contracts/kpi-rules';
import { valueOn } from './kpi.ts';
import type { KpiView } from './kpi-page.ts';

export const REGION_LABEL: Record<string, string> = {
  kr: '한국',
  twhk: '대만 · 홍콩',
  jp: '일본',
  en_adv: '영어권 선진',
  sea: '동남아',
  other: '그 밖',
  unknown: '국가 모름',
};
export const LANG_LABEL: Record<string, string> = {
  ko: '한국어',
  en: '영어',
  ja: '일본어',
  zh: '중국어',
  other: '그 밖',
};
const PLATFORMS = ['web', 'ios', 'android'] as const;
const APP = ['ios', 'android'] as const;

export type SplitRow = {
  key: string;
  label: string;
  /** 값이 들어온 날의 평균 활성 유저. */
  dau: number;
  /** 전체 활성 가운데 몫(0~1). */
  share: number | null;
  newUsers: number;
  d1: number | null;
  d7: number | null;
  /** 앱(iOS · Android)만 본 D1. 언어 표에는 없다. */
  appD1: number | null;
  earned: number;
  /** 스토어 국가 기준 아이템 결제(원 · 건). 언어 표에는 없다. */
  iapKrw: number | null;
  iapCount: number | null;
};

const sum = (v: KpiView, metric: string, dims: readonly string[]) =>
  v.days.reduce((s, d) => s + (valueOn(v.idx, d, metric, dims) ?? 0), 0);

/** 기간 재방문(가중 평균). 분자 · 분모가 같은 날 같은 나눔에 함께 있을 때만 센다(D7은 일주일 늦게 찬다). */
function retained(v: KpiView, n: 1 | 7, suffix: string, dims: readonly string[]) {
  let back = 0;
  let base = 0;
  for (const d of v.days)
    for (const dim of dims) {
      const r = valueOn(v.idx, d, `d${n}_retained_${suffix}`, [dim]);
      const c = valueOn(v.idx, d, `retention_cohort_${suffix}`, [dim]);
      if (r === null || !c) continue;
      back += r;
      base += c;
    }
  return base ? back / base : null;
}

function table(
  v: KpiView,
  suffix: 'region' | 'lang',
  keys: readonly string[],
  labels: Record<string, string>,
) {
  // GA4 수집이 아직 없어도 결제(스토어 국가)가 있으면 그 열만으로 표를 보인다. 일평균은 GA4가 들어온 날로만 나눈다.
  const days = v.days.filter((d) => valueOn(v.idx, d, `dau_${suffix}`) !== null).length;
  const dimsOf = (key: string, platforms: readonly string[] = PLATFORMS) =>
    suffix === 'region' ? platforms.map((p) => `${key}:${p}`) : [key];
  const total = v.days.reduce((s, d) => s + (valueOn(v.idx, d, `dau_${suffix}`) ?? 0), 0);
  return keys
    .map((key): SplitRow => {
      const dims = dimsOf(key);
      const active = sum(v, `dau_${suffix}`, dims);
      const region = suffix === 'region';
      const count = region
        ? v.days.reduce<number | null>((s, d) => {
            const x = valueOn(v.idx, d, 'iap_count_region', [key]);
            return x === null ? s : (s ?? 0) + x;
          }, null)
        : null;
      return {
        key,
        label: labels[key] ?? key,
        dau: days ? active / days : 0,
        share: total ? active / total : null,
        newUsers: sum(v, `new_users_${suffix}`, dims),
        d1: retained(v, 1, suffix, dims),
        d7: retained(v, 7, suffix, dims),
        appD1: region ? retained(v, 1, suffix, dimsOf(key, APP)) : null,
        earned: sum(v, `reward_earned_${suffix}`, dims),
        iapKrw: count === null ? null : sum(v, 'iap_krw_region', [key]),
        iapCount: count,
      };
    })
    .filter((r) => r.dau > 0 || r.newUsers > 0 || (r.iapCount ?? 0) > 0);
}

/** 국가 묶음 표. GA4 묶음 지표도 스토어 국가별 결제도 없으면 빈 배열. */
export const regionTable = (v: KpiView) =>
  table(v, 'region', [...KPI_REGIONS, 'unknown'], REGION_LABEL);
/** 기기 언어 표. */
export const langTable = (v: KpiView) => table(v, 'lang', KPI_LANGS, LANG_LABEL);

/** 기간 활성 유저 가운데 한국 밖의 몫(국가 모름은 뺀다). 수집 전이면 null. */
export function overseasShare(v: KpiView) {
  const rows = regionTable(v).filter((r) => r.key !== 'unknown');
  const total = rows.reduce((s, r) => s + r.dau, 0);
  const kr = rows.find((r) => r.key === 'kr')?.dau ?? 0;
  return total ? (total - kr) / total : null;
}
