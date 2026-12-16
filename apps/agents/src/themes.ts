// Never forward free text to the KPI endpoint.
const rules = [
  ['ads', /광고|reward|\bads?\b|広告|廣告/i],
  ['pay', /결제|환불|purchase|refund|課金|付款/i],
  ['injury', /부상|injur|怪我|受傷/i],
  ['growth', /성장|ovr|growth|成長/i],
  ['bug', /오류|bug|버그|crash|エラー|錯誤/i],
] as const;
export function themes(metric: string, texts: string[]) {
  const counts = new Map<string, number>(rules.map(([key]) => [key, 0]));
  for (const text of texts) {
    const key = rules.find(([, r]) => r.test(text))?.[0];
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([dim, value]) => ({ metric, dim, value }));
}
