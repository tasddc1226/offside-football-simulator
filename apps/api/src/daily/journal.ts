/**
 * T-11-865 데일리 판 입력 저널(판당 수 KB)은 D1이 아니라 R2(BACKUP 버킷)에 둔다. 결과를 받을 때 daily_runs.journal_json에 먼저
 * 남기고 R2에 쓴 뒤 옮긴다(T-11-970). R2가 없는 곳(staging · 로컬 테스트)이나 쓰기에 실패하면 D1에 그대로 둔다. 0시 확정 단계가
 * 상위 판만 읽어 재현한다.
 */
import type { Bindings } from '../env.js';
import { logErrorText } from '../logError.js';

type JournalEnv = Pick<Bindings, 'BACKUP' | 'ENVIRONMENT'>;

export const journalKeyOf = (environment: string, day: string, runId: string) =>
  `daily-journals/${environment}/${day}/${encodeURIComponent(runId)}.json`;

/** R2에 둘 키. R2가 없으면 null(D1 journal_json에 둔다). */
export const journalKeyFor = (env: JournalEnv, day: string, runId: string) =>
  env.BACKUP ? journalKeyOf(env.ENVIRONMENT, day, runId) : null;

/** R2에 쓴다. 실패하면 false(D1에 남긴 사본을 그대로 쓴다). */
export async function putJournal(env: JournalEnv, key: string, json: string): Promise<boolean> {
  try {
    await env.BACKUP!.put(key, json, { httpMetadata: { contentType: 'application/json' } });
    return true;
  } catch (e) {
    console.error(
      JSON.stringify({ level: 'error', job: 'daily-journal-put', error: logErrorText(e, 300) }),
    );
    return false;
  }
}

/** 저장한 저널 JSON(R2 또는 D1). 없으면 null. */
export async function readJournal(
  env: JournalEnv,
  row: { journalKey: string | null; journalJson: string | null },
): Promise<string | null> {
  if (row.journalJson) return row.journalJson;
  if (!row.journalKey || !env.BACKUP) return null;
  const obj = await env.BACKUP.get(row.journalKey);
  return obj ? obj.text() : null;
}
