import type { GameState } from '@offside/game/types';
import {
  directions,
  drawOffers,
  pathMove,
  followupDrills,
  drillTraining,
  type Opportunity,
} from '@offside/game/winger-path';
import { wingerText as L } from './i18n/ko/wingerPath';
import { TRAININGS, trainingLabel } from '@offside/game/training';
import type { SheetController } from './sheet-controller';

import type { WingerAction } from './funnelEvents';

export async function playWingerScene(
  s: GameState,
  sheet: SheetController,
  save: () => void,
  observe?: (action: WingerAction) => void,
) {
  const path = s.wingerPath!;
  const followup = s.career.length === 1;
  // T-11-889 시트를 바깥 탭 · 뒤로 가기로 닫으면 onDismiss 값을 고른 것으로 본다(건너뛰기 · 지금 훈련 유지 · 확인).
  // 예전에는 닫으면 그 구간이 진행되지 않고 다시 누를 때마다 같은 장면이 떠서 시즌이 멈춘 것처럼 보였다.
  // 실험 지표에는 닫기를 'dismiss'로 따로 남긴다.
  let dismissed = false;
  function choose<T extends string, D extends string>(
    title: string,
    text: string,
    options: readonly T[],
    label: (value: T) => string,
    onDismiss: D,
  ): Promise<T | D> {
    return new Promise((resolve) =>
      sheet.showSheet(
        { kind: 'notice', eyebrow: followup ? L.nextSeason : L.session, title, text },
        options.map((value) => ({
          label: label(value),
          fn: () => {
            dismissed = false;
            resolve(value);
          },
        })),
        () => {
          dismissed = true;
          resolve(onDismiss);
        },
      ),
    );
  }
  const names = (id: Exclude<keyof typeof L, 'nextDrills'>) => L[id];
  if (followup && path.result) {
    const drills = followupDrills[path.result];
    const options = [...drills, 'keep'] as const;
    const pick = await choose(
      L.drillTitle,
      L[`${path.result}Result`],
      options,
      (id) => {
        const training = id === 'keep' ? s.training : drillTraining[id];
        const def = TRAININGS.find((t) => t.id === training);
        return def ? L[id] + ' · ' + trainingLabel(s, def) : L[id];
      },
      'keep',
    );
    if (pick !== 'keep') s.training = drillTraining[pick];
    path.drill = pick;
    observe?.(dismissed ? 'dismiss' : pick === 'keep' ? 'keep' : 'drill');
    path.next = 4;
    save();
    sheet.closeSheet();
    return true;
  }
  if (s.phase === 0) {
    const pick = await choose(L.preseason, L.prep, [...directions, 'skip'] as const, names, 'skip');
    if (pick !== 'skip') path.direction = pick;
    observe?.(dismissed ? 'dismiss' : pick === 'skip' ? 'skip' : 'direction');
  } else if (s.phase === 1) {
    if (!path.offers) {
      path.offers = drawOffers(s.cid, path.direction);
      save();
    }
    const intro = path.direction ? L[path.direction] : L.session;
    while (true) {
      const offers: Opportunity[] = path.offers!;
      const options: (Opportunity | 'skip' | 'redraw')[] = [...offers];
      if (!path.kept) options.push('redraw');
      options.push('skip');
      const pick = await choose(
        intro,
        L.opportunity,
        options,
        (id) => {
          if (!path.kept || id === 'skip') return L[id];
          return (id === path.kept ? L.kept : L.newOffer) + ' · ' + L[id];
        },
        'skip',
      );
      if (pick !== 'redraw') {
        if (pick !== 'skip') path.selected = pick;
        observe?.(dismissed ? 'dismiss' : pick === 'skip' ? 'skip' : 'opportunity');
        break;
      }
      // 다시 보기 고르기를 닫으면 다시 뽑지 않고 기회 고르기로 돌아간다.
      const keep = await choose(L.redraw, L.keepOne, offers, names, 'back');
      if (keep === 'back') continue;
      path.offers = [keep, ...drawOffers(s.cid, path.direction, offers)];
      path.kept = keep;
      observe?.('redraw');
      save();
    }
  } else if (!path.result) {
    const special = pathMove(path.direction, path.selected);
    const context = [path.direction, path.selected]
      .map((id) => (id ? L[id] : ''))
      .filter(Boolean)
      .join(' · ');
    const pick = await choose(
      L.trial,
      context || L.basicIntro,
      special ? ([special, 'simple', 'skip'] as const) : (['simple', 'skip'] as const),
      names,
      'skip',
    );
    observe?.(dismissed ? 'dismiss' : pick === 'skip' ? 'skip' : 'trial_move');
    if (pick !== 'skip') {
      path.result = pick;
      save();
    }
  }
  if (path.result) {
    const drills = followupDrills[path.result];
    const preview = L.nextDrills({ a: L[drills[0]], b: L[drills[1]] });
    await choose(
      L.trial,
      L[`${path.result}Result`] + ' ' + preview,
      ['continue'] as const,
      names,
      'continue',
    );
  }
  path.next = s.phase + 1;
  save();
  sheet.closeSheet();
  return true;
}
