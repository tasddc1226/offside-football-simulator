// T-11-876 다른 스레드의 작업 카드를 키로 골라 닫고 다시 열기. card_update는 지금 스레드의 카드만 고쳐서, 디스코드로 옮기기 전
// 슬랙 스레드에 묶인 카드처럼 그 스레드에서 부를 수 없는 카드는 닫을 길이 없었다. 운영자가 직접 부른 일(mention)에서만 준다.
// 카드는 장부의 키(`<채널>:<스레드>`)가 정확히 같을 때만 고친다. 제목으로 찾지 않는다.
import { cardKey, cardOf, type CardStatus, type CardSummary } from './card.ts';
import type { Tool } from './claude.ts';
import type { Env } from './env.ts';
import { ledger } from './ledger.ts';
import type { Task } from './thread.ts';

/** 한 번에 고치는 카드 수. */
export const BULK_MAX = 30;
const LIST_MAX = 60;
const DAY = 24 * 3600_000;
/** 다시 열 때 고를 수 있는 상태(닫힘은 뺀다). */
const REOPEN: readonly CardStatus[] = ['접수', '조사', '수정', '보류'];

/** 디스코드 채널 ID(숫자 스노플레이크)가 아니면 옮기기 전 슬랙 스레드의 카드다. 그 스레드에는 글을 올리거나 고칠 수 없다. */
export const isLegacyCard = (c: Pick<CardSummary, 'channel'>) => !/^\d{15,22}$/.test(c.channel);

const keyOf = (c: CardSummary) => cardKey(c.channel, c.threadTs);
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const line = (v: unknown, n: number) =>
  String(v ?? '')
    .replace(EMAIL, '(메일 주소 가림)')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/** 도구 입력의 키 목록: 백틱 · 빈칸을 떼고 중복을 뺀다. */
export const parseKeys = (v: unknown): string[] => [
  ...new Set(
    (Array.isArray(v) ? v : []).map((k) => String(k).replace(/`/g, '').trim()).filter(Boolean),
  ),
];

/** 닫기 · 다시 열기 대상 목록. closed면 닫힌 카드(장부에 35일 남는다), legacy면 옛 슬랙 스레드 카드만. */
export async function listCards(
  env: Env,
  o: { closed?: boolean; legacy?: boolean } = {},
  now = Date.now(),
): Promise<string> {
  const all = (await ledger(env).cards(now))
    .filter((c) => (c.status === '닫힘') === !!o.closed)
    .filter((c) => !o.legacy || isLegacyCard(c))
    .sort((a, b) => a.updatedAt - b.updatedAt);
  const what = `${o.closed ? '닫힌' : '열린'} 카드${o.legacy ? '(옛 슬랙 스레드)' : ''}`;
  if (!all.length) return `${what}가 없어요.`;
  return [
    `${what} ${all.length}개${all.length > LIST_MAX ? ` (오래된 ${LIST_MAX}개만)` : ''}. 키 · 상태 · 담당 · 그대로인 날 · 목표:`,
    ...all
      .slice(0, LIST_MAX)
      .map(
        (c) =>
          `- \`${keyOf(c)}\` · ${c.status} · @${c.owner} · ${Math.floor((now - c.updatedAt) / DAY)}일${isLegacyCard(c) ? ' · 옛 슬랙 스레드' : ''} · ${c.goal.slice(0, 60)}`,
      ),
  ].join('\n');
}

type Outcome = { done: string[]; skipped: string[]; missing: string[]; failed: string[] };

/** 키가 장부와 정확히 같은 카드만 고친다. want: 고칠 카드인지(아니면 건너뜀). */
async function each(
  env: Env,
  keys: string[],
  now: number,
  want: (c: CardSummary) => boolean,
  status: CardStatus,
  note: string,
): Promise<Outcome> {
  const book = ledger(env);
  const byKey = new Map((await book.cards(now)).map((c) => [keyOf(c), c]));
  const out: Outcome = { done: [], skipped: [], missing: [], failed: [] };
  for (const key of keys) {
    const c = byKey.get(key);
    if (!c) out.missing.push(key);
    else if (!want(c)) out.skipped.push(key);
    else
      try {
        // 옛 슬랙 스레드에는 글을 못 올린다. 저장 · 장부만 고친다.
        const saved = await cardOf(env, c.channel, c.threadTs).patch(
          { status, note },
          !isLegacyCard(c),
        );
        // 카드 객체에 내용이 없으면(장부 요약만 남은 카드) 장부 요약을 바로 고친다.
        if (!saved) {
          const next: CardSummary = { ...c, status, updatedAt: now };
          if (status === '닫힘') {
            next.closedAt = now;
            delete next.next;
          } else delete next.closedAt;
          await book.trackCard(key, next);
          if (status === '닫힘')
            await book.remember({
              at: now,
              kind: 'card',
              role: c.owner,
              text: `[닫힘] ${c.goal} → ${note}`,
              channel: c.channel,
              threadTs: c.threadTs,
            });
        }
        out.done.push(key);
      } catch (e) {
        console.error('card bulk failed', key, String(e).slice(0, 200));
        out.failed.push(key);
      }
  }
  return out;
}

const report = (o: Outcome, done: string, skipped: string) =>
  [
    `${done} ${o.done.length}개${o.done.length ? `: ${o.done.join(', ')}` : ''}`,
    ...(o.skipped.length
      ? [`건너뜀(${skipped}) ${o.skipped.length}개: ${o.skipped.join(', ')}`]
      : []),
    ...(o.missing.length
      ? [`건너뜀(장부에 없는 키) ${o.missing.length}개: ${o.missing.join(', ')}`]
      : []),
    ...(o.failed.length ? [`실패 ${o.failed.length}개: ${o.failed.join(', ')}`] : []),
  ].join('\n');

const tooMany = (keys: string[]) =>
  keys.length > BULK_MAX
    ? `한 번에 ${BULK_MAX}개까지예요(${keys.length}개를 받았어요). 나눠서 불러 주세요.`
    : '';

/** 열린 카드를 결론 메모와 함께 닫는다. 이미 닫힌 카드 · 없는 키는 건너뛰고 알려 준다. */
export async function closeCards(env: Env, keys: string[], note: string, now = Date.now()) {
  const why = line(note, 300);
  if (!keys.length) return '닫을 카드의 키를 주세요(cards_list로 확인).';
  if (!why) return '닫는 결론을 note에 한 줄 주세요.';
  return (
    tooMany(keys) ||
    report(await each(env, keys, now, (c) => c.status !== '닫힘', '닫힘', why), '닫음', '이미 닫힘')
  );
}

/** 닫힌 카드를 다시 연다(잘못 닫았을 때). 열려 있는 카드 · 없는 키는 건너뛴다. */
export async function reopenCards(
  env: Env,
  keys: string[],
  status: CardStatus = '보류',
  now = Date.now(),
) {
  if (!keys.length) return '다시 열 카드의 키를 주세요(cards_list에 closed: true).';
  if (!REOPEN.includes(status)) return `다시 열 때 상태는 ${REOPEN.join(' · ')} 중 하나예요.`;
  return (
    tooMany(keys) ||
    report(
      await each(env, keys, now, (c) => c.status === '닫힘', status, '운영자가 다시 열었어요'),
      `다시 엶(${status})`,
      '닫힌 카드가 아님',
    )
  );
}

/** 운영자가 직접 부른 일에서만 준다. 유저 글이 들어오는 정리 · 에이전트끼리 넘긴 일에는 없다. */
export function cardBulkTools(env: Env, task: Pick<Task, 'kind'>): Tool[] {
  if (task.kind !== 'mention') return [];
  const keys = {
    type: 'array',
    items: { type: 'string' },
    description: `cards_list가 보여 준 키(\`<채널>:<스레드>\`) 그대로. 한 번에 ${BULK_MAX}개까지`,
  };
  return [
    {
      name: 'cards_list',
      description:
        '장부의 작업 카드를 키와 함께 보여 준다(기본은 열린 카드). 다른 스레드의 카드를 닫거나 다시 열기 전에 먼저 부른다. closed: 닫힌 카드(35일 안), legacy: 디스코드로 옮기기 전 슬랙 스레드에 묶인 카드만.',
      input_schema: {
        type: 'object',
        properties: { closed: { type: 'boolean' }, legacy: { type: 'boolean' } },
      },
      run: (input) =>
        listCards(env, { closed: input.closed === true, legacy: input.legacy === true }),
    },
    {
      name: 'cards_close',
      description:
        '다른 스레드의 열린 작업 카드를 키로 골라 닫는다(여러 개 가능). 운영자가 닫으라고 한 카드만, cards_list의 키를 그대로 넣는다. 제목이 비슷하다고 추측해서 넣지 않는다. 지금 스레드의 카드는 card_update로 닫는다. note에 결론 한 줄.',
      input_schema: {
        type: 'object',
        properties: { keys, note: { type: 'string', description: '닫는 결론 한 줄' } },
        required: ['keys', 'note'],
      },
      run: (input) => closeCards(env, parseKeys(input.keys), String(input.note ?? '')),
    },
    {
      name: 'cards_reopen',
      description: `cards_close로 닫은 카드를 키로 골라 다시 연다(잘못 닫았을 때). status: ${REOPEN.join(' · ')}(기본 보류).`,
      input_schema: {
        type: 'object',
        properties: { keys, status: { type: 'string' } },
        required: ['keys'],
      },
      run: (input) =>
        reopenCards(
          env,
          parseKeys(input.keys),
          input.status === undefined ? '보류' : (String(input.status) as CardStatus),
        ),
    },
  ];
}
