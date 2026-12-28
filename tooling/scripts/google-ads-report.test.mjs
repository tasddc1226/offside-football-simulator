import { describe, expect, it, vi } from 'vitest';
import { googleAds } from './google-ads-report.mjs';

const env = {
  AGENTS_READ_TOKEN: 'private-token',
  META_AD_ACCOUNT_ID: '123',
  SLACK_DAILY_WEBHOOK: 'https://discord.com/api/webhooks/1/daily',
};
const tuesday = Date.parse('2026-12-29T00:05:00Z');
const monday = Date.parse('2026-12-28T00:15:00Z');
const c = (name, cost, installs) => ({ name, cost, impressions: 1000, clicks: 50, installs });

function fixture(answer, meta) {
  const state = new Map();
  if (meta) state.set(`slack:ops:meta:123:${meta.mode}`, { currency: 'KRW', ...meta });
  const sent = [];
  const x = { state, sent, answer };
  x.db = { get: async (k) => state.get(k), set: async (k, v) => state.set(k, v) };
  x.fetcher = vi.fn(async (url, opts) => {
    if (url.startsWith('https://discord.com/')) {
      sent.push(JSON.parse(opts.body).content);
      return new Response('ok');
    }
    expect(opts.headers.Authorization).toBe('Bearer private-token');
    const q = new URL(url).searchParams;
    const [since, until] = [q.get('since'), q.get('until')];
    const campaigns = x.answer(since);
    if (!campaigns) return new Response('down', { status: 502 });
    const ga4 = campaigns.some((r) => r.installs === null);
    return Response.json({
      result: {
        source: ga4 ? 'ga4' : 'ads',
        since,
        until,
        currency: 'KRW',
        campaigns,
        ...(ga4 ? { adsError: 'SERVICE_DISABLED' } : {}),
      },
    });
  });
  x.run = (mode, now) => googleAds(x.db, env, mode, now, x.fetcher);
  return x;
}

describe('구글 광고 보고', () => {
  it('어제(KST) 합계 · 캠페인별 값과 메타 합계를 한 번 보낸다', async () => {
    const x = fixture(() => [c('KR <!channel>', 20000, 80), c('iOS', 6000, 0)], {
      mode: 'daily',
      version: '2026-12-28',
      spend: 14000,
    });
    await x.run('daily', tuesday);
    const t = x.sent[0];
    expect(t).toContain('2026-12-28 구글 광고 요약');
    expect(t).toContain('메타+구글 지출 합계 40,000 KRW (메타 14,000 KRW · 구글 26,000 KRW)');
    expect(t).toContain('지출 26,000 KRW · 노출 2,000 · 클릭 100');
    expect(t).toContain('설치 80 · 설치당 비용 325 KRW');
    expect(t).toContain('iOS: 6,000 KRW · 노출 1,000 · 클릭 50 · 설치 0 · 설치당 계산 불가');
    expect(t).not.toContain('조회 실패');
    await x.run('daily', tuesday);
    expect(x.sent).toHaveLength(1);
  });

  it('메타가 실패했거나 지난 날짜 값만 있으면 합계를 내지 않고 구글은 보낸다', async () => {
    const x = fixture(() => [c('KR', 20000, 80)], {
      mode: 'daily',
      version: '2026-12-27',
      spend: 14000,
    });
    await x.run('daily', tuesday);
    expect(x.sent[0]).toContain('합계: 계산 안 함 (메타 조회 실패 · 구글 20,000 KRW)');
    expect(x.sent[0]).toContain('설치 80');
  });

  it('구글이 실패하면 0원이 아니라 조회 실패로 한 번 알리고, 다시 읽히면 온전히 보낸다', async () => {
    const x = fixture(() => null, { mode: 'daily', version: '2026-12-28', spend: 14000 });
    await x.run('daily', tuesday);
    await x.run('daily', tuesday);
    expect(x.sent).toHaveLength(1);
    expect(x.sent[0]).toContain('구글 광고 조회 실패');
    expect(x.sent[0]).toContain('메타 14,000 KRW · 구글 조회 실패');
    expect(x.sent[0]).not.toMatch(/(^|\D)0 KRW/);
    x.answer = () => [c('KR', 20000, 80)];
    await x.run('daily', tuesday);
    expect(x.sent).toHaveLength(2);
    expect(x.sent[1]).toContain('설치 80');
  });

  it('자격 증명이 없으면 부르지 않고 조회 실패로 적는다', async () => {
    const x = fixture(() => [c('KR', 1, 1)]);
    await googleAds(x.db, { ...env, AGENTS_READ_TOKEN: '' }, 'daily', tuesday, x.fetcher);
    expect(x.sent[0]).toContain('구글 광고 조회 실패');
    expect(x.fetcher).toHaveBeenCalledTimes(1);
  });

  it('GA4로 대신 읽은 날은 설치만 조회 실패로 적고 까닭을 남긴다', async () => {
    const x = fixture(() => [c('KR', 20000, null)]);
    await x.run('daily', tuesday);
    expect(x.sent[0]).toContain('지출 20,000 KRW');
    expect(x.sent[0]).toContain('설치 조회 실패 · 설치당 비용 조회 실패');
    expect(x.sent[0]).toContain('(SERVICE_DISABLED)');
    // 캠페인 줄마다 같은 말을 되풀이하지 않는다.
    expect(x.sent[0].match(/설치 조회 실패/g)).toHaveLength(1);
  });

  it('주간은 전주와 비교하고 멈춘 · 새 캠페인을 가린다', async () => {
    const x = fixture(
      (since) =>
        since === '2026-12-21'
          ? [c('KR', 90000, 300), c('NEW', 10000, 50)]
          : [c('KR', 100000, 400), c('OLD', 25000, 100)],
      { mode: 'weekly', version: '2026-12-21', spend: 50000, prevSpend: 25000 },
    );
    await x.run('weekly', monday);
    const t = x.sent[0];
    expect(t).toContain('2026-12-21~2026-12-27 구글 광고 주간 성과');
    expect(t).toContain('전주 2026-12-14~2026-12-20');
    expect(t).toContain('합계 150,000 KRW (메타 50,000 KRW · 구글 100,000 KRW) · 전주 대비 +0%');
    expect(t).toContain('지출 100,000 KRW (-20%)');
    expect(t).toContain('설치 350 (-30%) · 설치당 비용 286 KRW (전주 250 KRW)');
    expect(t).toContain('KR: 90,000 KRW (-10%)');
    expect(t).toContain('NEW: 10,000 KRW (전주 없음)');
    expect(t).toContain('OLD: 0 KRW (-100%)');
  });

  it('전주만 실패하면 이번 주는 보내고 비교만 조회 실패로 적는다', async () => {
    const x = fixture((since) => (since === '2026-12-21' ? [c('KR', 90000, 300)] : null));
    await x.run('weekly', monday);
    expect(x.sent[0]).toContain('지출 90,000 KRW (전주 조회 실패)');
    expect(x.sent[0]).toContain('(전주 조회 실패)');
    expect(x.sent[0]).not.toContain('전주 없음');
  });

  it('메타가 나중에 읽히면 합계를 넣어 다시 보내고, 덜 읽힌 재실행은 보내지 않는다', async () => {
    const x = fixture(() => [c('KR', 20000, null)]);
    expect(await x.run('daily', tuesday)).toBe(true);
    x.answer = () => null;
    expect(await x.run('daily', tuesday)).toBe(false);
    expect(x.sent).toHaveLength(1);
    x.answer = () => [c('KR', 20000, 80)];
    await x.run('daily', tuesday);
    expect(x.sent[1]).toContain('메타 조회 실패');
    x.state.set('slack:ops:meta:123:daily', { version: '2026-12-28', currency: 'KRW', spend: 1 });
    await x.run('daily', tuesday);
    expect(x.sent[2]).toContain('합계 20,001 KRW');
    await x.run('daily', tuesday);
    expect(x.sent).toHaveLength(3);
  });

  it('주간은 이번 주 설치가 새로 읽히면 전주가 실패해도 다시 보낸다', async () => {
    const x = fixture(() => [c('KR', 20000, null)]);
    await x.run('weekly', monday);
    x.answer = (since) => (since === '2026-12-21' ? [c('KR', 20000, 80)] : null);
    await x.run('weekly', monday);
    expect(x.sent).toHaveLength(2);
    expect(x.sent[1]).toContain('설치 80');
  });

  it('긴 캠페인 이름 8개도 디스코드 2,000자 안에 들어간다', async () => {
    const x = fixture(() =>
      Array.from({ length: 12 }, (_, i) => c(`OFFSIDE ${i} ${'가'.repeat(60)}`, 1234567, 12345)),
    );
    await x.run('weekly', monday);
    expect(x.sent[0].length).toBeLessThan(2000);
    expect(x.sent[0]).toContain('ads.google.com');
    expect(x.sent[0]).toContain('그 외 캠페인 4개');
    await x.run('daily', tuesday);
    expect(x.sent[1].length).toBeLessThan(2000);
    expect(x.sent[1]).toContain('ads.google.com');
  });
});
