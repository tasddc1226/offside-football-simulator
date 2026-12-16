// T-11-870 선수 카드의 초상 · 이름 규칙(웹 team/PlayerCard.svelte · 앱 components/PlayerCard.tsx 공용).

/** 바탕이 어두운 등급(레전드 · 아이콘)의 초상 테두리 색. 밝은 카드는 검은 외곽선만으로 또렷해서 두르지 않는다. */
export const cardRim = (tier: string): string | undefined =>
  tier === 'icon' || tier === 'legend' ? '#fff3cf' : undefined;

/** 이름 너비 어림값(글자 크기의 배수). 한글 · 한자 · 가나는 한 글자 1, 로마자 · 숫자 0.6, 빈칸 0.3. 작은 카드의 글자 크기를 정한다. */
export function cardNameUnits(name: string): number {
  let n = 0;
  for (const ch of name)
    n +=
      ch === ' '
        ? 0.3
        : /[\u1100-\u11ff\u2e80-\uffef]/.test(ch)
          ? 0.95
          : /[A-Z0-9]/.test(ch)
            ? 0.68
            : 0.57;
  return Math.max(1, Math.round(n * 100) / 100);
}
