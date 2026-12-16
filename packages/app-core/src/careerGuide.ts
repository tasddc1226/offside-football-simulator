// Display-only: derive guide entries from the existing game definitions, never change a career.
import {
  ATTR_KEYS,
  FOCUS_PICK,
  TYPES,
  focusOfType,
  typeForFocus,
  attrLabels,
  type AttrKey,
  type Pos,
} from '@offside/game/data';
import {
  DUOS,
  TEAM_NAME_MIN,
  TEAM_NAME_MAX,
  MANAGER_NAME_MIN,
  MANAGER_NAME_MAX,
} from '@offside/contracts/owner-team';
import { BASE_DETAIL, SELECTABLE_DETAIL_POSITIONS } from '@offside/contracts/positions';
import { teamSynergyText as TS } from './i18n/ko/teamSynergy.js';
import { careerGuideText as CG } from './i18n/ko/careerGuide.js';
import { teamHomeText as T } from './i18n/ko/teamHome.js';
/** 주력 능력치로 고를 수 있는 모든 조합(6개 중 FOCUS_PICK개, ATTR_KEYS 순서). */
function focusPairs(): AttrKey[][] {
  const out: AttrKey[][] = [];
  const walk = (from: number, acc: AttrKey[]) => {
    if (acc.length === FOCUS_PICK) return void out.push(acc);
    for (let i = from; i < ATTR_KEYS.length; i++) walk(i + 1, [...acc, ATTR_KEYS[i]!]);
  };
  walk(0, []);
  return out;
}

/**
 * T-11-355 선수 유형 도감. 유형마다 ①추천 주력 ②그 유형이 되는 주력 조합 전부(선수 생성과 같은 typeForFocus)
 * ③그 유형이 들어가는 듀오 시너지와 배치 자리(contracts DUOS)를 게임 정의에서 바로 만든다 — 숫자를 옮겨 적지 않는다.
 */
export function positionGuide(pos: Pos) {
  const labels = attrLabels(pos);
  const join = (ks: readonly AttrKey[]) => ks.map((k) => labels[k]).join(' · ');
  const pairs = focusPairs();
  return TYPES[pos].map((t) => ({
    id: t.id,
    name: t.name,
    // T-11-844 세부 포지션 전용 유형(공격수 윙어)은 그 자리를 설명 뒤에 붙인다(첫 화면 엔진 사전을 늘리지 않으려고 여기서 붙인다).
    desc: t.only ? `${t.desc} · ${t.only.join('·')}` : t.desc,
    focus: join(focusOfType(pos, t.id)),
    // T-11-844 세부 포지션 전용 유형(공격수 윙어)은 그 자리로 만들 때의 조합을 보여 준다.
    combos: pairs.filter((f) => typeForFocus(pos, f, t.only?.[0]) === t.id).map(join),
    // T-11-873 위 조합 가운데 세부 포지션 전용 유형으로 바뀌는 것(스피드스터 조합을 LW · RW로 고르면 윙어). 문의로 확인한 혼동이다.
    exceptions: t.only
      ? []
      : TYPES[pos].flatMap((u) => {
          if (!u.only) return [];
          const combos = pairs.filter(
            (f) => typeForFocus(pos, f) === t.id && typeForFocus(pos, f, u.only?.[0]) === u.id,
          );
          return combos.length
            ? [{ id: u.id, type: u.name, slots: u.only.join('·'), combos: combos.map(join) }]
            : [];
        }),
    // T-11-542 트리오(스리백)처럼 한 유형이 두 조건에 들면 시너지 하나로 묶고 자리를 합친다.
    synergies: DUOS.flatMap((d) => {
      const needs = d.needs.filter((n) => n.types.includes(t.id));
      if (!needs.length) return [];
      return [
        {
          id: d.id,
          name: TS.synName({ id: d.id, ko: d.name }),
          slots: SELECTABLE_DETAIL_POSITIONS.filter((p) =>
            needs.some((n) => n.slots.includes(BASE_DETAIL[p])),
          ).join('·'),
        },
      ];
    }),
  }));
}

export function teamNameIssues(name: string, manager: string) {
  const issue = (value: string, field: string, min: number, max: number) =>
    value.trim().length < min || value.trim().length > max ? CG.nameRule({ field, min, max }) : '';
  return {
    name: issue(name, T.teamNameLabel, TEAM_NAME_MIN, TEAM_NAME_MAX),
    manager: issue(manager, T.managerNameLabel, MANAGER_NAME_MIN, MANAGER_NAME_MAX),
  };
}
