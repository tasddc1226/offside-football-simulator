// T-11-865d 오늘의 커리어 공개 페이지(/daily/<날짜>/). 결과를 공유한 링크가 여기로 온다. 워커가 순위표 공개 API(엣지 캐시)만 읽어
// 서버에서 그린다(public-news.ts와 같은 셸). 그날 규칙 · 상위 10명(확정 뒤에는 간 길 포함) · 게임으로 가는 링크. 날마다 같은 틀의
// 얇은 페이지라 검색 색인은 하지 않는다(noindex).
import type { DailyBoardResponse } from '@offside/contracts';
import { dailyBoardView, dailyDateLabel } from '@offside/app-core/dailyClock';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { resolveApiBaseUrl } from './api/base-url.js';
import { newsHtml } from './public-news.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TOP = 10;
/** 그린 HTML을 브라우저 · 엣지에 두는 시간(초). 순위표 API의 엣지 캐시(1분)와 맞춘다. */
export const DAILY_PAGE_TTL = 60;

const escape = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export const dailyPath = (day: string) => `/daily/${day}/`;

async function readBoard(day: string, hostname: string): Promise<DailyBoardResponse | null> {
  const r = await fetch(`${resolveApiBaseUrl(undefined, hostname)}/v1/daily/${day}/board`, {
    signal: AbortSignal.timeout(3000),
    redirect: 'manual',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('Daily board unavailable');
  const body = (await r.json()) as { data?: DailyBoardResponse };
  if (!body.data || body.data.day !== day || !Array.isArray(body.data.rows))
    throw new Error('Invalid daily board');
  return body.data;
}

function boardHtml(b: DailyBoardResponse): string {
  const v = dailyBoardView({ ...b, rows: b.rows.slice(0, TOP) });
  if (!v.rows.length) return `<p>${escape(L.boardEmpty)}</p>`;
  return `<p class="os-eyebrow">${escape(v.note)} · ${escape(v.total)}</p><ol class="board-list">${v.rows
    .map(
      (r) =>
        `<li><b>${r.rank}. ${escape(r.owner)}</b> · ${escape(r.score)}${r.held ? ` (${escape(L.held)})` : ''}${r.line ? `<br><small>${escape(r.line)}</small>` : ''}</li>`,
    )
    .join('')}</ol>`;
}

export async function serveDaily(request: Request, template: string): Promise<Response> {
  const url = new URL(request.url);
  const day = /^\/daily\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  if (!day || !DAY.test(day))
    return new Response('Not Found', {
      status: 404,
      headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' },
    });
  const path = dailyPath(day);
  if (url.pathname !== path || url.search)
    return new Response(null, {
      status: 308,
      headers: { Location: path, 'Cache-Control': 'no-store' },
    });
  const date = dailyDateLabel(day);
  const title = `${L.eyebrow({ date })} | OFFSIDE`;
  const description = `${L.rule1} ${L.rule3}`;
  let status = 200;
  let content: string;
  try {
    const b = await readBoard(day, url.hostname);
    if (!b) {
      status = 404;
      content = `<h1>${escape(L.eyebrow({ date }))}</h1><p>${escape(L.publicMissing)}</p>`;
    } else
      content =
        `<header><p class="os-eyebrow">OFFSIDE</p><h1>${escape(L.eyebrow({ date }))}</h1><p>${escape(description)} ${escape(L.rule2)}</p></header>` +
        `<section class="os-panel"><h2>${escape(L.boardTitle)}</h2>${boardHtml(b)}</section>`;
  } catch {
    status = 503;
    content = `<h1>${escape(L.eyebrow({ date }))}</h1><p>${escape(L.loadFailed)}</p>`;
  }
  content += `<p><a class="btn" href="/?daily=1">${escape(L.publicCta)}</a></p>`;
  const html = newsHtml(template, url.origin, path, false, title, description, content);
  return new Response(request.method === 'HEAD' ? null : html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': status === 200 ? `public, max-age=${DAILY_PAGE_TTL}` : 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      ...(status === 503 ? { 'Retry-After': '60' } : {}),
    },
  });
}
