// T-11-864b 가입 3일 안 홈 안내 카드(웹 HomeOnboarding.svelte). 출석 블록과 같은 메모 조회만 쓴다(새 요청 없음). 규칙은 app-core onboarding.ts.
// T-11-900 '지금 할 1가지': 지금 단계만 크게(설명 · 첫 은퇴 진행 막대 · 버튼), 끝냈거나 뒤에 올 단계는 한 줄로 작게. 히어로 바로 아래 맨 앞(homeOrder).
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { loadHomeOnboard } from '@offside/app-core/homeOnboard';
import { closeOnboard, retireProgress, type OnboardView } from '@offside/app-core/onboarding';
import type { OnboardStep } from '@offside/app-core/funnelEvents';
import { onboardingText as L } from '@offside/app-core/i18n/ko/onboarding';
import { trackFunnel } from '../../analytics';
import { go, goContinue, goNew } from '../../game/nav';
import { useSnapshot } from 'valtio';
import { appState } from '../../store';
import { RADIUS } from '@offside/app-core/design-tokens';
import { alpha, mix } from '../../theme/colors';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Press, Txt } from '../../ui';
import { useOnPull } from '../../ui/refresh';

export function HomeOnboarding() {
  const c = useColors();
  const [view, setView] = useState<OnboardView | null>(null);
  const snap = useSnapshot(appState);
  // 진행 중인 커리어가 있으면 첫 은퇴까지 몇 시즌 남았는지(기기 세이브로 바로 센다).
  const progress = retireProgress(snap.G ? appState.G : null);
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
  const DESC: Record<OnboardStep, string> = {
    retire: L.retireDesc,
    team: L.teamDesc,
    ranked: L.rankedDesc,
  };
  const goLabel = (step: OnboardStep) =>
    step === 'retire' && progress ? L.goContinue : GO_TEXT[step];
  const nowIndex = view.steps.findIndex((s) => s.id === view.next);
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
          {view.next ? L.nowTitle : L.title}
        </Txt>
        {view.next ? (
          <Txt v="xs" tone="muted">
            {L.stepOf({ n: nowIndex + 1, total: view.steps.length })}
          </Txt>
        ) : null}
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
      <View style={{ gap: 4 }}>
        {view.steps.map((s, i) => {
          const now = s.id === view.next;
          const size = now ? 26 : 20;
          const line = (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 }}>
              <View
                accessible
                accessibilityLabel={s.done ? L.doneAria : L.todoAria}
                style={{
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  borderWidth: 1.5,
                  borderColor: s.done || now ? c.accent : c.line,
                  backgroundColor: s.done ? c.accent : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Txt
                  v={now ? 'sm' : 'xs'}
                  bold
                  style={{ color: s.done ? c.accentInk : now ? c.accentText : c.muted }}
                >
                  {s.done ? '✓' : String(i + 1)}
                </Txt>
              </View>
              <Txt
                v={now ? 'h3' : 'xs'}
                tone={now ? undefined : 'muted'}
                style={[{ flex: 1 }, s.done ? { textDecorationLine: 'line-through' } : null]}
              >
                {STEP_TEXT[s.id]}
              </Txt>
            </View>
          );
          if (!now)
            return (
              <View key={s.id} testID={`onboard-step-${s.id}`}>
                {line}
              </View>
            );
          return (
            <View
              key={s.id}
              testID={`onboard-step-${s.id}`}
              style={{
                marginVertical: 4,
                padding: 12,
                borderRadius: RADIUS.md,
                backgroundColor: mix(c.accent, c.surface, 0.1),
                gap: 8,
              }}
            >
              {line}
              <Txt v="sm" tone="muted">
                {DESC[s.id]}
              </Txt>
              {s.id === 'retire' && progress ? (
                <View testID="onboard-progress" style={{ gap: 4 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      columnGap: 8,
                    }}
                  >
                    <Txt v="xs" bold>
                      {L.retireBar(progress)}
                    </Txt>
                    <Txt v="xs" tone="muted">
                      {L.retireHint}
                    </Txt>
                  </View>
                  <View
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel={L.retireBar(progress)}
                    accessibilityValue={{ min: 0, max: progress.total, now: progress.n }}
                    style={{
                      height: 8,
                      borderRadius: 99,
                      backgroundColor: alpha(c.ink, 0.1),
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        width: `${Math.round((progress.n / progress.total) * 100)}%`,
                        height: '100%',
                        borderRadius: 99,
                        backgroundColor: c.accent,
                      }}
                    />
                  </View>
                </View>
              ) : null}
              <Btn kind="accent" block testID="onboard-go" onPress={() => start(s.id)}>
                {goLabel(s.id)}
              </Btn>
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
