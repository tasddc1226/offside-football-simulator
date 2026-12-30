import { marketDeleteStatements } from '../db/repos/market.js';
import { and, eq, isNull } from 'drizzle-orm';
import { signConfirmToken, verifyConfirmToken } from '../auth/confirm-token.js';
import type { Db } from '../db/client.js';
import { auditLogStatement } from '../db/repos/auditLog.js';
import { runBatch } from '../db/repos/batch.js';
import { deleteBoardActivityStatements } from '../db/repos/boards.js';
import { deleteTeamCommentActivityStatements } from '../db/repos/teamComments.js';
import { deleteChatActivityStatements } from '../db/repos/chat.js';
import { deleteNameReportsStatement } from '../db/repos/nameReports.js';
import { deleteVoicesStatement } from '../db/repos/voices.js';
import { deleteCareersStatements } from '../db/repos/careers.js';
import { deleteClubCustomStatement } from '../db/repos/clubCustom.js';
import { deleteCompCustomStatement } from '../db/repos/compCustom.js';
import { deleteFriendsStatements } from '../db/repos/friends.js';
import { deleteGuildStatements } from '../db/repos/guilds.js';
import { deleteReferralsStatements } from '../db/repos/referrals.js';
import { deleteOwnerTeamsStatements } from '../db/repos/ownerTeams.js';
import {
  boardComments,
  careers,
  acquisitionSessions,
  adFreeEntitlements,
  acquisitionConsents,
  creatorAttributions,
  idempotency,
  giftClaims,
  memberTenure,
  ownerAttendance,
  ownerAttendanceDays,
  dailyRankWinners,
  ownerItems,
  cardExchangeClaims,
  completionStampLog,
  completionStamps,
  scoutPity,
  rerollMileage,
  ownerTitleAwards,
  ownerTitleProgress,
  cupPredictions,
  profiles,
  portraitGrants,
  portraitRenders,
  profileAvatars,
  pushDevices,
  pushNewsDeliveries,
  notifications,
  pushDeliveries,
  pushPreferences,
  serverFirsts,
  serverRecords,
  sessions,
} from '../db/schema.js';
import { AppError } from '../errors.js';

const CONFIRM_TOKEN_TTL_MS = 10 * 60 * 1000;

export type IssueDeleteConfirmTokenInput = {
  sessionId: string;
  sessionTokenHash: string;
  now: string;
};
export type IssueDeleteConfirmTokenResult = { confirmToken: string; expiresAt: string };

/** API-PRO-005 1단계. 별도 저장 없이 세션의 tokenHash로 서명한다(세션이 바뀌면 검증 실패). */
export async function issueDeleteConfirmToken(
  input: IssueDeleteConfirmTokenInput,
): Promise<IssueDeleteConfirmTokenResult> {
  const expiresAt = new Date(Date.parse(input.now) + CONFIRM_TOKEN_TTL_MS).toISOString();
  const confirmToken = await signConfirmToken({
    sessionId: input.sessionId,
    sessionTokenHash: input.sessionTokenHash,
    expiresAt,
  });
  return { confirmToken, expiresAt };
}

export type ExecuteProfileDeletionInput = {
  profileId: string;
  sessionId: string;
  sessionTokenHash: string;
  confirmToken: string;
  now: string;
};

/** 지운 것 — 라우트가 공개 조회 캐시를 필요한 만큼만 비우고, 최초 기록을 다시 계산하는 데 쓴다. */
export type ExecuteProfileDeletionResult = {
  careerIds: string[];
  heldFirsts: boolean;
  hadComments: boolean;
  predictedCupIds: string[];
};

/**
 * API-PRO-005 2단계. `deleted_at` 기록·idempotency 삭제·세션 전부 폐기·감사 로그를 한
 * 트랜잭션(runBatch)으로 묶는다. T-9-001a: 커리어 등 서버 소유 게임 데이터는 더 이상 없다.
 */
export async function executeProfileDeletion(
  db: Db,
  input: ExecuteProfileDeletionInput,
): Promise<ExecuteProfileDeletionResult> {
  const verified = await verifyConfirmToken(input.confirmToken, {
    sessionId: input.sessionId,
    sessionTokenHash: input.sessionTokenHash,
    now: input.now,
  });
  if (!verified.ok) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: '삭제 확인 정보가 올바르지 않아요. 삭제 요청부터 다시 진행해 주세요.',
      details: { reason: 'CONFIRM_TOKEN_INVALID' },
    });
  }

  // 지울 커리어와 그 커리어가 가진 서버 최초·서버 기록(FK cascade로 함께 지워진다), 댓글 유무를 한 번에 읽는다.
  const [owned, comments, predictions] = await db.batch([
    db
      .select({ id: careers.id, first: serverFirsts.id, record: serverRecords.id })
      .from(careers)
      .leftJoin(serverFirsts, eq(serverFirsts.careerId, careers.id))
      .leftJoin(serverRecords, eq(serverRecords.careerId, careers.id))
      .where(eq(careers.profileId, input.profileId)),
    db
      .select({ id: boardComments.id })
      .from(boardComments)
      .where(eq(boardComments.profileId, input.profileId))
      .limit(1),
    db
      .select({ cupId: cupPredictions.cupId })
      .from(cupPredictions)
      .where(eq(cupPredictions.profileId, input.profileId))
      .groupBy(cupPredictions.cupId),
  ]);
  const careerIds = [...new Set(owned.map((r) => r.id))];
  const heldFirsts = owned.some((r) => r.first !== null || r.record !== null);

  await runBatch(db, [
    // T-1-013 D-21: google_sub·email·linked_at도 비운다 — 그러지 않으면 unique index
    // (profiles_google_sub_unique)가 같은 Google 계정의 재연결을 막는다.
    db
      .update(profiles)
      .set({
        deletedAt: input.now,
        googleSub: null,
        email: null,
        linkedAt: null,
        nickname: null,
        title: null,
        avatarId: null,
        titlePinned: 0,
        appleSub: null,
        appleLinkedAt: null,
        friendCode: null,
      })
      .where(eq(profiles.id, input.profileId)),
    db.delete(acquisitionConsents).where(eq(acquisitionConsents.profileId, input.profileId)),
    db.delete(acquisitionSessions).where(eq(acquisitionSessions.profileId, input.profileId)),
    // T-11-704 크리에이터 링크 기록.
    db.delete(creatorAttributions).where(eq(creatorAttributions.profileId, input.profileId)),
    // T-9-009: profiles는 소프트 삭제(deletedAt만 세팅)라 FK ON DELETE CASCADE가 트리거되지 않는다.
    // 커리어·시즌 데이터는 이 batch에서 명시적으로 지운다.
    deleteNameReportsStatement(db, input.profileId),
    ...deleteCareersStatements(db, input.profileId),
    // T-11-080 내 열린 판매 등록을 내리고 구단 자금 행을 지운다.
    ...marketDeleteStatements(db, input.profileId, input.now),
    deleteClubCustomStatement(db, input.profileId),
    deleteCompCustomStatement(db, input.profileId),
    // T-10-092 구단주 팀(팀 경기는 팀 FK CASCADE로 함께 지워진다).
    ...deleteOwnerTeamsStatements(db, input.profileId),
    // T-11-098 친구 줄(내 줄 + 나를 가리키는 줄). 친선전은 팀 FK CASCADE로 함께 지워진다.
    ...deleteFriendsStatements(db, input.profileId),
    // T-11-860 길드(길드장이면 넘기거나 혼자면 해산) · 가입 신청 · 쿨다운.
    ...deleteGuildStatements(db, input.profileId, input.now),
    // T-11-171 친구 초대 기록(초대한 줄 · 초대받은 줄).
    ...deleteReferralsStatements(db, input.profileId),
    // T-11-614 구매 원장(iap_purchases · iap_ad_free_purchases)은 지우지 않는다. 전자상거래법 결제 기록 5년 보존 대상이고,
    // 프로필 행은 식별 정보를 비운 채 남으니 구단주 ID만 남는다. 유입 연결은 acquisition_sessions 삭제 때 FK로 비워진다.
    // 원장이 남아 같은 거래를 다른 계정이 다시 받을 수 없고, 탈퇴 뒤 온 환불도 원장에 표시된다.
    // T-11-849 광고 제거 계정 권한은 원장이 아니라 묶음이라 푼다. 같은 스토어 계정으로 새 구단주가 다시 묶을 수 있다(환불 표시는 iap_refund_markers에 남아 다시 묶어도 끝난 권한).
    db.delete(adFreeEntitlements).where(eq(adFreeEntitlements.profileId, input.profileId)),
    db.delete(portraitRenders).where(eq(portraitRenders.profileId, input.profileId)),
    db.delete(portraitGrants).where(eq(portraitGrants.profileId, input.profileId)),
    db.delete(profileAvatars).where(eq(profileAvatars.profileId, input.profileId)),
    db.delete(ownerTitleAwards).where(eq(ownerTitleAwards.profileId, input.profileId)),
    db.delete(ownerTitleProgress).where(eq(ownerTitleProgress.profileId, input.profileId)),
    db.delete(cupPredictions).where(eq(cupPredictions.profileId, input.profileId)),
    db.delete(ownerItems).where(eq(ownerItems.profileId, input.profileId)),
    // T-11-723 오늘의 랭킹 결과 줄은 카드 표식이라 남기고(팔린 카드에도 붙어 있다), 구단주 id만 지운다.
    db
      .update(dailyRankWinners)
      .set({ profileId: '' })
      .where(eq(dailyRankWinners.profileId, input.profileId)),
    // T-11-374 카드 과제 낸 기록.
    db.delete(cardExchangeClaims).where(eq(cardExchangeClaims.profileId, input.profileId)),
    db.delete(completionStampLog).where(eq(completionStampLog.profileId, input.profileId)),
    db.delete(completionStamps).where(eq(completionStamps.profileId, input.profileId)),
    db.delete(scoutPity).where(eq(scoutPity.profileId, input.profileId)),
    db.delete(giftClaims).where(eq(giftClaims.profileId, input.profileId)),
    db.delete(memberTenure).where(eq(memberTenure.profileId, input.profileId)),
    db.delete(ownerAttendance).where(eq(ownerAttendance.profileId, input.profileId)),
    db.delete(ownerAttendanceDays).where(eq(ownerAttendanceDays.profileId, input.profileId)),
    db.delete(rerollMileage).where(eq(rerollMileage.profileId, input.profileId)),
    ...deleteBoardActivityStatements(db, input.profileId),
    ...deleteTeamCommentActivityStatements(db, input.profileId),
    ...deleteChatActivityStatements(db, input.profileId),
    // T-11-802 게임 안에서 보낸 의견(보관 180일 전이라도 계정을 지우면 바로).
    deleteVoicesStatement(db, input.profileId),
    db.delete(pushDevices).where(eq(pushDevices.profileId, input.profileId)),
    db.delete(pushNewsDeliveries).where(eq(pushNewsDeliveries.profileId, input.profileId)),
    db.delete(pushDeliveries).where(eq(pushDeliveries.profileId, input.profileId)),
    db.delete(notifications).where(eq(notifications.profileId, input.profileId)),
    db.delete(pushPreferences).where(eq(pushPreferences.profileId, input.profileId)),
    db.delete(idempotency).where(eq(idempotency.ownerProfileId, input.profileId)),
    db
      .update(sessions)
      .set({ revokedAt: input.now })
      .where(and(eq(sessions.profileId, input.profileId), isNull(sessions.revokedAt))),
    auditLogStatement(db, {
      kind: 'PROFILE_DELETED',
      profileId: input.profileId,
      payload: {},
      createdAt: input.now,
    }),
  ]);
  return {
    careerIds,
    heldFirsts,
    hadComments: comments.length > 0,
    predictedCupIds: predictions.map((p) => p.cupId),
  };
}
