// 은퇴 리포트의 엔딩 이름과 한 문장(웹 CareerEnding.svelte). 엔딩 표와 문구는 은퇴 화면을 열 때 읽는다.
// 못 읽으면 아무것도 그리지 않고 리포트는 그대로 뜬다.
import { useEffect, useMemo, useState } from 'react';
import { countSeenEndings, endingOf, loadEndings } from '@offside/app-core/careerEnding';
import { FONT } from '@offside/app-core/design-tokens';
import { legendText as L } from '@offside/app-core/i18n/ko/legend';
import type { LegendView } from '@offside/app-core/state';
import { Pop } from './credit';
import { FText } from './film';

/** 엔딩 문구를 읽었는지. 이미 읽었으면(은퇴를 묻는 창에서 미리 받는다) 다음 그리기에 바로 true다. */
export function useEndingsReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadEndings().then((pick) => {
      if (alive && pick) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

/** fresh: 방금 은퇴한 화면 — 지금까지 본 엔딩 수를 함께 보여 준다. */
export function CareerEnding({
  v,
  fresh,
  playing,
}: {
  v: LegendView;
  fresh: boolean;
  playing: boolean;
}) {
  const ready = useEndingsReady();
  const e = useMemo(() => (ready ? endingOf(v) : null), [ready, v]);
  const seen = useMemo(() => (ready && fresh ? countSeenEndings() : 0), [ready, fresh]);
  if (!e) return null;
  return (
    <Pop
      on={playing}
      delay={1700}
      style={{ alignSelf: 'center', maxWidth: 340, marginTop: 14, marginBottom: 6 }}
    >
      {e.name ? (
        <FText
          testID="legend-ending"
          accessibilityRole="header"
          tone="gold"
          size={FONT.title2}
          lh={1.35}
          bold
          center
        >
          {e.name}
        </FText>
      ) : null}
      <FText size={FONT.body2} lh={1.6} center style={{ marginTop: 6 }}>
        {e.line}
      </FText>
      {seen ? (
        <FText
          testID="endings-seen"
          tone="muted"
          size={FONT.caption}
          center
          style={{ marginTop: 6 }}
        >
          {L.endingsSeen({ n: seen })}
        </FText>
      ) : null}
    </Pop>
  );
}
