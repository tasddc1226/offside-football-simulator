// T-11-1022 시즌 탭 자기 투자 설명(웹·앱 공용). 거의 안 오르는 특훈 대신 권할 것을 지금 쓸 수 있는 것으로만 고른다.
import { boostStatus } from '@offside/game/boost';
import { CARES, careCost, careStatus } from '@offside/game/care';
import { investHelp, type InvestDef } from '@offside/game/training';
import type { GameState } from '@offside/game/types';

/** 잠재력 강화 · 몸 관리는 자금과 나이 · 시즌 조건이 맞아 바로 받을 수 있을 때만 권한다. */
export const investHelpText = (s: GameState, d: InvestDef): string =>
  investHelp(s, d, {
    boost: boostStatus(s) === 'ready',
    care: careStatus(s) === 'open' && CARES.some((c) => s.money >= careCost(s, c)),
  });
