// T-11-1005 이야기 결산의 장 · 카드 이름과 계측 허용 목록. funnelEvents가 읽으므로 화면 규칙(seasonStory.ts)과 나눠 둔다.
export const STORY_PAGES = [
  'open',
  'mine',
  'quiz',
  'goal',
  'fulltime',
  'squad',
  'team',
  'position',
  'rank',
  'kind',
  'champ',
  'cards',
  'next',
] as const;
export type StoryPageKey = (typeof STORY_PAGES)[number];
export const STORY_CARDS = ['scorer', 'mine', 'squad', 'time', 'rank', 'kind'] as const;
export type StoryCardKey = (typeof STORY_CARDS)[number];

export const STORY_REACTIONS = ['fun', 'soso', 'bad'] as const;
export type StoryReaction = (typeof STORY_REACTIONS)[number];
/** 보낼 수 있는 행동. 이 목록 밖 값은 funnelParams가 버린다. */
export const STORY_ACTIONS: ReadonlySet<string> = new Set([
  'open',
  'end',
  'replay',
  'music_on',
  'music_off',
  'name_on',
  'shape_story',
  'shape_feed',
  'create',
  ...STORY_PAGES.map((p) => `page_${p}`),
  ...['right', 'wrong', 'skip'].map((v) => `quiz_${v}`),
  ...STORY_CARDS.flatMap((c) => [`from_${c}`, `card_${c}`, `shared_${c}`, `saved_${c}`]),
  ...STORY_REACTIONS.map((v) => `react_${v}`),
]);
