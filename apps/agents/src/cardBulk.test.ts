// T-11-876 다른 스레드의 작업 카드를 키로 닫고 다시 열기.
import { describe, expect, it } from 'vitest';
import {
  applyPatch,
  newCard,
  summaryOf,
  type Card,
  type CardPatch,
  type CardSummary,
} from './card.ts';
import {
  BULK_MAX,
  cardBulkTools,
  closeCards,
  isLegacyCard,
  listCards,
  parseKeys,
  reopenCards,
} from './cardBulk.ts';
import { captainTools } from './captain.ts';
import type { Env } from './env.ts';
import type { Memory } from './ledger.ts';
import type { Task } from './thread.ts';

const NOW = Date.parse('2026-12-03T00:00:00Z');
const DAY = 24 * 3600_000;
const SLACK = 'C0TESTSLACK';
const DESK = '1565295474821566587';

/** 장부 · 카드 객체 대역. 카드 객체는 키마다 하나이고, 저장하면 장부 요약을 고친다(card.ts save와 같게). */
function setup(seed: { key: string; status?: Card['status']; goal?: string; orphan?: boolean }[]) {
  const cards = new Map<string, Card>();
  const summaries = new Map<string, CardSummary>();
  const patched: { key: string; p: CardPatch; post: boolean }[] = [];
  const memories: Memory[] = [];
  for (const [i, s] of seed.entries()) {
    const [channel, threadTs] = s.key.split(':') as [string, string];
    let card = newCard(
      { channel, threadTs, goal: s.goal ?? `목표 ${i}`, source: 'operator', owner: 'plan' },
      NOW - (40 - i) * DAY,
    );
    if (s.status) card = applyPatch(card, { status: s.status }, NOW - (10 - i) * DAY);
    summaries.set(s.key, summaryOf(card));
    if (!s.orphan) cards.set(s.key, card);
  }
  const env = {
    LEDGER: {
      idFromName: () => 'id',
      get: () => ({
        cards: async () => [...summaries.values()],
        trackCard: async (key: string, s: CardSummary) => void summaries.set(key, s),
        remember: async (m: Memory) => void memories.push(m),
      }),
    },
    CARD: {
      idFromName: (key: string) => key,
      get: (key: string) => ({
        patch: async (p: CardPatch, post = true) => {
          patched.push({ key, p, post });
          const card = cards.get(key);
          if (!card) return undefined;
          const next = applyPatch(card, p, NOW);
          cards.set(key, next);
          summaries.set(key, summaryOf(next));
          return next;
        },
      }),
    },
  } as unknown as Env;
  return { env, cards, summaries, patched, memories };
}

const OLD_A = `${SLACK}:1729000000.000100`;
const OLD_B = `${SLACK}:1729000500.000200`;
const LIVE = `${DESK}:1567000000000000001`;
const DONE = `${DESK}:1567000000000000002`;

describe('대상 목록', () => {
  it('열린 카드를 키와 함께 보여 주고 옛 슬랙 스레드 카드를 표시한다', async () => {
    const { env } = setup([{ key: OLD_A }, { key: LIVE }, { key: DONE, status: '닫힘' }]);
    const all = await listCards(env, {}, NOW);
    expect(all).toContain('열린 카드 2개');
    expect(all).toContain(`\`${OLD_A}\``);
    expect(all).toContain('옛 슬랙 스레드');
    expect(all).not.toContain(DONE);
    const legacy = await listCards(env, { legacy: true }, NOW);
    expect(legacy).toContain('열린 카드(옛 슬랙 스레드) 1개');
    expect(legacy).not.toContain(LIVE);
    expect(await listCards(env, { closed: true }, NOW)).toContain(`\`${DONE}\``);
    expect(await listCards(setup([]).env, {}, NOW)).toBe('열린 카드가 없어요.');
  });

  it('채널 ID로 옛 카드를 가린다', () => {
    expect(isLegacyCard({ channel: SLACK })).toBe(true);
    expect(isLegacyCard({ channel: DESK })).toBe(false);
  });
});

describe('닫기', () => {
  it('여러 카드를 결론과 함께 닫고, 닫힌 카드와 없는 키는 건너뛰었다고 알린다', async () => {
    const s = setup([{ key: OLD_A }, { key: OLD_B }, { key: LIVE }, { key: DONE, status: '닫힘' }]);
    const r = await closeCards(
      s.env,
      [OLD_A, OLD_B, DONE, `${SLACK}:nope`],
      '디스코드로 옮기기 전 카드라 정리해요',
      NOW,
    );
    expect(r).toContain(`닫음 2개: ${OLD_A}, ${OLD_B}`);
    expect(r).toContain(`건너뜀(이미 닫힘) 1개: ${DONE}`);
    expect(r).toContain(`건너뜀(장부에 없는 키) 1개: ${SLACK}:nope`);
    expect(s.summaries.get(OLD_A)).toMatchObject({ status: '닫힘', closedAt: NOW });
    expect(s.cards.get(OLD_B)).toMatchObject({
      status: '닫힘',
      note: '디스코드로 옮기기 전 카드라 정리해요',
    });
    // 지정하지 않은 카드는 그대로다.
    expect(s.summaries.get(LIVE)!.status).toBe('접수');
    expect(s.patched.map((p) => p.key)).toEqual([OLD_A, OLD_B]);
    // 닫힌 뒤에는 열린 목록에서 빠진다.
    expect(await listCards(s.env, {}, NOW)).not.toContain(OLD_A);
  });

  it('옛 슬랙 스레드 카드는 글을 올리지 않고 저장만 하고, 디스코드 카드는 카드 글도 고친다', async () => {
    const s = setup([{ key: OLD_A }, { key: LIVE }]);
    await closeCards(s.env, [OLD_A, LIVE], '끝', NOW);
    expect(s.patched).toEqual([
      { key: OLD_A, p: { status: '닫힘', note: '끝' }, post: false },
      { key: LIVE, p: { status: '닫힘', note: '끝' }, post: true },
    ]);
  });

  it('카드 객체에 내용이 없어도 장부에서 닫고 결론을 남긴다', async () => {
    const s = setup([{ key: OLD_A, orphan: true, goal: '옛 일' }]);
    expect(await closeCards(s.env, [OLD_A], '확인 끝', NOW)).toContain('닫음 1개');
    expect(s.summaries.get(OLD_A)).toMatchObject({ status: '닫힘', closedAt: NOW, updatedAt: NOW });
    expect(s.memories[0]).toMatchObject({ kind: 'card', text: '[닫힘] 옛 일 → 확인 끝' });
  });

  it('제목 · 키 일부로는 닫지 않는다', async () => {
    const s = setup([{ key: OLD_A, goal: '시즌 업로드 느림' }]);
    const r = await closeCards(s.env, ['시즌 업로드 느림', SLACK, OLD_A.slice(0, -1)], '끝', NOW);
    expect(r).toContain('닫음 0개');
    expect(r).toContain('건너뜀(장부에 없는 키) 3개');
    expect(s.patched).toHaveLength(0);
  });

  it('결론 · 키가 없거나 너무 많으면 아무것도 닫지 않는다', async () => {
    const s = setup([{ key: OLD_A }]);
    expect(await closeCards(s.env, [OLD_A], '  ', NOW)).toContain('결론');
    expect(await closeCards(s.env, [], '끝', NOW)).toContain('키를 주세요');
    const many = Array.from({ length: BULK_MAX + 1 }, (_, i) => `${SLACK}:${i}`);
    expect(await closeCards(s.env, many, '끝', NOW)).toContain(`${BULK_MAX}개까지`);
    expect(s.patched).toHaveLength(0);
  });

  it('결론의 메일 주소는 가리고, 키의 백틱 · 중복은 정리한다', async () => {
    const s = setup([{ key: OLD_A }]);
    await closeCards(s.env, [OLD_A], 'a@example.com 답장으로 끝', NOW);
    expect(s.cards.get(OLD_A)!.note).toBe('(메일 주소 가림) 답장으로 끝');
    expect(parseKeys([`\`${OLD_A}\``, ` ${OLD_A} `, '', 3])).toEqual([OLD_A, '3']);
    expect(parseKeys('C1:1')).toEqual([]);
  });
});

describe('다시 열기', () => {
  it('닫은 카드를 다시 열면 열린 목록에 돌아오고, 열려 있는 카드는 건너뛴다', async () => {
    const s = setup([{ key: OLD_A }, { key: LIVE }]);
    await closeCards(s.env, [OLD_A], '끝', NOW);
    const r = await reopenCards(s.env, [OLD_A, LIVE, 'X:1'], '보류', NOW + 1);
    expect(r).toContain(`다시 엶(보류) 1개: ${OLD_A}`);
    expect(r).toContain(`건너뜀(닫힌 카드가 아님) 1개: ${LIVE}`);
    expect(r).toContain('건너뜀(장부에 없는 키) 1개: X:1');
    expect(s.summaries.get(OLD_A)).toMatchObject({ status: '보류' });
    expect(s.summaries.get(OLD_A)!.closedAt).toBeUndefined();
    expect(await listCards(s.env, {}, NOW)).toContain(OLD_A);
    expect(await reopenCards(s.env, [OLD_A], '닫힘', NOW)).toContain('중 하나');
  });

  it('장부 요약만 남은 카드도 다시 연다', async () => {
    const s = setup([{ key: OLD_A, orphan: true, status: '닫힘' }]);
    await reopenCards(s.env, [OLD_A], '조사', NOW);
    expect(s.summaries.get(OLD_A)).toMatchObject({ status: '조사', updatedAt: NOW });
    expect(s.summaries.get(OLD_A)!.closedAt).toBeUndefined();
  });
});

describe('누가 쓸 수 있나', () => {
  const names = ['cards_list', 'cards_close', 'cards_reopen'];

  it('운영자가 직접 부른 일(mention)에서만 준다', () => {
    const { env } = setup([]);
    expect(cardBulkTools(env, { kind: 'mention' }).map((t) => t.name)).toEqual(names);
    for (const kind of [
      'handoff',
      'reply',
      'alert',
      'triage',
      'report',
      'support',
      'reviews',
      'incident',
      'verify',
      'followup',
    ] as const)
      expect(cardBulkTools(env, { kind })).toEqual([]);
  });

  it('주장 도구에도 운영자 지시에만 붙고 넘겨받은 일에는 없다', () => {
    const { env } = setup([]);
    const of = (kind: Task['kind']) =>
      captainTools(env, { kind, channel: DESK, threadTs: '1.1' } as Task).map((t) => t.name);
    expect(of('mention')).toEqual(['card_update', 'work_order', ...names]);
    expect(of('handoff')).toEqual(['card_update', 'work_order']);
    expect(of('support')).toEqual([]);
  });

  it('도구로 부르면 키가 정확한 카드만 닫는다', async () => {
    const s = setup([{ key: OLD_A }, { key: LIVE }]);
    const tools = cardBulkTools(s.env, { kind: 'mention' });
    const run = (name: string, input: Record<string, unknown>) =>
      tools.find((t) => t.name === name)!.run(input);
    expect(await run('cards_list', { legacy: true })).toContain(OLD_A);
    expect(await run('cards_close', { keys: [OLD_A], note: '끝' })).toContain('닫음 1개');
    expect(await run('cards_reopen', { keys: [OLD_A] })).toContain('다시 엶(보류) 1개');
    expect(s.summaries.get(LIVE)!.status).toBe('접수');
  });
});
