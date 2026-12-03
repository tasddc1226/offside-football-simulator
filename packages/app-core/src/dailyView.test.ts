import type { DailyMeResponse } from '@offside/contracts';
import { describe, expect, it } from 'vitest';
import { dailyBoardView, dailyMeView } from './dailyView.js';

const me = (o: Partial<DailyMeResponse>): DailyMeResponse => ({
  day: '2026-12-01',
  status: 'finished',
  runId: 'dly_1',
  score: 1200,
  rank: 3,
  ranked: 10,
  linked: true,
  final: false,
  streak: { current: 0, best: 0 },
  mark: null,
  ...o,
});

describe('오늘의 커리어 결과 · 순위표 화면 모델 (T-11-865c)', () => {
  it('확정 전은 지금 순위 · 확정 뒤는 최종 순위와 표식 · 연속 참여', () => {
    expect(dailyMeView(me({}))).toEqual({
      rank: '지금 3위 / 10명',
      rankNote: '확정 전 순위예요. 그날이 끝나면 확정돼요.',
      mark: null,
      streak: null,
    });
    expect(
      dailyMeView(
        me({ status: 'verified', final: true, rank: 1, mark: 1, streak: { current: 4, best: 6 } }),
      ),
    ).toEqual({
      rank: '최종 1위 / 10명',
      rankNote: null,
      mark: '오늘의 1위',
      streak: '4일 연속 참여 · 최고 6일',
    });
    expect(dailyMeView(me({ status: 'rejected', rank: null })).rankNote).toMatch(/빠졌어요/);
    expect(dailyMeView(me({ rank: null, linked: false })).rankNote).toBe(
      '로그인하면 순위표에 올라가요.',
    );
    // 재현 범위 밖의 판도 그날이 확정되면 최종 순위다.
    expect(dailyMeView(me({ final: true, rank: 120, ranked: 300 }))).toMatchObject({
      rank: '최종 120위 / 300명',
      rankNote: null,
    });
    // 이 기기에 굳혀 둔 옛 결과(streak · final 칸 전)도 그린다.
    const old: Partial<DailyMeResponse> = me({});
    delete old.streak;
    delete old.final;
    delete old.mark;
    expect(dailyMeView(old as DailyMeResponse)).toMatchObject({
      rank: '지금 3위 / 10명',
      streak: null,
    });
    expect(dailyMeView(null)).toEqual({ rank: null, rankNote: null, mark: null, streak: null });
  });

  it('순위표: 이름 없는 구단주 · 확인 보류 · 그날이 끝난 뒤의 간 길', () => {
    const v = dailyBoardView({
      day: '2026-12-01',
      final: true,
      total: 1234,
      rows: [
        {
          rank: 1,
          owner: null,
          score: 15000,
          status: 'unverifiable',
          summary: {
            retireAge: 36,
            seasons: 19,
            peak: 91,
            apps: 600,
            goals: 250,
            assists: 80,
            trophies: 9,
            clubs: [],
          },
        },
        { rank: 2, owner: '가나', score: 900, status: 'verified', summary: null },
      ],
    });
    expect(v.total).toBe('1,234명');
    expect(v.note).toMatch(/확정된 순위/);
    expect(v.rows).toEqual([
      {
        rank: 1,
        owner: '이름 없는 구단주',
        score: '15,000',
        held: true,
        line: '36세 은퇴 · 19시즌 · 250골',
      },
      { rank: 2, owner: '가나', score: '900', held: false, line: null },
    ]);
  });
});
