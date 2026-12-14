/**
 * T-11-934 강화 게이지 실험 계측. 웹(gtag) · 앱(Firebase)이 같은 이름 · 값을 보낸다. 게이지가 켜졌을 때만 보낸다(꺼져 있으면 아무것도
 * 보내지 않아 게이지 이전과 같다). enhance_try 한 번 = 서버 응답을 받은 강화 시도 한 번(자동 강화는 시도마다).
 * 단계 · 게이지 · 결과만 싣고 카드 · 계정 · 금액은 싣지 않는다.
 */
export type EnhanceTryMetric = {
  /** 시도한 단계(0~9). */
  level: number;
  /** 시도하기 전 게이지. */
  gauge: number;
  /** 게이지 최대치(가득 참 기준). */
  max: number;
  success: boolean;
  /** 게이지가 가득 차 확정 성공한 시도. */
  sure: boolean;
  mode: 'one' | 'auto';
};

type IO = {
  allowed: () => boolean;
  send: (name: string, params: Record<string, string>) => unknown;
};

/** 보낼 값(문자열). 잘못된 값이면 null. */
export function enhanceTryParams(m: EnhanceTryMetric): Record<string, string> | null {
  if (!Number.isInteger(m.level) || m.level < 0 || m.level > 9) return null;
  if (!(m.max > 0) || !(m.gauge >= 0)) return null;
  return {
    level: String(m.level),
    gauge: String(Math.min(m.gauge, m.max)),
    gauge_max: String(m.max),
    success: m.success ? '1' : '0',
    sure: m.sure ? '1' : '0',
    mode: m.mode,
  };
}

export function createEnhanceTry(io: IO) {
  return (m: EnhanceTryMetric) => {
    if (!io.allowed()) return;
    const p = enhanceTryParams(m);
    if (p) io.send('enhance_try', p);
  };
}
