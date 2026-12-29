import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { deliverOnce, productionDb, sendSlack, slackMessage } from './slack-ops-client.mjs';

const REPO = 'https://github.com/tasddc1226/offside-football-simulator';
export const isFeedback = (s) =>
  /버그|오류|안되|안돼|안 됨|안됨|튕|깨지|불편|개선|건의|제안|문의|피드백|bug|error|feedback|suggestion/i.test(
    s,
  );
export function issueLink(title, source) {
  const u = new URL(`${REPO}/issues/new`);
  u.searchParams.set('labels', 'feedback');
  u.searchParams.set('title', `[피드백 검토] ${title.slice(0, 100)}`);
  u.searchParams.set(
    'body',
    `출처: ${source}\n\n## 검증\n- [ ] 실제 버그인지 재현\n- [ ] 기존 이슈/PR 중복 확인\n- [ ] 시즌 중 밸런스 영향이 있으면 운영자 확인\n\n## 처리\n수정 PR: \n운영 반영: \n`,
  );
  return u.toString();
}
/** 실패에 단계 이름을 붙인다. 가장 안쪽 단계가 남는다. */
async function step(name, run) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error) error.step ??= name;
    throw error;
  }
}
/**
 * 공개 로그 · 알림에 남길 단계와 오류 종류. 오류 문장에는 댓글 · 상태 값 · URL이 섞일 수 있어 옮기지 않고
 * 오류 이름, HTTP 상태, 네트워크 코드만 고른다.
 */
export function failureSummary(error) {
  const kind = /^[A-Za-z]*Error$/.test(error?.name) ? error.name : 'Error';
  const http = /\(HTTP (\d{3})\)/.exec(error?.message)?.[1];
  const code = /^[A-Z0-9_]+$/.exec(error?.cause?.code)?.[0];
  return [
    `step=${error?.step ?? 'unknown'}`,
    `error=${kind}`,
    ...(http ? [`http=${http}`] : []),
    ...(code ? [`code=${code}`] : []),
  ].join(' ');
}
export async function collectFeedback(db, env, fetcher = fetch, now = Date.now()) {
  const commentKey = 'slack:ops:feedback-comments';
  const cursor = await step('read-cursor', () => db.get(commentKey));
  if (!cursor) {
    await step('save-cursor', () =>
      db.set(commentKey, { at: new Date(now).toISOString(), id: '' }),
    );
    return;
  }
  const rows = await step('query-comments', () =>
    db.query(
      'SELECT c.id,c.created_at,c.body,c.post_id,p.title,p.board FROM board_comments c JOIN board_posts p ON p.id=c.post_id WHERE c.created_at>=? AND (c.created_at>? OR c.id>?) AND c.deleted_at IS NULL AND c.admin=0 AND p.deleted_at IS NULL ORDER BY c.created_at,c.id LIMIT 100',
      [cursor.at, cursor.at, cursor.id],
    ),
  );
  // Cursor advances per accepted message. Failed delivery stays retryable.
  for (const x of rows) {
    if (isFeedback(x.body)) {
      const source = `https://offside-lab.com/?news=${encodeURIComponent(x.post_id)}&board=${encodeURIComponent(x.board)}`;
      await step('send-notice', () =>
        sendSlack(
          env.SLACK_FEEDBACK_WEBHOOK,
          slackMessage(
            '💬 앱·웹 댓글 피드백 검토 후보',
            [
              `게시글: ${x.title.slice(0, 200)}`,
              `댓글 참조: ${x.id}`,
              '닉네임·댓글 본문은 알림에 복사하지 않습니다. 원문에서 내용을 확인하세요.',
            ],
            [
              { label: '원문 보기', url: source },
              { label: '검토 이슈 만들기', url: issueLink('앱·웹 댓글 검토', source) },
            ],
          ),
          fetcher,
        ),
      );
    }
    await step('save-cursor', () => db.set(commentKey, { at: x.created_at, id: x.id }));
  }
}
export async function issueUpdate(db, env, event, fetcher = fetch) {
  const issue = event.issue;
  if (
    !issue ||
    !issue.labels?.some((x) => x.name === 'feedback') ||
    !['opened', 'closed', 'reopened', 'labeled', 'unlabeled'].includes(event.action)
  )
    return;
  if (!issue.html_url?.startsWith(`${REPO}/issues/`))
    throw new Error('Unexpected issue repository');
  const labels = issue.labels.map((x) => x.name);
  const state = labels.includes('feedback:deployed')
    ? '운영 반영 완료'
    : issue.state === 'closed'
      ? issue.state_reason === 'not_planned'
        ? '종료 · 미진행'
        : '종료 · 운영 반영 여부 확인 필요'
      : labels.includes('feedback:fixing')
        ? '수정 중'
        : labels.includes('feedback:verified')
          ? '재현 확인'
          : '검토 대기';
  const version = JSON.stringify([issue.updated_at, event.action, state, labels.sort()]);
  await deliverOnce(
    db,
    `slack:ops:feedback-issue:${issue.number}`,
    version,
    env.SLACK_FEEDBACK_WEBHOOK,
    slackMessage(
      `📋 피드백 #${issue.number} · ${state}`,
      [
        issue.title.slice(0, 200),
        '실제 운영 반영 확인 후 feedback:deployed 라벨을 붙이세요. 이슈 종료만으로 배포 완료로 표시하지 않습니다.',
      ],
      [{ label: '처리 이슈·수정 PR 보기', url: issue.html_url }],
    ),
    fetcher,
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const db = await step('connect-db', () => productionDb());
    if (process.argv[2] === 'issues')
      await step('issue-update', () =>
        issueUpdate(
          db,
          process.env,
          JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')),
        ),
      );
    else await collectFeedback(db, process.env);
  } catch (error) {
    const summary = failureSummary(error);
    console.error(`Feedback run failed (${summary}); cursor remains retryable.`);
    try {
      await sendSlack(
        process.env.SLACK_ALERTS_WEBHOOK,
        slackMessage('🚨 피드백 수집 실행 실패', [
          summary,
          '실패를 0건으로 보고하지 않았습니다. GitHub Actions 실행 기록을 확인하세요.',
        ]),
      );
    } catch {
      /* Workflow remains failed if Slack is unavailable. */
    }
    process.exitCode = 1;
  }
}
