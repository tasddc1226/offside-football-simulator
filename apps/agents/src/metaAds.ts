// Meta 광고 계정을 읽는 공통 부분. 계정에 오프사이드가 아닌 캠페인이 함께 있어 집계에서 뺀다(T-11-999).

/**
 * 캠페인 이름이 이 글자로 시작하면(대소문자 구분) 오프사이드 집계 · 알림에서 뺀다. 이름이 없거나 읽히지 않으면 빼지 않는다.
 * 같은 규칙이 tooling/scripts/slack-meta-ads.mjs에도 있으니 함께 고친다.
 */
export const EXCLUDED_CAMPAIGN_PREFIX = 'MONOLABS';
export const isExcludedCampaign = (name: unknown) =>
  typeof name === 'string' && name.startsWith(EXCLUDED_CAMPAIGN_PREFIX);

const MAX_PAGES = 20;

/**
 * insights 행을 끝까지 읽고 뺄 캠페인을 거른다(fields에 campaign_name이 없는 계정 수준 행은 그대로 남는다).
 * Graph API filtering은 이름의 대소문자 · 앞부분 일치를 보장하지 않아 받은 뒤에 거른다. 뺄 행이 섞여 늘어난 만큼 뒤 쪽을
 * 마저 읽는다. next URL은 토큰이 들 수 있어 따라가지 않는다.
 */
export async function metaInsights<T>(
  url: URL,
  token: string | undefined,
  fetcher: typeof fetch,
  label: string,
  keep: (campaignName: unknown) => boolean = (name) => !isExcludedCampaign(name),
): Promise<T[]> {
  const rows: (T & { campaign_name?: string })[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await fetcher(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
    const data = (await r.json().catch(() => ({}))) as {
      data?: (T & { campaign_name?: string })[];
      paging?: { next?: string; cursors?: { after?: string } };
      error?: { message?: string };
    };
    if (!r.ok || data.error)
      throw new Error(`${label} ${r.status} ${data.error?.message ?? ''}`.trim());
    rows.push(...(data.data ?? []));
    if (!data.paging?.next) return rows.filter((x) => keep(x.campaign_name));
    const after = data.paging.cursors?.after;
    if (!after || after === url.searchParams.get('after')) break;
    url.searchParams.set('after', after);
  }
  throw new Error(`${label} 결과를 끝까지 읽지 못했어요`);
}
