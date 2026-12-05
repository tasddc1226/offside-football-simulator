// T-11-860 기본 엠블럼 고르기(모양 · 무늬 · 색) — 구단 로고 편집(TeamLogoEditor)과 길드 엠블럼(guild/GuildForm)이 같이 쓴다(웹
// team/LogoPresetPicker.svelte). 글자 · 직접 고른 색처럼 쓰는 곳마다 다른 칸은 부르는 쪽에 둔다.
import { RADIUS } from '@offside/app-core/design-tokens';
import { teamHomeText as L } from '@offside/app-core/i18n/ko/teamHome';
import {
  TEAM_LOGO_COLORS,
  TEAM_LOGO_PATTERNS,
  TEAM_LOGO_SHAPES,
  type TeamLogo as Logo,
} from '@offside/contracts/team-logo';
import { View } from 'react-native';
import { Press, Txt } from '../../ui';
import { RecordsChips as SortChips } from '../hof/RecordsControls';

type Preset = Pick<Logo, 'shape' | 'pattern' | 'bg' | 'fg' | 'text'>;

export function LogoPresetPicker({
  value,
  onPick,
  prefix = 'logo',
  colorLabel = L.colorLabel,
}: {
  value: Preset;
  onPick: (patch: Partial<Preset>) => void;
  prefix?: 'logo' | 'guild';
  /** 색 칸 이름(구단은 '팀 색상', 길드 엠블럼은 '색'). */
  colorLabel?: string;
}) {
  return (
    <>
      <SortChips
        label={L.shapeLabelApp}
        value={value.shape}
        onPick={(shape) => onPick({ shape: shape as Logo['shape'] })}
        testIDPrefix={`${prefix}-shape`}
        items={TEAM_LOGO_SHAPES.map((key, i) => ({
          key,
          label: [L.shapeAppS, L.shapeAppP, L.shapeAppR, L.shapeAppB][i]!,
        }))}
      />
      <SortChips
        label={L.patternLabelApp}
        value={value.pattern}
        onPick={(pattern) => onPick({ pattern: pattern as Logo['pattern'] })}
        testIDPrefix={`${prefix}-pattern`}
        items={TEAM_LOGO_PATTERNS.map((key, i) => ({
          key,
          label: [L.patAppPlain, L.patAppV, L.patAppSash, L.patAppHalf][i]!,
        }))}
      />
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={colorLabel}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
      >
        {TEAM_LOGO_COLORS.map((color, i) => {
          const on = value.bg === color.bg && value.fg === color.fg;
          return (
            <Press
              key={color.bg}
              testID={`${prefix}-color-${color.bg}`}
              onPress={() => onPick({ bg: color.bg, fg: color.fg })}
              accessibilityRole="radio"
              accessibilityLabel={L.logoColorName({ i })}
              accessibilityState={{ selected: on }}
              style={{
                width: 48,
                height: 48,
                justifyContent: 'center',
                alignItems: 'center',
                borderWidth: on ? 2 : 0,
                borderColor: color.fg,
                backgroundColor: color.bg,
                borderRadius: RADIUS.lg,
              }}
            >
              <Txt style={{ color: color.fg }}>{value.text.trim().slice(0, 2) || 'FC'}</Txt>
            </Press>
          );
        })}
      </View>
    </>
  );
}
