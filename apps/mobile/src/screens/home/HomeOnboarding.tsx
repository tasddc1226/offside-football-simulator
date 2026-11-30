// T-11-864b 가입 3일 안 홈 '오늘 할 3가지' 카드(웹 HomeOnboarding.svelte). 출석 블록과 같은 메모 조회만 쓴다(새 요청 없음).
// 시즌 게이지 아래 작은 카드라 화면 위쪽을 밀지 않는다(T-11-669). 규칙은 app-core onboarding.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { loadHomeOnboard } from '@offside/app-core/homeOnboard';
import { closeOnboard, type OnboardView } from '@offside/app-core/onboarding';
import type { OnboardStep } from '@offside/app-core/funnelEvents';
import { onboardingText as L } from '@offside/app-core/i18n/ko/onboarding';
import { trackFunnel } from '../../analytics';
import { go, goContinue, goNew } from '../../game/nav';
import { appState } from '../../store';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Press, Txt } from '../../ui';
import { useOnPull } from '../../ui/refresh';

export function HomeOnboarding() {
  const c = useColors();
  const [view, setView] = useState<OnboardView | null>(null);
  const sent = useRef(false);
  const reload = useCallback(async () => {
    const v = await loadHomeOnboard();
    setView(v);
    if (!v || sent.current) return;
    sent.current = true;
    trackFunnel({ kind: 'onboard', action: 'view', doneN: v.doneN });
    if (!v.next) trackFunnel({ kind: 'onboard', action: 'done', doneN: 3 });
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  useOnPull(reload);
  if (!view) return null;

  const STEP_TEXT: Record<OnboardStep, string> = {
    retire: L.retire,
    team: L.team,
    ranked: L.ranked,
  };
  const GO_TEXT: Record<OnboardStep, string> = {
    retire: L.goRetire,
    team: L.goTeam,
    ranked: L.goRanked,
  };
  const start = (step: OnboardStep) => {
    trackFunnel({ kind: 'onboard', action: 'click', step });
    if (step === 'retire') {
      if (appState.G && !appState.G.retired) goContinue();
      else goNew();
      return;
    }
    appState.teamView = step === 'ranked' ? 'opponents' : 'team';
    go('team');
  };
  const close = () => {
    trackFunnel({ kind: 'onboard', action: 'close', doneN: view.doneN });
    closeOnboard();
    setView(null);
  };

  return (
    <Card testID="home-onboard" gap={8}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Txt bold accessibilityRole="header">
          {L.title}
        </Txt>
        <Txt v="xs" tone="muted" style={{ flex: 1 }}>
          {L.daysLeft({ days: view.daysLeft })}
        </Txt>
        <Press
          testID="onboard-close"
          accessibilityRole="button"
          accessibilityLabel={L.close}
          onPress={close}
          hitSlop={8}
          style={{
            width: 32,
            height: 32,
            alignItems: 'center',
            justifyContent: 'center',
            margin: -6,
          }}
        >
          <Svg width={16} height={16} viewBox="0 0 24 24">
            <Path
              d="M6 6l12 12M18 6 6 18"
              stroke={c.muted}
              strokeWidth={2}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </Press>
      </View>
      <View style={{ gap: 6 }}>
        {view.steps.map((s, i) => {
          const now = s.id === view.next;
          return (
            <View
              key={s.id}
              testID={`onboard-step-${s.id}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 }}
            >
              <View
                accessible
                accessibilityLabel={s.done ? L.doneAria : L.todoAria}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  borderWidth: 1.5,
                  borderColor: s.done || now ? c.accent : c.line,
                  backgroundColor: s.done ? c.accent : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Txt
                  v="xs"
                  bold
                  style={{ color: s.done ? c.accentInk : now ? c.accentText : c.muted }}
                >
                  {s.done ? '✓' : String(i + 1)}
                </Txt>
              </View>
              <Txt
                v="sm"
                bold={now}
                tone={s.done ? 'muted' : undefined}
                style={[{ flex: 1 }, s.done ? { textDecorationLine: 'line-through' } : null]}
              >
                {STEP_TEXT[s.id]}
              </Txt>
              {now ? (
                <Btn sm kind="accent" testID="onboard-go" onPress={() => start(s.id)}>
                  {GO_TEXT[s.id]}
                </Btn>
              ) : null}
            </View>
          );
        })}
      </View>
      <Txt v="xs" tone="muted">
        {view.next ? L.note : L.allDone}
      </Txt>
    </Card>
  );
}
