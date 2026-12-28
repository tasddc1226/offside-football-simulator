// T-11-1000 구글 광고 일일 · 주간 보고. slack-meta-ads.yml이 메타 보고 다음 단계로 돌린다(메타와 따로 한 통).
// 메타 지출은 메타 보고가 발송 상태(app_meta)에 남긴 값을 읽어 합계 한 줄에만 쓴다.
// 값은 에이전트 Worker가 읽어 준다(apps/agents/src/googleAds.ts). 못 읽은 값은 0이 아니라 "조회 실패"로 적는다.
import { pathToFileURL } from 'node:url';
import { accountLastWeek, accountYesterday, change, fmt } from './slack-meta-ads.mjs';
import { deliverOnce, productionDb, slackMessage } from './slack-ops-client.mjs';

const ENDPOINT = 'https://agents.offside-lab.com/internal/run';
const ZONE = 'Asia/Seoul';
const KEY = 'slack:ops:google-ads';
const FAILED = '조회 실패';
const LINK = { label: 'Google Ads', url: 'https://ads.google.com/aw/campaigns' };
const krw = (n) => `${fmt(Math.round(n))} KRW`;
const ok = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** 캠페인별 값과 합계. 실패하면 던진다. */
export async function readGoogleAds(env, since, until, fetcher = fetch) {
  if (!env.AGENTS_READ_TOKEN) throw new Error('Google Ads configuration unavailable');
  const r = await fetcher(`${ENDPOINT}?job=google-ads&since=${since}&until=${until}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.AGENTS_READ_TOKEN}` },
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok)
    throw Object.assign(new Error('Google Ads read request failed'), {
      reason: `HTTP ${r.status}`,
    });
  const x = (await r.json())?.result;
  if (
    x?.since !== since ||
    x.until !== until ||
    x.currency !== 'KRW' ||
    !Array.isArray(x.campaigns) ||
    !x.campaigns.every(
      (c) =>
        typeof c.name === 'string' &&
        ok(c.cost) &&
        ok(c.impressions) &&
        ok(c.clicks) &&
        (c.installs === null || ok(c.installs)),
    )
  )
    throw new Error('Malformed Google Ads report');
  const sum = (k) => x.campaigns.reduce((n, c) => n + c[k], 0);
  return {
    campaigns: x.campaigns,
    adsError: /^[A-Z0-9_]{1,60}$/.test(x.adsError ?? '') ? x.adsError : null,
    total: {
      cost: sum('cost'),
      impressions: sum('impressions'),
      clicks: sum('clicks'),
      // 설치는 Google Ads API로 읽었을 때만 있다.
      installs: x.source === 'ads' ? sum('installs') : null,
    },
  };
}

// 설치를 못 읽었으면 합계 줄에만 적고 캠페인 줄에서는 뺀다.
const installs = (n) => (n === null ? `설치 ${FAILED}` : `설치 ${fmt(n)}`);
const cpi = (c) =>
  c.installs === null ? FAILED : c.installs ? krw(c.cost / c.installs) : '계산 불가 (설치 0건)';
/** 전주 값이 없으면(조회 실패) 비율 대신 그렇게 적는다. */
const diff = (cur, prev) =>
  cur == null ? FAILED : prev == null ? '전주 조회 실패' : change(cur, prev);

/** 같은 기간 메타 지출. 모르면 null. */
const metaSpend = (meta, since) =>
  meta?.version === since && meta.currency === 'KRW' && ok(meta.spend) ? meta.spend : null;
/** 메타 · 구글 지출 합계 한 줄. meta는 메타 보고의 발송 상태이고 version이 그 기간의 첫날이다. 한쪽이라도 모르면 합계를 내지 않는다. */
export function totalLine(meta, google, since, prevGoogle) {
  const m = metaSpend(meta, since);
  const parts = `메타 ${m === null ? FAILED : krw(m)} · 구글 ${google == null ? FAILED : krw(google)}`;
  if (m === null || google == null) return `메타+구글 지출 합계: 계산 안 함 (${parts})`;
  const before =
    prevGoogle != null && ok(meta.prevSpend)
      ? ` · 전주 대비 ${change(m + google, meta.prevSpend + prevGoogle)}`
      : '';
  return `메타+구글 지출 합계 ${krw(m + google)} (${parts})${before}`;
}

const notes = (x) => [
  ...(x.total.installs === null
    ? [
        `설치는 Google Ads API에서만 읽는데 조회하지 못했습니다${x.adsError ? ` (${x.adsError})` : ''}. 지출 · 노출 · 클릭은 GA4에 연결된 Google Ads 값이라 늦게 들어와 덜 잡혔을 수 있습니다.`,
      ]
    : [
        '설치는 Google Ads 전환입니다(안드로이드는 Google Play 설치, iOS는 앱 첫 실행). 광고를 누른 날짜로 세고 며칠 늦게 더 붙습니다.',
      ]),
];
const failedLines = [
  `구글 광고 ${FAILED}. 지출 · 노출 · 클릭 · 설치를 확인하지 못했습니다(0원이라는 뜻이 아닙니다).`,
];

const more = (n, max) => (n > max ? [`그 외 캠페인 ${n - max}개는 콘솔에서 확인하세요.`] : []);

function dailyLines(x) {
  const t = x.total;
  return [
    `지출 ${krw(t.cost)} · 노출 ${fmt(t.impressions)} · 클릭 ${fmt(t.clicks)}`,
    `${installs(t.installs)} · 설치당 비용 ${cpi(t)}`,
    '캠페인별 (지출순):',
    ...x.campaigns
      .slice(0, 10)
      .map(
        (c) =>
          `- ${c.name.slice(0, 60)}: ${krw(c.cost)} · 노출 ${fmt(c.impressions)} · 클릭 ${fmt(c.clicks)}${c.installs === null ? '' : ` · ${installs(c.installs)} · 설치당 ${cpi(c)}`}`,
      ),
    ...more(x.campaigns.length, 10),
  ];
}

function weeklyLines(x, prev) {
  const t = x.total,
    p = prev?.total;
  const before = new Map((prev?.campaigns ?? []).map((c) => [c.name, c]));
  // 지난주에 멈춘 캠페인도 전주 지출이 있으면 0으로 보인다.
  const names = new Set(x.campaigns.map((c) => c.name));
  const rows = [
    ...x.campaigns,
    ...[...before.values()]
      .filter((c) => !names.has(c.name))
      .map((c) => ({
        name: c.name,
        cost: 0,
        impressions: 0,
        clicks: 0,
        installs: t.installs === null ? null : 0,
      })),
  ];
  // 전주를 읽었는데 그 캠페인이 없으면 전주에 집행이 없던 것이다.
  const none = { cost: 0, impressions: 0, clicks: 0, installs: p?.installs === null ? null : 0 };
  const prevOf = (c) => (prev ? (before.get(c.name) ?? none) : null);
  return [
    `지출 ${krw(t.cost)} (${diff(t.cost, p?.cost)}) · 노출 ${fmt(t.impressions)} (${diff(t.impressions, p?.impressions)}) · 클릭 ${fmt(t.clicks)} (${diff(t.clicks, p?.clicks)})`,
    `${installs(t.installs)}${t.installs === null ? '' : ` (${diff(t.installs, p?.installs)})`} · 설치당 비용 ${cpi(t)} (전주 ${p ? cpi(p) : FAILED})`,
    '캠페인별 (지출순):',
    ...rows.slice(0, 8).map((c) => {
      const b = prevOf(c);
      return `- ${c.name.slice(0, 60)}: ${krw(c.cost)} (${diff(c.cost, b?.cost)}) · 노출 ${fmt(c.impressions)} · 클릭 ${fmt(c.clicks)}${c.installs === null ? '' : ` · ${installs(c.installs)} (${diff(c.installs, b?.installs)}) · 설치당 ${cpi(c)} (전주 ${b ? cpi(b) : FAILED})`}`;
    }),
    ...more(rows.length, 8),
  ];
}

/**
 * 읽은 만큼의 점수(구글 지출 > 설치 > 메타 지출 > 전주 지출 > 전주 설치). 같은 기간은 점수가 오를 때만 다시 보낸다.
 */
export const FULL = 31;
export function readScore(cur, metaKnown, prev, weekly) {
  const past = weekly ? prev : { total: { installs: 0 } };
  return (
    (cur ? 16 : 0) +
    (cur && cur.total.installs !== null ? 8 : 0) +
    (metaKnown ? 4 : 0) +
    (past ? 2 : 0) +
    (past && past.total.installs !== null ? 1 : 0)
  );
}

/**
 * 구글 보고 한 통. 못 읽은 것이 있어도 한 번 보내고, 다시 돌려 더 읽히면 그때 새로 보낸다.
 * 이번 기간 구글 값을 읽었는지 돌려준다(이미 온전히 보냈으면 true).
 */
export async function googleAds(db, env, mode, now = Date.now(), fetcher = fetch) {
  if (!['daily', 'weekly'].includes(mode)) throw new Error('Unknown Google Ads mode');
  const weekly = mode === 'weekly';
  const yesterday = accountYesterday(ZONE, now);
  const w = weekly ? accountLastWeek(ZONE, now) : { since: yesterday, until: yesterday };
  const key = `${KEY}:${mode}`;
  const old = await db.get(key);
  const sentScore = old?.since === w.since ? old.score : -1;
  if (sentScore >= FULL) return true;
  const read = (since, until) =>
    readGoogleAds(env, since, until, fetcher).catch((e) => {
      console.error(`Google Ads read failed (${since}~${until}): ${e?.reason ?? 'request error'}`);
      return null;
    });
  const [cur, prev, meta] = await Promise.all([
    read(w.since, w.until),
    weekly ? read(w.prevSince, w.prevUntil) : null,
    db.get(`slack:ops:meta:${env.META_AD_ACCOUNT_ID}:${mode}`),
  ]);
  const score = readScore(cur, metaSpend(meta, w.since) !== null, prev, weekly);
  if (score > sentScore)
    await deliverOnce(
      db,
      key,
      `${w.since}:${score}`,
      env.SLACK_DAILY_WEBHOOK,
      slackMessage(
        weekly ? `📊 ${w.since}~${w.until} 구글 광고 주간 성과` : `🔎 ${w.since} 구글 광고 요약`,
        [
          `OFFSIDE Google Ads · 광고 계정 시간대 ${ZONE}${weekly ? ` · 전주 ${w.prevSince}~${w.prevUntil}` : ''}`,
          totalLine(meta, cur?.total.cost, w.since, prev?.total.cost),
          ...(cur ? (weekly ? weeklyLines(cur, prev) : dailyLines(cur)) : failedLines),
          ...(cur ? notes(cur) : []),
        ],
        [LINK],
      ),
      fetcher,
      { since: w.since, score },
    );
  return cur !== null;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    // 못 읽었으면 "조회 실패"를 보낸 뒤 실행도 실패로 남긴다.
    if (!(await googleAds(await productionDb(), process.env, process.argv[2])))
      process.exitCode = 1;
  } catch {
    console.error(
      'Google Ads report failed. Credentials, URLs and response bodies are not logged.',
    );
    process.exitCode = 1;
  }
}
