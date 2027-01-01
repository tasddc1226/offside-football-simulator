import { purgeTrash } from './db/repos/portraits.js';
import { sweepAutomation } from './db/repos/automationEnforcement.js';
import { CHAT_SOCKET_PATH } from '@offside/contracts/chat';
import { LIVE_SOCKET_PATH } from '@offside/contracts/polling';
import { app } from './app.js';
import { updateClubStrength } from './clubStrength/update.js';
import { runBackupStep } from './cron/backup.js';
import { repairNextFirsts } from './cron/firstsRepair.js';
import { runDailyTick } from './cron/dailyRunner.js';
import { prepareDailyChallenge } from './daily/cron.js';
import { runDailyFinal } from './daily/final.js';
import { runSeasonEventsArchive } from './cron/seasonEventsArchive.js';
import { runSeasonTelemetryArchive } from './cron/seasonTelemetryArchive.js';
import { runSeasonGauge } from './cron/seasonGauge.js';
import { runScheduledBalance } from './cron/balanceSchedule.js';
import { loadSeasonSchedule } from './seasonSchedule.js';
import { runInfraHealth } from './cron/infraHealth.js';
import { createDb } from './db/client.js';
import { firstsRescanBudgetMs, runFirstsRescan } from './db/repos/firsts.js';
import type { Bindings } from './env.js';
import { chatSocket } from './chat/socket.js';
import { liveSocket } from './live/socket.js';
import { publishPushWork } from './push/queuePublish.js';
import { consumePushWork } from './push/queue.js';
import { fanoutEnvOf, resumeNewsFanouts } from './push/enqueue.js';
import { queueRetentionPushes, retentionPushEnabled } from './push/retention.js';
import { queueReengagement } from './push/reengagement.js';
import { consumeCareerReminders, queueCareerReminders } from './push/careerReminder.js';
import { queueAttendanceReminders } from './push/attendanceReminder.js';
import { queueDailyResultPush } from './push/dailyResult.js';
import { queueDailyResume } from './push/dailyResume.js';
import { consumeCupResults, publishCupResults } from './push/cupResult.js';
import { consumeCommunityPush } from './push/communityQueue.js';
import { runCup } from './team/cup.js';
import { finishStaleLive } from './team/liveMatch.js';
import { runCupAutopilot } from './team/cupAutopilot.js';
import { alertNewReports } from './cron/reportAlert.js';
import { runLeague } from './team/league.js';
import { alertLeagueStalls } from './team/leagueAlert.js';
import { writeLeagueNewsAi } from './team/leagueNewsAi.js';
import { purgeEdgeOrigin } from './edgeCache.js';
import { EDGE, STALE } from './edgeKeys.js';
import { runSeasonClose, STATS_ROUNDS } from './team/seasonClose.js';
import { runDailyRank } from './team/dailyRank.js';
import { runGuildWeeks } from './cron/guildWeeks.js';
import {
  noteSlowWork,
  overloadCause,
  recordOverload,
  SLOW_WORK_MS,
  startWork,
} from './status/pressure.js';
import { logErrorText } from './logError.js';
import { liveMapDue, refreshLiveMap } from './db/repos/liveMap.js';

import { consumeBillingAlerts, recoverBillingAlerts } from './iap/alerts.js';

function consumeQueue(batch: MessageBatch<unknown>, env: Bindings) {
  if (batch.queue === 'offside-push-production') return consumePushWork(batch, env);
  if (batch.queue === 'offside-billing-production') return consumeBillingAlerts(batch, env);
  if (batch.queue === 'offside-cup-push-production') return consumeCupResults(batch, env);
  return batch.queue === 'offside-career-push-production'
    ? consumeCareerReminders(batch, env)
    : consumeCommunityPush(batch, env);
}

export { app };
export { LiveHub } from './live/hub.js';
export { ChatRoom } from './chat/room.js';
export default {
  async queue(batch: MessageBatch<unknown>, env: Bindings) {
    // T-11-1012 오래 걸린 큐 묶음도 남긴다(cron 단계 · 느린 요청처럼 과부하 시각과 맞춰 찾는다).
    const end = startWork('queue', batch.queue);
    try {
      await consumeQueue(batch, env);
    } finally {
      const ms = end();
      if (ms >= SLOW_WORK_MS)
        console.log(
          JSON.stringify({
            level: 'info',
            job: 'queue-slow',
            queue: batch.queue,
            messages: batch.messages.length,
            ms,
          }),
        );
    }
  },
  fetch(req: Request, env: Bindings, ctx: ExecutionContext) {
    // T-10-072 홈 라이브 소켓은 Hono 앱(미들웨어) 앞에서 받는다(live/socket.ts).
    const { pathname } = new URL(req.url);
    if (pathname === LIVE_SOCKET_PATH) return liveSocket(req, env);
    // T-11-015 채팅 소켓도 같은 까닭으로 앞에서 받는다(chat/socket.ts).
    if (pathname === CHAT_SOCKET_PATH) return chatSocket(req, env);
    return app.fetch(req, env, ctx);
  },
  // T-10-070 매일 정리·백업(wrangler.jsonc triggers.crons).
  // T-11-082 끝까지 await한다. waitUntil로 넘기면 핸들러가 끝난 뒤 30초만 더 살아서, DB가 커진 09-30부터 백업이 매일
  // 중간에 끊겼다(실행 기록은 success). 핸들러가 기다리면 cron은 15분까지 돈다.
  async scheduled(controller: ScheduledController, env: Bindings) {
    let overloaded = false;
    const logged = (job: string) => async (e: unknown) => {
      const error = logErrorText(e);
      const cause = overloadCause(logErrorText(e, 2000));
      if (cause) {
        overloaded = true;
        await recordOverload(env.OPS_DB, 'cron', job, cause);
      }
      console.error(JSON.stringify({ level: 'error', job, error }));
    };
    // T-11-715 단계마다 걸린 시간 — 1.5초가 넘으면 남긴다(D1을 오래 붙잡은 단계를 과부하 시각과 맞춰 찾는다).
    let lastMark = Date.now();
    const mark = (step: string) => {
      const at = Date.now();
      const ms = at - lastMark;
      noteSlowWork('cron', step, lastMark, at);
      lastMark = at;
      if (ms >= SLOW_WORK_MS)
        console.log(JSON.stringify({ level: 'info', job: 'cron-step', step, ms }));
    };
    // 시즌 일정(게이지가 확정한 마감·다음 시즌)을 먼저 입힌다 — 아래 결산·보존·게이지가 같은 일정을 본다.
    await loadSeasonSchedule(env.DB, true).catch(logged('season-schedule'));
    if (overloaded) return;
    await purgeTrash(env.DB, new Date(controller.scheduledTime).toISOString()).catch(
      logged('portrait-trash'),
    );
    if (overloaded) return;
    if (controller.cron === '0 19 * * *') {
      // Bounded daily retention; FK SET NULL removes stale purchase attribution too.
      await env.DB.prepare(
        `DELETE FROM acquisition_sessions WHERE id IN (SELECT id FROM acquisition_sessions WHERE received_at < ? ORDER BY received_at LIMIT 1000)`,
      )
        .bind(new Date(controller.scheduledTime - 90 * 86400_000).toISOString())
        .run()
        .catch(logged('acquisition-retention'));
      if (overloaded) return;
      let completed = false;
      await runDailyTick(env, controller.scheduledTime)
        .then(async (daily) => {
          if (daily?.status === 'retry' && overloadCause(daily.error ?? ''))
            await logged('daily-step')(daily.error);
          completed = daily?.status === 'complete';
        })
        .finally(() =>
          overloaded
            ? undefined
            : runInfraHealth(env, Date.now(), completed).catch(logged('infra-health')),
        );
    } else {
      // T-11-488 개막 예약한 밸런스를 새 시즌 첫 실행에서 켠다(새 커리어가 바로 받게 맨 앞에서).
      await runScheduledBalance(createDb(env.DB), new Date(controller.scheduledTime).toISOString())
        .then(async (r) => {
          if (!r) return;
          console.log(JSON.stringify({ level: 'info', job: 'balance-schedule', ...r }));
          if (r.activated && env.PUBLIC_API_ORIGIN)
            await purgeEdgeOrigin(env.PUBLIC_API_ORIGIN, STALE.balanceActivated());
        })
        .catch(logged('balance-schedule'));
      mark('runScheduledBalance');
      // T-11-865 오늘의 커리어: 열려 있으면 0시 뒤 첫 실행에서 그날 챌린지를 굳힌다(그때 활성 밸런스 · 전력표).
      // 0시 직후 today가 '준비 중'인 시간을 줄이려고 앞쪽에서 돈다.
      await prepareDailyChallenge(env, controller.scheduledTime)
        .then(
          (r) =>
            r === 'created' &&
            console.log(JSON.stringify({ level: 'info', job: 'daily-challenge', r })),
        )
        .catch(logged('daily-challenge'));
      mark('prepareDailyChallenge');
      // 푸시 단계가 실패해도 뒤의 시즌 결산·컵 진행은 돈다(다음 5분에 다시 보낸다).
      await recoverBillingAlerts(env, controller.scheduledTime).catch(logged('billing-recovery'));
      mark('recoverBillingAlerts');
      if (overloaded) return;
      // T-11-831 소식 글 받는 사람 쓰기가 멈췄으면(큐 메시지 유실) 이어 간다.
      await resumeNewsFanouts(fanoutEnvOf(env), controller.scheduledTime).catch(
        logged('news-fanout-resume'),
      );
      await publishPushWork(env, 'news', controller.scheduledTime).catch(
        logged('news-push-publish'),
      );
      mark('publishPushWork:news');
      // T-11-501 리텐션 푸시를 켜면 옛 커리어 독려 · 재방문 안내는 쌓지 않는다(같은 사람에게 겹쳐 가지 않게).
      if (retentionPushEnabled(env))
        await queueRetentionPushes(env, controller.scheduledTime).catch(logged('retention-push'));
      else {
        if (new Date(controller.scheduledTime).getUTCMinutes() === 0)
          await queueCareerReminders(env, controller.scheduledTime).catch(
            logged('career-reminder'),
          );
        await queueReengagement(env, controller.scheduledTime).catch(logged('reengagement'));
      }
      mark('retention-or-reminders');
      if (overloaded) return;
      await queueAttendanceReminders(env, controller.scheduledTime).catch(
        logged('attendance-reminder'),
      );
      mark('queueAttendanceReminders');
      // T-11-865d 오늘의 커리어 아침 결과(8시대, 기본 꺼짐). 출석 독려보다 먼저 쌓이면 그날 출석 독려는 쉰다(하루 독려 하나).
      await queueDailyResultPush(env, controller.scheduledTime).catch(logged('daily-result-push'));
      mark('queueDailyResultPush');
      // T-11-970 오늘의 커리어를 하다 만 사람에게 20시대 한 번 '이어 하기'.
      await queueDailyResume(env, controller.scheduledTime).catch(logged('daily-resume-push'));
      mark('queueDailyResume');
      await publishPushWork(env, 'personal', controller.scheduledTime).catch(
        logged('personal-push-publish'),
      );
      mark('publishPushWork:personal');
      if (overloaded) return;
      // 시즌 진행 게이지: 30분마다 세어 굳히고, 90%에 닿으면 마감 시각을 확정해 시즌 일정에
      // 다음 시즌과 함께 적는다. 결산보다 먼저 돈다.
      await runSeasonGauge(env.DB, new Date(controller.scheduledTime).toISOString())
        .then((r) => r && console.log(JSON.stringify({ level: 'info', job: 'season-gauge', ...r })))
        .catch(logged('season-gauge'));
      mark('runSeasonGauge');
      // T-11-128 끝난 시즌 결산을 한 단계씩 굳힌다. 시간이 급한 알림을 먼저 보내고,
      // 실패하면 다음 5분에 같은 단계를 다시 한다.
      await runSeasonClose(
        createDb(env.DB),
        new Date(controller.scheduledTime).toISOString(),
        undefined,
        STATS_ROUNDS,
      )
        .then((r) => r && console.log(JSON.stringify({ level: 'info', job: 'season-close', ...r })))
        .catch(logged('season-close'));
      mark('runSeasonClose');
      // T-11-723 오늘의 랭킹: 자정(한국 시각)이 지나면 전날 1 · 2 · 3위를 한 번 굳힌다(카드 표식 · 아이템 · 알림).
      await runDailyRank(createDb(env.DB), new Date(controller.scheduledTime).toISOString())
        .then((r) => r && console.log(JSON.stringify({ level: 'info', job: 'daily-rank', ...r })))
        .catch(logged('daily-rank'));
      mark('runDailyRank');
      // T-11-387 고르지 않고 떠난 장면 경기를 자동 선택으로 마감한다.
      await finishStaleLive(createDb(env.DB), new Date(controller.scheduledTime).toISOString())
        .then(
          (r) => r.done && console.log(JSON.stringify({ level: 'info', job: 'team-live', ...r })),
        )
        .catch(logged('team-live'));
      mark('finishStaleLive');
      // T-11-145 오프사이드 컵: 추첨 → 시각이 된 경기 → 진출·보상. 실패하면 다음 5분에 이어서 한다.
      let cupChanged = false;
      await runCup(createDb(env.DB), new Date(controller.scheduledTime).toISOString())
        .then(async (r) => {
          if (!r) return;
          cupChanged = true;
          console.log(JSON.stringify({ level: 'info', job: 'cup', steps: r }));
          await publishCupResults(
            env,
            r.filter((x) => x.step === 'advance' && x.round === 'f').map((x) => String(x.cup)),
          );
        })
        .catch((e: unknown) => {
          cupChanged = true;
          return logged('cup')(e);
        });
      mark('runCup');
      // T-11-418b 오프사이드 리그: 배치 안내 → 배치 → 시각이 된 경기 → 알림. 공개 조회는 엣지 캐시가 짧아(30 · 60초) 지우지 않는다.
      await runLeague(createDb(env.DB), new Date(controller.scheduledTime).toISOString())
        .then((r) => r && console.log(JSON.stringify({ level: 'info', job: 'league', ...r })))
        .catch(logged('league'));
      mark('runLeague');
      // T-11-658 AI 기자: 끝난 라운드의 신문 1면을 네 언어로 다시 쓴다(라운드마다 최대 3번, 못 쓴 언어는 템플릿 그대로).
      await writeLeagueNewsAi(
        env,
        createDb(env.DB),
        new Date(controller.scheduledTime).toISOString(),
      )
        .then((r) => r && console.log(JSON.stringify({ level: 'info', job: 'league-ai', ...r })))
        .catch(logged('league-ai'));
      mark('writeLeagueNewsAi');
      // T-11-815 홈 라이브 지도: 15분마다 최근 24시간 진행 중 커리어를 리그 · 국적별로 세어 한 행에 굳힌다.
      if (liveMapDue(controller.scheduledTime))
        await refreshLiveMap(createDb(env.DB), controller.scheduledTime)
          .then((m) =>
            console.log(
              JSON.stringify({
                level: 'info',
                job: 'live-map',
                careers: m.careers,
                leagues: m.leagues.length,
              }),
            ),
          )
          .catch(logged('live-map'));
      mark('refreshLiveMap');
      // T-11-445 리그가 밀리면 운영 슬랙에 알린다(15분마다, 문제마다 한 번).
      if (new Date(controller.scheduledTime).getUTCMinutes() % 15 === 0)
        await alertLeagueStalls(
          env,
          createDb(env.DB),
          new Date(controller.scheduledTime).toISOString(),
        )
          .then(
            (r) =>
              r.length &&
              console.log(
                JSON.stringify({ level: 'info', job: 'league-alert', alerted: r.length }),
              ),
          )
          .catch(logged('league-alert'));
      mark('alertLeagueStalls');
      // T-11-251 다음 회차 만들기 → 접수 시작 알림 → 밀린 단계 슬랙 경보(15분마다).
      try {
        const { created, capped, opened } = await runCupAutopilot(env, controller.scheduledTime);
        if (created.length || capped.length || opened.length) cupChanged = true;
      } catch (error) {
        cupChanged = true;
        await logged('cup-autopilot')(error);
      }
      mark('runCupAutopilot');
      // T-11-616 새 신고(이름 · 채팅 · 댓글)를 5분 단위로 묶어 운영 알림 채널에 알린다. 실패해도 신고와 다음 단계는 그대로다.
      await alertNewReports(env, controller.scheduledTime)
        .then((r) => r && console.log(JSON.stringify({ level: 'info', job: 'report-alert', ...r })))
        .catch(logged('report-alert'));
      mark('alertNewReports');
      // T-11-860e 길드 주간 미션: 월 04:00 KST 뒤 지난주를 길드마다 굳히고, 12:00 KST 뒤 받을 보상 알림을 남긴다.
      // 시간이 급한 일(장면 경기 마감 · 컵 · 리그) 뒤에 둔다.
      await runGuildWeeks(env, controller.scheduledTime)
        .then((r) => r && console.log(JSON.stringify({ level: 'info', job: 'guild-weeks', ...r })))
        .catch(logged('guild-weeks'));
      mark('runGuildWeeks');
      // A cron round can commit before a later step fails; purge even on a partial run.
      if (cupChanged && env.PUBLIC_API_ORIGIN)
        await purgeEdgeOrigin(env.PUBLIC_API_ORIGIN, STALE.cupChanged()).catch((e) =>
          console.log(JSON.stringify({ level: 'error', job: 'cup-cache', error: logErrorText(e) })),
        );
      mark('purgeEdgeOrigin');
      if (overloaded) return;
      // Daily work has its own durable cursor and precedes bulk backup/archive work.
      const daily = await runDailyTick(env, controller.scheduledTime).catch((e: unknown) => {
        return { status: 'retry' as const, error: logErrorText(e) };
      });
      mark('runDailyTick');
      if (daily?.status === 'retry') await logged('daily-step')(daily.error);
      // Yield bulk work when the primary is already rejecting maintenance requests.
      if (daily?.status === 'retry' && /overloaded|Network connection lost/.test(daily.error ?? ''))
        return;
      if (overloaded) return;
      await runSeasonEventsArchive(env, controller.scheduledTime)
        .then(
          (r) =>
            r && console.log(JSON.stringify({ level: 'info', job: 'season-events-archive', ...r })),
        )
        .catch(logged('season-events-archive'));
      mark('runSeasonEventsArchive');
      if (overloaded) return;
      await runSeasonTelemetryArchive(env, controller.scheduledTime)
        .then(
          (r) =>
            r &&
            console.log(JSON.stringify({ level: 'info', job: 'season-telemetry-archive', ...r })),
        )
        .catch(logged('season-telemetry-archive'));
      mark('runSeasonTelemetryArchive');
      if (overloaded) return;
      // T-11-274 D1 → R2 백업을 5분마다 한 조각씩. UTC 19:00(KST 04:00) 뒤 첫 틱에 시작해 끝까지 이어받는다.
      // 15분 상한 안에 들게 한 조각은 45초만 읽고, 실패하면 다음 틱이 같은 조각을 다시 만든다.
      // Keep backup reads away from the hourly archive/reminder burst.
      let backupRan = false;
      if (env.BACKUP && new Date(controller.scheduledTime).getUTCMinutes() !== 0)
        await runBackupStep(env.DB, env.BACKUP, env.ENVIRONMENT, controller.scheduledTime)
          .then((r) => {
            backupRan = !!r;
            if (r) console.log(JSON.stringify({ level: 'info', job: 'backup', ...r }));
          })
          .catch(logged('backup'));
      mark('runBackupStep');
      if (overloaded) return;
      if (env.AUTOMATION_HIDE_DISABLED !== '1')
        await sweepAutomation(env.DB, controller.scheduledTime, true).catch(logged('automation'));
      mark('sweepAutomation');
      if (overloaded) return;
      await updateClubStrength(env, controller.scheduledTime).catch(logged('club-strength'));
      mark('updateClubStrength');
      // T-11-865 받는 시간이 끝난 날을 한 번 확정한다(상위 판 재현 · 연속 참여). 재현이 무거워 시즌 결산 · 컵 같은 앞 단계를
      // 밀지 않게 뒤쪽에 둔다. 끝난 날은 메모만 보고 지나간다.
      if (overloaded) return;
      await runDailyFinal(env, controller.scheduledTime).catch(logged('daily-final'));
      mark('runDailyFinal');
      // Health samples describe the database now, after the preceding cron work has finished.
      if (overloaded) return;
      await runInfraHealth(env, Date.now(), daily?.status === 'complete').catch(
        logged('infra-health'),
      );
      mark('runInfraHealth');
      if (overloaded) return;
      // T-11-156 서버 최초 기록 전체 재계산을 제한된 조각만큼 이어 간다 — 공개 목록 조회가 조각을 기다리지 않게. 시간 한도까지
      // 돌 수 있어 앞 단계를 밀지 않게 맨 끝에 둔다. 피크와 백업 조각을 읽은 틱에는 쉰다(T-11-643).
      const rescanBudget = firstsRescanBudgetMs(controller.scheduledTime, backupRan);
      const rescanDeadline = Date.now() + rescanBudget;
      // Leave half the shared time for an in-flight rule-version backfill.
      const repairDeadline = rescanDeadline - rescanBudget / 2;
      const repairedSeasons = new Set<number>();
      let repaired = 0;
      for (; repaired < 4 && Date.now() < repairDeadline; repaired++) {
        const job = await repairNextFirsts(env.DB, repaired % 2 === 0).catch(
          logged('firsts-repair'),
        );
        if (!job) break;
        repairedSeasons.add(job.season);
      }
      await runFirstsRescan(createDb(env.DB), Math.max(0, rescanDeadline - Date.now()), repaired)
        .then(
          (n) =>
            n && console.log(JSON.stringify({ level: 'info', job: 'firsts-rescan', chunks: n })),
        )
        .catch(logged('firsts-rescan'));
      if (env.PUBLIC_API_ORIGIN && repairedSeasons.size)
        await purgeEdgeOrigin(env.PUBLIC_API_ORIGIN, [...repairedSeasons].map(EDGE.firsts)).catch(
          logged('firsts-purge'),
        );
      mark('runFirstsRescan');
    }
  },
};
