// ───────── 엔진 판 (데일리 시드 챌린지 PR-0) ─────────
// 데일리 판은 기기가 남긴 입력 저널을 서버가 지금 코드로 다시 돌려 검증한다. 같은 저널이 다른 결과를 내는 변경(=엔진 결과가 바뀌는
// 변경)이 나가면 그날 판은 재현할 수 없으므로, 그런 변경마다 ENGINE_REV를 올려 기기 · 서버 · 그날 챌린지가 같은 판인지 비교한다.
//
// 엔진 결과가 바뀌었는지는 두 결정성 스냅샷으로 판정한다:
//   - __snapshots__/golden.test.ts.snap: 일반 커리어(고정 시드 32개)
//   - __snapshots__/daily.test.ts.snap: 데일리 판(입력 저널 재현, 강화 · 몸 관리 · 유산 · 장면 선택 등 화면 입력까지)
// 두 파일의 지문이 ENGINE_FINGERPRINTS[ENGINE_REV]와 같아야 한다(engine-rev.test.ts). 스냅샷을 `-u`로 갱신했으면
// ENGINE_REV를 1 올리고 새 지문을 새 칸에 더한다 — 옛 칸은 고치지 않는다(PR 검사의 engine-rev-guard가 막는다).

/** 지금 엔진 판. 결정성 스냅샷이 바뀌는 변경마다 1 올린다. */
export const ENGINE_REV = 4;

/** 판 → 그 판의 결정성 스냅샷 지문(engine-rev.test.ts의 snapshotFingerprint). 덧붙이기만 한다. */
export const ENGINE_FINGERPRINTS: Readonly<Record<number, string>> = {
  1: 'de794cd3e865a7c1',
  // T-11-865a 그날의 선수(dailyPlayerOf) 스냅샷 추가 — 일반 커리어 · 기존 데일리 판 결과는 같다.
  2: 'bf3a310c40b19dba',
  // T-11-867 새 선수 기본 외형 v2(look.base) · 피부 8 · 머리색 15 — 저널의 꾸미기 값(새 색)이 받아들여져 재현 결과가 달라질 수 있다.
  3: '2b8d2a627e6630fa',
  // 시즌 3 커리어 규칙(밸런스 bigMoments · releaseTalk · veteranRenewAge) — 끄면 결과가 같다. 이 키를 모르는 옛 앱은 켠 날의 판을
  // 다르게 진행하므로 판을 나눈다. T-11-989 득점 순위표의 상대 전력 반올림(season.scoringVersion 2)도 이 판에 함께 들어간다.
  4: '12a3d6bb2aee92a1',
};
