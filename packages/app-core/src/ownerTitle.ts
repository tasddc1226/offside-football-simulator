// T-11-150 대표 칭호 표시 — 칭호 id('cup-3-champion')에서 회차와 단계를 읽어 문구와 트로피를 고른다.
import {
  EVENT_TITLE_RE,
  isEventTitle,
  parseHonorTitle,
  parseTitle,
  permanentTitleOf,
  type PermanentTitleId,
  type TitleCategory,
  type TitleGrade,
  type TitleStage,
} from '@offside/contracts/owner-title';
import { divisionLabel } from './cupDivision.js';
import { ownerProfileText as L } from './i18n/ko/ownerProfile.js';
import { teamSeasonLabel } from './seasonName.js';
import { teamScoreLabel } from './teamScore.js';

export {
  parseHonorTitle,
  parseTitle,
  TITLE_NONE,
  permanentTitleOf,
} from '@offside/contracts/owner-title';

const LABEL: Record<TitleStage, (p: { n: number; d?: string | undefined }) => string> = {
  champion: (p) => L.titleChampion(p),
  runnerup: (p) => L.titleRunnerup(p),
  sf: (p) => L.titleSf(p),
};

/** '제3회 챔피언'(지금 언어). 알 수 없는 id면 null. */
export function titleLabel(id: string | null | undefined): string | null {
  // T-11-834 이벤트 한정 칭호('event-xmas-2026').
  const event = id ? EVENT_TITLE_RE.exec(id) : null;
  if (event) return L.titleXmas({ year: Number(event[1]) });
  const honor = parseHonorTitle(id);
  if (honor) {
    const season = teamSeasonLabel(honor.season);
    if (honor.band === null) return L.titleHonorFirst({ season });
    // T-11-800 팀 배지 이름은 배지 시즌의 팀 점수(시즌 1 '팀 레이팅' · 시즌 2부터 '팀 RP'). 칭호 id는 그대로다.
    const name = {
      achievements: L.titleHonorAchievements,
      team: teamScoreLabel(honor.season, L, 'titleHonorTeam'),
      hof: L.titleHonorHof,
    }[honor.kind as 'achievements' | 'team' | 'hof'];
    return L.titleHonorRank({
      season,
      name,
      rank: honor.band === 1 ? L.titleHonorFirstPlace : L.titleHonorTop({ band: honor.band }),
    });
  }
  const t = parseTitle(id);
  const permanent = permanentTitleOf(id);
  return t
    ? t.league
      ? L.titleLeagueChampion({ n: t.edition })
      : LABEL[t.stage]({ n: t.edition, d: divisionLabel(t.division) })
    : permanent
      ? (
          {
            'owner-founder': L.titleFounder,
            'owner-developer': L.titleDeveloper,
            'owner-enh-tries': L.titleEnhTries,
            'owner-enh-keeps': L.titleEnhKeeps,
            'owner-enh-downs': L.titleEnhDowns,
            'owner-enh-near': L.titleEnhNear,
            'owner-enh-spent': L.titleEnhSpent,
            'owner-mgr-debut': L.titleMgrDebut,
            'owner-mgr-school': L.titleMgrSchool,
            'owner-mgr-academy': L.titleMgrAcademy,
            'owner-mgr-champion': L.titleMgrChampion,
            'owner-mgr-silverware': L.titleMgrSilverware,
            'owner-mgr-dynasty': L.titleMgrDynasty,
            'owner-mgr-pro': L.titleMgrPro,
            'owner-mgr-master': L.titleMgrMaster,
            'owner-mgr-masters': L.titleMgrMasters,
            'owner-academy': L.titleAcademy,
            'owner-star-maker': L.titleStarMaker,
            'owner-ballon-maker': L.titleBallonMaker,
            'owner-legend-home': L.titleLegendHome,
            'owner-pioneer': L.titlePioneer,
            'owner-midfield': L.titleMidfield,
            'owner-defense': L.titleDefense,
            'owner-keeper': L.titleKeeper,
            'owner-goals': L.titleGoals,
            'owner-assists': L.titleAssists,
            'owner-national': L.titleNational,
            'owner-dynasty': L.titleDynasty,
            'owner-exchange': L.titleExchange,
            'owner-youth-kingdom': L.titleYouthKingdom,
            'owner-star-factory': L.titleStarFactory,
            'owner-star-cradle': L.titleStarCradle,
            'owner-forward': L.titleForward,
            'owner-all-rounder': L.titleAllRounder,
            'owner-goal-dynasty': L.titleGoalDynasty,
            'owner-assist-dynasty': L.titleAssistDynasty,
            'owner-national-dynasty': L.titleNationalDynasty,
            'owner-ballon-dynasty': L.titleBallonDynasty,
            'owner-world': L.titleWorld,
            'owner-world-tour': L.titleWorldTour,
            'owner-exchange-master': L.titleExchangeMaster,
            'owner-cup-regular': L.titleCupRegular,
            'owner-cup-contender': L.titleCupContender,
            'owner-seasons': L.titleSeasons,
            'owner-division-elite': L.titleDivisionElite,
            'owner-division-master': L.titleDivisionMaster,
            'owner-tour-clear': L.titleTourClear,
            'owner-tour-podium': L.titleTourPodium,
          } satisfies Record<PermanentTitleId, string>
        )[permanent.id]
      : null;
}

export function titleCondition(id: string): string | null {
  const t = permanentTitleOf(id);
  return t
    ? (
        {
          'owner-founder': L.conditionFounder,
          'owner-developer': L.conditionDeveloper,
          'owner-enh-tries': L.conditionEnhTries,
          'owner-enh-keeps': L.conditionEnhKeeps,
          'owner-enh-downs': L.conditionEnhDowns,
          'owner-enh-near': L.conditionEnhNear,
          'owner-enh-spent': L.conditionEnhSpent,
          'owner-mgr-debut': L.conditionMgrDebut,
          'owner-mgr-school': L.conditionMgrSchool,
          'owner-mgr-academy': L.conditionMgrAcademy,
          'owner-mgr-champion': L.conditionMgrChampion,
          'owner-mgr-silverware': L.conditionMgrSilverware,
          'owner-mgr-dynasty': L.conditionMgrDynasty,
          'owner-mgr-pro': L.conditionMgrPro,
          'owner-mgr-master': L.conditionMgrMaster,
          'owner-mgr-masters': L.conditionMgrMasters,
          'owner-academy': L.conditionAcademy,
          'owner-star-maker': L.conditionStarMaker,
          'owner-ballon-maker': L.conditionBallonMaker,
          'owner-legend-home': L.conditionLegendHome,
          'owner-pioneer': L.conditionPioneer,
          'owner-midfield': L.conditionMidfield,
          'owner-defense': L.conditionDefense,
          'owner-keeper': L.conditionKeeper,
          'owner-goals': L.conditionGoals,
          'owner-assists': L.conditionAssists,
          'owner-national': L.conditionNational,
          'owner-dynasty': L.conditionDynasty,
          'owner-exchange': L.conditionExchange,
          'owner-youth-kingdom': L.conditionYouthKingdom,
          'owner-star-factory': L.conditionStarFactory,
          'owner-star-cradle': L.conditionStarCradle,
          'owner-forward': L.conditionForward,
          'owner-all-rounder': L.conditionAllRounder,
          'owner-goal-dynasty': L.conditionGoalDynasty,
          'owner-assist-dynasty': L.conditionAssistDynasty,
          'owner-national-dynasty': L.conditionNationalDynasty,
          'owner-ballon-dynasty': L.conditionBallonDynasty,
          'owner-world': L.conditionWorld,
          'owner-world-tour': L.conditionWorldTour,
          'owner-exchange-master': L.conditionExchangeMaster,
          'owner-cup-regular': L.conditionCupRegular,
          'owner-cup-contender': L.conditionCupContender,
          'owner-seasons': L.conditionSeasons,
          'owner-division-elite': L.conditionDivisionElite,
          'owner-division-master': L.conditionDivisionMaster,
          'owner-tour-clear': L.conditionTourClear,
          'owner-tour-podium': L.conditionTourPodium,
        } satisfies Record<PermanentTitleId, string>
      )[t.id]
    : null;
}

/** Shared 16 × 16 pixel art. Each filled cell is a square, with no font or stroke dependency. */
const TITLE_PIXELS = {
  // T-11-834 크리스마스 이벤트 한정 칭호(별 달린 트리).
  'event-xmas': [
    '.....##.....',
    '.....##.....',
    '....####....',
    '...######...',
    '....####....',
    '...######...',
    '..########..',
    '...######...',
    '..########..',
    '.##########.',
    '.....##.....',
    '....####....',
  ],
  'owner-founder': [
    '..########..',
    '..#..####...',
    '..#..###....',
    '..#..####...',
    '..########..',
    '..#.........',
    '..#.........',
    '..#.........',
    '..#.........',
    '.###........',
    '#####.......',
    '............',
  ],
  'owner-enh-tries': [
    '......####..',
    '......####..',
    '.....####...',
    '....####....',
    '...###..#...',
    '..###.......',
    '.###........',
    '###.........',
    '##..........',
    '............',
    '..########..',
    '..########..',
  ],
  'owner-enh-keeps': [
    '............',
    '............',
    '..########..',
    '..########..',
    '............',
    '............',
    '............',
    '..########..',
    '..########..',
    '............',
    '............',
    '............',
  ],
  'owner-enh-downs': [
    '.##########.',
    '.#........#.',
    '.#...##...#.',
    '.#...##...#.',
    '.#...##...#.',
    '.#...##...#.',
    '.#.######.#.',
    '.#..####..#.',
    '.#...##...#.',
    '.#........#.',
    '.#........#.',
    '.##########.',
  ],
  'owner-enh-near': [
    '............',
    '............',
    '############',
    '#.........##',
    '#.#.#.#.#.##',
    '#.#.#.#.#.##',
    '#.#.#.#.#.##',
    '#.#.#.#.#.##',
    '#.........##',
    '############',
    '............',
    '............',
  ],
  'owner-enh-spent': [
    '.....##.....',
    '.....###....',
    '....####....',
    '...######...',
    '..###.####..',
    '..##..####..',
    '.###...####.',
    '.##.....###.',
    '.##..##..##.',
    '.###.##.###.',
    '..########..',
    '....####....',
  ],
  'owner-developer': [
    '.....##.....',
    '....####....',
    '...##..##...',
    '..########..',
    '.##......##.',
    '..#.##.##.#.',
    '..#.......#.',
    '..#.##.##.#.',
    '..#.......#.',
    '..#..##...#.',
    '..#..##...#.',
    '..########..',
  ],
  'owner-star-maker': [
    '.....##.....',
    '.....##.....',
    '....####....',
    '....####....',
    '############',
    '.##########.',
    '..########..',
    '...######...',
    '..########..',
    '..###..###..',
    '.###....###.',
    '............',
  ],
  'owner-midfield': [
    '############',
    '#....##....#',
    '#....##....#',
    '#....##....#',
    '#...####...#',
    '#..##..##..#',
    '#..##..##..#',
    '#...####...#',
    '#....##....#',
    '#....##....#',
    '#....##....#',
    '############',
  ],
  'owner-defense': [
    '....####....',
    '..########..',
    '############',
    '##...##...##',
    '##...##...##',
    '##.######.##',
    '.##..##..##.',
    '.##..##..##.',
    '..##....##..',
    '...##..##...',
    '....####....',
    '.....##.....',
  ],
  'owner-keeper': [
    '.....##.....',
    '..##.##.##..',
    '..##.##.##..',
    '..##.##.####',
    '..##########',
    '..##########',
    '..##########',
    '##.########.',
    '###.######..',
    '.########...',
    '..######....',
    '..######....',
  ],
  'owner-academy': [
    '..#..##..#..',
    '..########..',
    '...######...',
    '............',
    '....####....',
    '...######...',
    '..########..',
    '.##......##.',
    '..#.##.##.#.',
    '..#..##...#.',
    '..#..##...#.',
    '..########..',
  ],
  'owner-goals': [
    '....####....',
    '..##....##..',
    '.##..##..##.',
    '.##.####.##.',
    '#..######..#',
    '#...####...#',
    '#..##..##..#',
    '#.##....##.#',
    '.###....###.',
    '.##.####.##.',
    '..##....##..',
    '....####....',
  ],
  'owner-assists': [
    '............',
    '.......##...',
    '.......###..',
    '..#########.',
    '..##########',
    '.......###..',
    '.......##...',
    '............',
    '..##........',
    '.####.......',
    '######......',
    '.####.......',
  ],
  'owner-national': [
    '..########..',
    '..########..',
    '..##.##.##..',
    '..########..',
    '...######...',
    '....####....',
    '.....##.....',
    '.....##.....',
    '....####....',
    '...######...',
    '..########..',
    '..########..',
  ],
  'owner-legend-home': [
    '...##..##...',
    '..###..###..',
    '.##########.',
    '############',
    '###......###',
    '###..##..###',
    '..#..##..#..',
    '..#..##..#..',
    '..#..##..#..',
    '..#......#..',
    '..########..',
    '..########..',
  ],
  'owner-pioneer': [
    '.##.........',
    '.##########.',
    '.#########..',
    '.########...',
    '.#########..',
    '.##########.',
    '.##.........',
    '.##.........',
    '.##.........',
    '.##.........',
    '####........',
    '####........',
  ],
  'owner-ballon-maker': [
    '....####....',
    '..########..',
    '.###.##.###.',
    '.##.####.##.',
    '###.####.###',
    '##.######.##',
    '###.####.###',
    '.##########.',
    '..########..',
    '....####....',
    '...######...',
    '..########..',
  ],
  'owner-exchange': [
    '....####....',
    '...#....#...',
    '..#.####.#..',
    '..#.#..#.#..',
    '..#.####.#..',
    '...#....#...',
    '....####....',
    '.....##.....',
    '...######...',
    '..##....##..',
    '.##..##..##.',
    '.##########.',
  ],
  'owner-dynasty': [
    '.#...##...#.',
    '.##..##..##.',
    '.##########.',
    '..########..',
    '............',
    '...##..##...',
    '..###..###..',
    '.##########.',
    '###..##..###',
    '..#..##..#..',
    '..#..##..#..',
    '..########..',
  ],
  // T-11-648 감독 칭호 그림(사다리 첫 단계).
  'owner-mgr-debut': [
    '............',
    '............',
    '.......##...',
    '......#..#..',
    '.#######..#.',
    '##.......##.',
    '#...##...#..',
    '#..#..#..#..',
    '#...##...#..',
    '##......##..',
    '.########...',
    '............',
  ],
  'owner-mgr-champion': [
    '..########..',
    '.##.####.##.',
    '.#..####..#.',
    '.##.####.##.',
    '..########..',
    '....####....',
    '.....##.....',
    '.....##.....',
    '....####....',
    '...######...',
    '...######...',
    '............',
  ],
  'owner-mgr-pro': [
    '..########..',
    '.#........#.',
    '#..#####...#',
    '#..##..##..#',
    '#..##..##..#',
    '#..#####...#',
    '#..##......#',
    '#..##......#',
    '#..##......#',
    '.#........#.',
    '..#......#..',
    '...######...',
  ],
  'owner-mgr-master': [
    '.#...##...#.',
    '.##.####.##.',
    '.##########.',
    '............',
    '.....##.....',
    '....####....',
    '############',
    '.##########.',
    '...######...',
    '...##..##...',
    '..##....##..',
    '.##......##.',
  ],
  // T-11-556 새 칭호 그림. 같은 사다리의 윗 단계는 아래 TITLE_ICON_OF로 첫 단계 그림을 쓰고 등급 색으로 가른다.
  'owner-forward': [
    '............',
    '........##..',
    '.......####.',
    '......#####.',
    '.....####...',
    '....####....',
    '...####.....',
    '..####......',
    '.####.......',
    '#####.......',
    '.###...##...',
    '......####..',
  ],
  'owner-all-rounder': [
    '.....##.....',
    '....####....',
    '.....##.....',
    '............',
    '##........##',
    '###......###',
    '##........##',
    '............',
    '.....##.....',
    '....####....',
    '.....##.....',
    '............',
  ],
  'owner-world': [
    '....####....',
    '..##.##.##..',
    '.#..#..#..#.',
    '.#..#..#..#.',
    '############',
    '#...#..#...#',
    '#...#..#...#',
    '############',
    '.#..#..#..#.',
    '.#..#..#..#.',
    '..##.##.##..',
    '....####....',
  ],
  'owner-cup-regular': [
    '############',
    '#.########.#',
    '#.########.#',
    '#.########.#',
    '.##########.',
    '..########..',
    '...######...',
    '.....##.....',
    '.....##.....',
    '....####....',
    '...######...',
    '..########..',
  ],
  'owner-seasons': [
    '..#......#..',
    '############',
    '#..........#',
    '############',
    '#..#..#..#.#',
    '#..........#',
    '#..#..#..#.#',
    '#..........#',
    '#..#..#..#.#',
    '#..........#',
    '############',
    '............',
  ],
  'owner-division-elite': [
    '.....##.....',
    '....####....',
    '...##..##...',
    '..##....##..',
    '.##..##..##.',
    '##..####..##',
    '#..##..##..#',
    '..##....##..',
    '.##..##..##.',
    '##..####..##',
    '#..##..##..#',
    '...#....#...',
  ],
  // T-11-879 원정 투어 칭호 그림: 지도 핀(완주) · 시상대(주간 3위 안).
  'owner-tour-clear': [
    '....####....',
    '..########..',
    '.###....###.',
    '.##..##..##.',
    '.##..##..##.',
    '.###....###.',
    '..########..',
    '...######...',
    '....####....',
    '.....##.....',
    '............',
    '..########..',
  ],
  'owner-tour-podium': [
    '.....##.....',
    '....####....',
    '.....##.....',
    '............',
    '....####....',
    '....####....',
    '########....',
    '########....',
    '############',
    '############',
    '############',
    '############',
  ],
} as const;

/** T-11-556 윗 단계 칭호는 첫 단계 그림을 같이 쓴다. */
const TITLE_ICON_OF: Partial<Record<PermanentTitleId, keyof typeof TITLE_PIXELS>> = {
  'owner-youth-kingdom': 'owner-academy',
  'owner-star-factory': 'owner-star-maker',
  'owner-star-cradle': 'owner-star-maker',
  'owner-goal-dynasty': 'owner-goals',
  'owner-assist-dynasty': 'owner-assists',
  'owner-national-dynasty': 'owner-national',
  'owner-ballon-dynasty': 'owner-ballon-maker',
  'owner-world-tour': 'owner-world',
  'owner-exchange-master': 'owner-exchange',
  'owner-cup-contender': 'owner-cup-regular',
  'owner-division-master': 'owner-division-elite',
  'owner-mgr-school': 'owner-mgr-debut',
  'owner-mgr-academy': 'owner-mgr-debut',
  'owner-mgr-silverware': 'owner-mgr-champion',
  'owner-mgr-dynasty': 'owner-mgr-champion',
  'owner-mgr-masters': 'owner-mgr-master',
};

// Build once; badges in rankings/chat reuse the same compact path.
const PIXEL_PATHS = Object.fromEntries(
  Object.entries(TITLE_PIXELS).map(([id, rows]) => [
    id,
    rows
      .flatMap((row, y) =>
        [...row].flatMap((pixel, x) => (pixel === '#' ? [`M${x + 2} ${y + 2}h1v1h-1z`] : [])),
      )
      .join(''),
  ]),
);
/** T-11-619 기록 배지는 뜻이 가까운 칭호 그림을 함께 쓴다. */
const HONOR_ICON = {
  achievements: 'owner-star-maker',
  team: 'owner-division-elite',
  hof: 'owner-legend-home',
  first: 'owner-pioneer',
} as const;
export const titleIconPath = (id: string): string => {
  const honor = parseHonorTitle(id);
  if (isEventTitle(id)) return PIXEL_PATHS['event-xmas'] ?? '';
  return (
    PIXEL_PATHS[honor ? HONOR_ICON[honor.kind] : (TITLE_ICON_OF[id as PermanentTitleId] ?? id)] ??
    ''
  );
};

export const titleGradeLabel = (grade: TitleGrade): string =>
  ({ entry: L.gradeEntry, skilled: L.gradeSkilled, honor: L.gradeHonor, legend: L.gradeLegend })[
    grade
  ];
export const titleRelated = (id: string): string | null => {
  const t = permanentTitleOf(id);
  return t
    ? {
        preseason: L.relatedPreseason,
        retire: L.relatedRetire,
        enhance: L.relatedEnhance,
        manager: L.relatedManager,
        goals: L.relatedGoals,
        assists: L.relatedAssists,
        caps: L.relatedCaps,
        numbers: L.relatedNumbers,
        ballon: L.relatedBallon,
        firsts: L.relatedFirsts,
        exchange: L.relatedExchange,
        nations: L.relatedNations,
        cup: L.relatedCup,
        seasons: L.relatedSeasons,
        division: L.relatedDivision,
        tour: L.relatedTour,
      }[t.related]
    : null;
};
/** 칭호 이름 아래 작은 글자: 영구 칭호는 등급, 기록 배지는 '기록 배지', 컵 · 리그는 '컵'. */
export const titleKindLabel = (id: string): string => {
  const grade = permanentTitleOf(id)?.grade;
  if (isEventTitle(id)) return L.titleEvent;
  return grade ? titleGradeLabel(grade) : parseHonorTitle(id) ? L.categoryHonor : L.titleCup;
};
export const titleCategoryLabel = (category: TitleCategory | 'trophy' | 'honor'): string =>
  ({
    growth: L.categoryGrowth,
    position: L.categoryPosition,
    record: L.categoryRecord,
    legacy: L.categoryLegacy,
    team: L.categoryTeam,
    enhance: L.categoryEnhance,
    manager: L.categoryManager,
    trophy: L.categoryTrophy,
    honor: L.categoryHonor,
  })[category];
/** Matching metal accents on light and dark backgrounds; grade is also expressed in text. */
export const titleGradeColor = (id: string): string =>
  isEventTitle(id)
    ? '#C8654F' // T-11-834 이벤트 칭호는 겨울 장식 빨강.
    : { entry: '#93A49A', skilled: '#6EAA8C', honor: '#80A8C9', legend: '#D7AF54' }[
        permanentTitleOf(id)?.grade ?? honorGrade(id)
      ];
/** T-11-619 기록 배지 색: 1위 금 · 상위 10과 최초 기록 은 · 그 아래 초록. */
function honorGrade(id: string): TitleGrade {
  const h = parseHonorTitle(id);
  if (!h) return 'entry';
  if (h.band === 1) return 'legend';
  return h.band === null || h.band <= 10 ? 'honor' : 'skilled';
}
