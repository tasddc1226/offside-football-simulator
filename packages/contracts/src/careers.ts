import { validAppearance } from './avatar-look.js';
import { z } from 'zod';
import { bodyError } from './body.js';
import type { RnMiss } from './retired-numbers.js';
import { NATION_BY_CODE } from './nations.js';
import { PLAYER_NAME_MAX, PUBLIC_NAME_CHARS, PUBLIC_NAME_MAX } from './content-filter.js';
import { STYLE_COUNTERS, STYLE_COUNT_MAX, type StyleCounter } from './play-style.js';
import { isDefaultClubId } from './club-names.js';
import { seasonById } from './service-seasons.js';
import {
  DETAIL_POSITIONS,
  LEGACY_DETAIL_POSITIONS,
  FACE_ATTRS,
  type BaseDetailPos,
  type DetailPos,
  type FaceAttr,
} from './positions.js';

/**
 * T-9-009. 커리어·시즌 요약 + 이벤트 선택 로그 업로드 계약. 세이브 전체(브리프: "클라우드 세이브
 * 아님")가 아니라 커리어 메타 + 시즌 한 줄 요약 + 그 시즌의 버퍼링된 선택 로그만 담는다. 선수 이름은
 * 유저가 공개를 켠 경우에만 `publicName`으로 따로 보낸다(T-10-065, 끄면 익명).
 */

export const CareerPosSchema = z.enum(['FW', 'MF', 'DF', 'GK']);
export type CareerPos = z.infer<typeof CareerPosSchema>;
/** T-10-091 세부 포지션(시즌 1부터 만든 선수만). 큰 포지션과 어긋나면 서버가 버린다. */
export const DetailPosSchema = z.enum(DETAIL_POSITIONS);

const Rating99Schema = z.number().int().min(0).max(99);
/** T-10-092 은퇴 선수의 최고 시점 능력치(positions.ts PeakProfile). 서버는 roles를 최고 OVR 아래로 자른다. */
export const PeakProfileSchema = z.strictObject({
  attrs: z.strictObject(
    Object.fromEntries(FACE_ATTRS.map((k) => [k, Rating99Schema])) as Record<
      FaceAttr,
      typeof Rating99Schema
    >,
  ),
  roles: z.strictObject({
    ...(Object.fromEntries(DETAIL_POSITIONS.map((k) => [k, Rating99Schema.optional()])) as Record<
      DetailPos,
      z.ZodOptional<typeof Rating99Schema>
    >),
    ...(Object.fromEntries(LEGACY_DETAIL_POSITIONS.map((k) => [k, Rating99Schema])) as Record<
      BaseDetailPos,
      typeof Rating99Schema
    >),
  }),
});

export const CareerFootSchema = z.enum(['오른발', '왼발', '양발']);
export type CareerFoot = z.infer<typeof CareerFootSchema>;

const ShortStringSchema = z.string().max(40);

/**
 * T-10-066. 기록에 이름과 함께 남기는 클럽 id(web game/data.ts CLUBS[].id, 상무는 'sangmu'). 유저가 구단명을 바꿔도
 * 엠블럼이 제 클럽을 찾게 한다. 옛 클라이언트·옛 기록엔 없고, 대표팀 기록엔 붙지 않는다.
 */
export const ClubIdSchema = z.string().regex(/^[a-z0-9-]{1,24}$/);

/** 커리어 생성 시 고정되는 메타(포지션·주발·유형·특성·키·몸무게·시작 연도·앱 버전). 매 PUT마다 함께 보내
 * 새 커리어면 이 값으로 생성한다. 이미 있으면 앱 버전(과 비어 있던 처음 잠재력)만 바꾸고 나머지는 처음 값을 지킨다
 * (apps/api db/repos/careers.ts onConflict). T-11-804 첫 시즌 결산 전에는 기기에서 이름 · 주발 · 체격을 고칠 수 있는데,
 * 그때는 아직 서버에 행이 없어 첫 시즌 업로드가 고친 값으로 처음 들어간다. */
export const CareerMetaSchema = z
  .strictObject({
    pos: CareerPosSchema,
    dpos: DetailPosSchema.optional(),
    foot: CareerFootSchema,
    type: ShortStringSchema,
    trait: ShortStringSchema,
    startYear: z.number().int().min(2000).max(2200),
    appVersion: ShortStringSchema,
    /**
     * T-11-030 새 선수의 처음 스카우트 평가 잠재력(55~96). 첫 시즌 업로드에만 싣고, 서버는 커리어를 만들 때(또는 비어 있을 때)
     * 한 번만 저장한다. 관찰 전용 — 어디에도 보이지 않고 점수·순위에 쓰지 않는다. 옛 클라이언트·옛 커리어엔 없다.
     */
    pot: z.number().int().min(55).max(96).optional().catch(undefined),
    /** T-10-096 국적(nations.ts 코드). 옛 클라이언트·옛 커리어엔 없다 = 대한민국. */
    nation: z
      .string()
      .refine((c) => NATION_BY_CODE.has(c), '알 수 없는 국적')
      .optional(),
    /** T-10-096 키(cm)·몸무게(kg). 둘 다 있거나 둘 다 없다. */
    height: z.number().int().optional(),
    weight: z.number().int().optional(),
  })
  .check((ctx) => {
    const { height: h, weight: w } = ctx.value;
    if (h === undefined && w === undefined) return;
    const err =
      h === undefined || w === undefined
        ? '키와 몸무게를 모두 입력해 주세요.'
        : bodyError({ h, w });
    if (err) ctx.issues.push({ code: 'custom', message: err, input: ctx.value, path: ['height'] });
  });
export type CareerMeta = z.infer<typeof CareerMetaSchema>;

export const CareerHonorSchema = z.string().max(60);

/** T-10-006. 시즌 한 줄의 컵·대륙 대회 기록(game/types.ts `SeasonComp`에서 기록용 필드만). */
export const SeasonCompSchema = z.strictObject({
  type: z.enum(['cup', 'cont', 'super']),
  name: ShortStringSchema,
  stage: z.string().max(20),
  apps: z.number().int().min(0).max(200),
  g: z.number().int().min(0).max(200),
  a: z.number().int().min(0).max(200),
});
export type SeasonComp = z.infer<typeof SeasonCompSchema>;

/**
 * T-11-048 시즌 성장 기록(관찰 전용). 시즌 시작·종료 시점의 능력치와 세부 능력치, 구간별 OVR, 잠재력 평가를 남긴다.
 * 기기가 보낸 값이라 순위·판정에는 쓰지 않는다. 배열은 키 순서를 따른다:
 * - a0·a1: 능력치 6개 = game `ATTR_KEYS`(pac, sho, pas, dri, def, phy)
 * - s0·s1: 세부 능력치 = game `SUB_KEYS`. 키를 더할 때는 맨 뒤에만 더하고(순서 고정), 순서를 바꿔야 하면 v를 올린다.
 */
const GrowthStatSchema = z.number().min(0).max(200);
export const SeasonGrowthSchema = z.strictObject({
  v: z.literal(1),
  /** 시즌 시작 OVR(그 시즌 시작 시점 세부 능력치로 낸 값). 첫 시즌은 선수를 만든 직후 OVR이다. */
  o0: z.number().int().min(0).max(200),
  /** 구간(프리시즌·전반기·후반기)에 들어갈 때마다의 OVR. 중간에 이어서 시작한 시즌은 앞이 비어 있을 수 있다. */
  ph: z.array(z.number().int().min(0).max(200)).max(4),
  a0: z.array(GrowthStatSchema).length(6),
  a1: z.array(GrowthStatSchema).length(6),
  s0: z.array(GrowthStatSchema).max(64),
  s1: z.array(GrowthStatSchema).max(64),
  pot: z.strictObject({
    /** 기본 스카우트 평가(GameState.pot). */
    s: z.number().min(0).max(200),
    /** 훈련·이벤트로 붙은 잠재력 보너스(flags.potBonus). */
    b: z.number().min(-100).max(100),
    /** 숨은 성장분(bloom). 실제 잠재력 = s + b + bl. */
    bl: z.number().min(-100).max(100),
    /** 지금까지 받은 재평가 횟수(21·24세). */
    r: z.number().int().min(0).max(5),
  }),
  /**
   * T-11-083 잠재력 강화. 시즌 끝의 단계·실패 보정·자금과 그 시즌의 시도. 강화 기능 전 클라이언트는 없다.
   * 자금(m)과 다음 비용(c)을 함께 남겨 '돈이 모자라 못 한 시즌'을 서버에서 셀 수 있게 한다.
   */
  bst: z
    .strictObject({
      l: z.number().int().min(0).max(10),
      f: z.number().int().min(0).max(100),
      m: z.number().min(-1e9).max(1e12),
      c: z.number().int().min(0).max(1e9),
      t: z
        .array(
          z.strictObject({
            lv: z.number().int().min(0).max(10),
            p: z.number().int().min(0).max(100),
            c: z.number().int().min(0).max(1e9),
            ok: z.boolean(),
          }),
        )
        // T-11-513 강화권은 시즌 횟수가 없고 확정 강화도 더해져 4번을 넘을 수 있다(클라이언트는 마지막 16개만 싣는다).
        .max(16),
    })
    .optional(),
  /**
   * T-11-513 몸 관리. 이번 시즌 끝에 능력치가 떨어지는(정점을 넘긴) 시즌이면 싣는다 — 받은 단계(t, 안 받았으면 0) · 쓴 자금(c) ·
   * 시즌 끝 선수 자금(m). 받지 않은 시즌도 남겨 받는 비율과 '돈이 남는데 안 받은' 시즌을 서버에서 센다.
   */
  vc: z
    .strictObject({
      t: z.number().int().min(0).max(3),
      c: z.number().int().min(0).max(1e9),
      m: z.number().min(-1e9).max(1e12),
    })
    .optional(),
  /**
   * T-11-394 결정적 장면 기록(game moments.ts MomentLog). 리그 구간마다 하나 · 뛴 결승마다 하나라 시즌에 몇 개뿐이다.
   * c는 고른 선택지 id · 'auto'(맡기기) · 'to'(시간 초과). b · p는 맡겼을 때 · 이번에 쓴 성공 확률(%).
   */
  km: z
    .array(
      z.strictObject({
        ph: z.number().int().min(0).max(4),
        at: z.enum(['l', 'f']),
        sit: z.string().max(24),
        c: z.string().max(24),
        b: z.number().int().min(0).max(100),
        p: z.number().int().min(0).max(100),
        ok: z.boolean(),
      }),
    )
    .max(8)
    .optional(),
});
export type SeasonGrowth = z.infer<typeof SeasonGrowthSchema>;

/** season.ts `endSeason()`이 만드는 `CareerRecord`에서 뽑아낸 한 시즌 요약. */
export const CareerSeasonPayloadSchema = z.strictObject({
  age: z.number().int().min(0).max(100),
  club: ShortStringSchema,
  clubId: ClubIdSchema.optional(),
  league: ShortStringSchema,
  apps: z.number().int().min(0).max(1000),
  goals: z.number().int().min(0).max(1000),
  assists: z.number().int().min(0).max(1000),
  rating: z.number().min(0).max(10),
  // game/types.ts `CareerRecord.rank`가 number|string이라 그대로 허용한다(예: 병역 연차 표시).
  rank: z.union([z.number().int().min(0).max(100), z.string().max(20)]),
  ovr: z.number().int().min(0).max(200),
  honors: z.array(CareerHonorSchema).max(30),
  mil: z.boolean().optional(),
  // T-10-006: 시즌 상세. 옛 클라이언트·재시도 큐에 남은 옛 페이로드는 없을 수 있어 모두 선택 필드다.
  /** 무실점 경기 수(GK·DF 위주, 다른 포지션도 집계된다). */
  cs: z.number().int().min(0).max(1000).optional(),
  /** 리그 경기만 센 출전·득점(apps/goals는 컵·대륙 대회 포함 합계). */
  lgApps: z.number().int().min(0).max(1000).optional(),
  lgGoals: z.number().int().min(0).max(1000).optional(),
  /** 그 시즌 A매치 출전 수. */
  caps: z.number().int().min(0).max(200).optional(),
  comps: z.array(SeasonCompSchema).max(10).optional(),
  /** 이 시즌에 경신한 커리어 하이 지표 키(goals/assists/apps/rating/cs). */
  ch: z.array(z.string().min(1).max(12)).max(10).optional(),
  /** T-11-048 시즌 성장 기록. 옛 클라이언트·다시 올린 옛 시즌에는 없다. */
  // 관찰 전용이라 모양이 틀리면 이 값만 버리고 시즌은 받는다(미래 버전·조작된 값이 시즌 업로드를 막지 않게).
  growth: SeasonGrowthSchema.optional().catch(undefined),
});
export type CareerSeasonPayload = z.infer<typeof CareerSeasonPayloadSchema>;

/** 시즌 중 버퍼링되는 선택 로그 한 줄. 자유 텍스트 없이 짧은 코드만 담는다(브리프: "no free text"). */
export const EventLogEntrySchema = z.strictObject({
  /** 종류: 'ev'(이벤트) | 'mkt'(이적시장) | 'mil'(병역) 등. */
  k: z.string().min(1).max(8),
  id: z.string().min(1).max(32),
  c: z.union([z.number().int().min(-1000).max(1000), z.string().max(24)]),
  ok: z.boolean().optional(),
  /** 발생 시점(halves/phase 인덱스). */
  h: z.number().int().min(0).max(1000),
  /**
   * T-10-089 원터치 미니게임으로 가린 선택의 탭 정확도 — 구간 가운데에서 떨어진 정도 ×100(100 이하가 성공).
   * 구간 넓이 조정용 관찰 값이다. 미니게임이 없던 선택·옛 클라이언트는 없다.
   */
  mg: z.number().int().min(0).max(1000).optional(),
});
export type EventLogEntry = z.infer<typeof EventLogEntrySchema>;

/** 선수의 공개 이름(명예의 전당·홈 라이브). 환경설정 '선수 이름 공개'가 켜져 있을 때만 보낸다 — 끄면 null(익명). */
export const PublicNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(PUBLIC_NAME_MAX)
  .regex(PUBLIC_NAME_CHARS, '이름에 쓸 수 없는 문자가 있어요.');

/**
 * 자동 플레이 탐지(관찰용)를 위한 그 시즌의 조작 요약. 입력 내용은 담지 않고 횟수만 센다. 게임에는 영향이 없다 —
 * 운영 도구가 사람답지 않은 흐름(자동화 브라우저, 스크립트가 만든 클릭, 마우스 이동 없는 클릭)을 모아 보는 데만 쓴다.
 */
const signalCount = z.number().int().min(0).max(1_000_000);
const signalMs = z
  .number()
  .int()
  .min(0)
  .max(7 * 86_400_000);
export const PlaySignalsSchema = z.strictObject({
  /** 지난 시즌 업로드(또는 앱 시작)부터 이 시즌이 끝날 때까지 걸린 시간. */
  ms: signalMs,
  /** 사용자가 직접 한 클릭·키·터치(isTrusted). */
  clicks: signalCount,
  keys: signalCount,
  touches: signalCount,
  /** 마우스 이동(포인터 종류가 mouse일 때만). */
  moves: signalCount,
  /** 스크립트가 만든 클릭(isTrusted가 아님). */
  synthetic: signalCount,
  /** 탭이 가려져 있던 시간. */
  hiddenMs: signalMs,
  /** navigator.webdriver — 자동화 도구가 조종하는 브라우저. */
  webdriver: z.boolean(),
  /**
   * T-11-590 앱이 잰 요약. 모달 안 터치와 화면 읽기 프로그램(VoiceOver · TalkBack) 입력은 터치로 잡히지 않아
   * '입력 없이 진행' 판정에서 뺀다. 웹 · 옛 앱은 없다.
   */
  app: z.literal(true).optional(),
  /** T-11-590 앱: 바로 앞 터치 4번 중 하나와 좌표가 똑같은 터치. 오토 클리커는 정해 둔 점만 누른다. */
  same: signalCount.optional(),
});
export type PlaySignals = z.infer<typeof PlaySignalsSchema>;

/** 보상형 광고 자리별 횟수 — c: 후보 잠재력 · 다시 뽑기, p: 잠재력 엿보기, b: 잠재력 강화(앱 rewarded.ts UNITS). */
const AdPlacementCountsSchema = z.strictObject({
  c: signalCount,
  p: signalCount,
  b: signalCount,
  /** T-11-720 시즌 결산 보너스 · 출석 한 번 더. 배포 전 앱은 보내지 않는다. */
  s: signalCount.optional(),
  a: signalCount.optional(),
  /** T-11-733 전성기 연장. 배포 전 앱은 보내지 않는다. */
  e: signalCount.optional(),
  /** T-11-735 명품 경매 새로 받기. 배포 전 앱은 보내지 않는다. */
  u: signalCount.optional(),
});
/**
 * T-11-486a 앱 광고 이용 요약(관찰 전용). 지난 시즌 업로드(또는 앱 설치)부터 이 시즌이 끝날 때까지 이 기기에서 센 값이다.
 * 광고 제거 범위를 나눌지 정하려고 구매 전 보상형 시청 수와 구매자가 광고 없이 받은 보상 수를 본다.
 */
export const AdUsageSchema = z.strictObject({
  /** 업로드할 때 광고 제거를 갖고 있었는지. */
  af: z.boolean(),
  /** 보상형 광고를 끝까지 봐서 받은 보상. */
  rw: AdPlacementCountsSchema,
  /** 광고 제거 구매자가 광고 없이 받은 보상. */
  fr: AdPlacementCountsSchema,
  /** 은퇴 전면광고를 띄운 횟수. */
  it: signalCount,
});
export type AdUsage = z.infer<typeof AdUsageSchema>;

/**
 * T-11-377 POST /v1/careers/:careerId/rename — 선수 이름 변경권 1장으로 내 선수(진행 중 · 은퇴 · 이적시장에서 산 선수)
 * 이름을 바꾼다. 서버에 기록이 아직 없는 진행 중 커리어(첫 시즌 전)는 장수만 빼고 이름은 기기 세이브가 바꾼다.
 */
export const RenameCareerBodySchema = z.strictObject({
  name: PublicNameSchema.max(PLAYER_NAME_MAX),
});
export type RenameCareerBody = z.infer<typeof RenameCareerBodySchema>;
export const RenameCareerResponseSchema = z.strictObject({
  careerId: z.uuid(),
  name: z.string(),
  /** 남은 이름 변경권. */
  rename: z.number().int().min(0),
});
export type RenameCareerResponse = z.infer<typeof RenameCareerResponseSchema>;

export const PutCareerSeasonBodySchema = z.strictObject({
  career: CareerMetaSchema,
  season: CareerSeasonPayloadSchema,
  events: z.array(EventLogEntrySchema).max(300),
  /** T-10-065 진행 중 커리어의 공개 이름(홈 라이브). 없으면(옛 클라이언트) 서버 값을 그대로 둔다. */
  publicName: PublicNameSchema.nullable().optional(),
  /** 자동 플레이 탐지용 조작 요약. 옛 클라이언트·기록을 다시 보낼 때는 없다. */
  // 관찰용 부가 정보라 모양이 틀려도 시즌 기록은 받는다(버리면 기기 큐가 시즌 전체를 버린다).
  signals: PlaySignalsSchema.optional().catch(undefined),
  /** T-11-486a 앱 광고 이용 요약. 웹 · 옛 앱은 없다. signals처럼 모양이 틀려도 시즌은 받는다. */
  ads: AdUsageSchema.optional().catch(undefined),
});
export type PutCareerSeasonBody = z.infer<typeof PutCareerSeasonBodySchema>;

export const CareerUpsertResponseSchema = z.strictObject({
  careerId: z.string().min(1),
  year: z.number().int(),
  status: z.enum(['active', 'retired']),
});
export type CareerUpsertResponse = z.infer<typeof CareerUpsertResponseSchema>;

/** T-10-026 칭호 id(web `game/titles.ts` 레지스트리 키). 서버는 모양만 검사하고 뜻은 웹이 해석한다. */
export const TitleIdSchema = z.string().regex(/^[a-z0-9_]{1,32}$/);

/** T-11-191 도트 선수 꾸미기 코드(항목 글자 + 선택지 번호, 최대 16항목). */
export const LookCodeSchema = z.string().regex(/^(?:[a-z]\d{1,2}){1,16}$/);

/** Only appearance is writable after retirement; extra fields are rejected. */
export const PutRetiredLookBodySchema = z.strictObject({
  look: z.string().max(40).nullable().refine(validAppearance),
});
export const RetiredLookResponseSchema = z.strictObject({
  careerId: z.string().uuid(),
  look: z.string().nullable(),
});
export type RetiredLookResponse = z.infer<typeof RetiredLookResponseSchema>;
export const RetiredLookPolicySchema = RetiredLookResponseSchema.extend({
  remaining: z.union([z.literal(0), z.literal(1)]),
  lockedReason: z.enum(['used', 'transferred']).nullable(),
});
export type RetiredLookPolicy = z.infer<typeof RetiredLookPolicySchema>;

/** season.ts `retire()`가 만드는 `HofEntry` + `legendScore()`에서 뽑아낸 은퇴 요약. */
export const RetirementSummarySchema = z.strictObject({
  retireAge: z.number().int().min(0).max(100),
  peak: z.number().int().min(0).max(200),
  legendScore: z.number().int().min(0).max(100000),
  apps: z.number().int().min(0).max(100000),
  goals: z.number().int().min(0).max(100000),
  assists: z.number().int().min(0).max(100000),
  trophies: z.number().int().min(0).max(10000),
  awards: z.number().int().min(0).max(10000),
  caps: z.number().int().min(0).max(10000),
  ballon: z.number().int().min(0).max(1000),
  lastClub: ShortStringSchema,
  lastClubId: ClubIdSchema.optional(),
  /** T-10-026 은퇴 때의 대표 칭호. 옛 클라이언트는 보내지 않는다. */
  title: TitleIdSchema.nullable().optional(),
});
export type RetirementSummary = z.infer<typeof RetirementSummarySchema>;

/**
 * T-10-076 영구결번 심사 결과. granted: 결번을 받았다(seq = 서버 몇 번째 결번). taken: 자격은 있지만 그 구단의 그
 * 번호(두 번째 구단까지)를 이미 다른 선수가 가졌다 — holder는 가장 큰 기여 구단의 보유자(익명이면 null).
 * anonymous: 자격은 있지만 이름을 공개하지 않아 아직 자리를 잡지 않았다. pending: 서버가 기존 은퇴 기록을
 * 다시 훑는 중이거나 영구결번이 아직 열리지 않아 곧 판정된다.
 */
const RetiredSlotSchema = z.strictObject({
  clubId: z.string().min(1),
  club: z.string(),
  number: z.number().int(),
});
export const RetiredNumberResultSchema = z.discriminatedUnion('kind', [
  RetiredSlotSchema.extend({
    kind: z.literal('granted'),
    seq: z.number().int(),
  }),
  RetiredSlotSchema.extend({
    kind: z.literal('taken'),
    /** Present only after server verification and persistence. */
    wallOfHonor: z.boolean().optional(),
    holder: z.string().nullable(),
  }),
  RetiredSlotSchema.extend({ kind: z.literal('anonymous') }),
  z.strictObject({ kind: z.literal('pending') }),
]);
export type RetiredNumberResult = z.infer<typeof RetiredNumberResultSchema>;

/**
 * T-11-180 결번 자격에 못 미친 이유(retiredNumber가 null일 때). seasons: 점수는 넘겼지만 그 구단 시즌이 모자람(need 시즌
 * 필요). score: 구단 기여 점수가 기준의 pct%(10% 단위). T-11-264 둘 다 시즌 수·점수를 함께 담는다 — 옛 응답(T-11-264
 * 전)은 seasons 사유에 pct가, score 사유에 seasons·need가 없을 수 있어 선택 필드다. 옛 응답엔 통째로 없다.
 */
export const RetiredNumberMissSchema = z
  .strictObject({
    reason: z.enum(['seasons', 'score']),
    club: z.string(),
    seasons: z.number().int().optional(),
    need: z.number().int().optional(),
    pct: z.number().int().optional(),
    close: z.boolean().optional(),
  })
  // 옛 응답 보정. 6 = retired-numbers.ts RN_MIN_SEASONS(기준값 모듈을 값으로 끌어오지 않는다).
  .transform((m) => ({ ...m, seasons: m.seasons ?? 0, need: m.need ?? 6 })) satisfies z.ZodType<
  RnMiss,
  unknown
>;
export type RetiredNumberMiss = RnMiss;

export const RetirementResponseSchema = z.strictObject({
  careerId: z.string().min(1),
  status: z.literal('retired'),
  title: TitleIdSchema.nullable().optional(),
  /** T-10-076 영구결번 심사. 자격이 없으면 null(배포 전 응답엔 없다). */
  retiredNumber: RetiredNumberResultSchema.nullable().optional(),
  retiredNumberMiss: RetiredNumberMissSchema.optional(),
  /**
   * T-11-029 이 커리어가 속한 서비스 시즌(0 = 프리시즌, 휴식기에 올라왔으면 null). 기기가 은퇴 기록(ft_hof)에 남겨
   * '내 선수'를 시즌별로 거른다(배포 전 응답엔 없다).
   */
  serviceSeason: z.number().int().nonnegative().nullable().optional(),
});
export type RetirementResponse = z.infer<typeof RetirementResponseSchema>;

/** careerId 경로 파라미터. 클라이언트가 `crypto.randomUUID()`로 만든다(브리프). */
export const CareerIdParamSchema = z.string().uuid();

/** T-11-266 은퇴 때 익명으로 올라간 내 선수 이름을 나중에 한꺼번에 공개한다(이름은 기기에만 남아 있다). */
export const CAREER_NAMES_MAX = 100;
export const PutCareerNamesBodySchema = z.strictObject({
  items: z
    .array(z.strictObject({ careerId: CareerIdParamSchema, publicName: PublicNameSchema }))
    .min(1)
    .max(CAREER_NAMES_MAX),
});
export type PutCareerNamesBody = z.infer<typeof PutCareerNamesBodySchema>;
/** 실제로 이름이 붙은 수(이미 공개됐거나 운영자가 가린 이름·남의 커리어는 세지 않는다). */
export const PutCareerNamesResponseSchema = z.strictObject({ updated: z.number().int().min(0) });
export type PutCareerNamesResponse = z.infer<typeof PutCareerNamesResponseSchema>;
/** 내가 키운 은퇴 선수 중 서버에 이름이 없는 커리어 id(팔았거나 방출한 선수 포함). 이 기기가 아는 이름과 맞춰 본다. */
export const ANON_CAREER_IDS_MAX = 5000;
export const AnonCareerIdsResponseSchema = z.strictObject({
  ids: z.array(CareerIdParamSchema).max(ANON_CAREER_IDS_MAX),
});
export type AnonCareerIdsResponse = z.infer<typeof AnonCareerIdsResponseSchema>;

/** `/seasons/:year` 경로 파라미터. */
export const CareerYearParamSchema = z.coerce.number().int().min(2000).max(2200);

// ───────── T-10-005 공개 명예의 전당 ─────────

const LegendSeasonSchema = z.strictObject({
  year: z.number().int().min(2000).max(2200),
  age: z.number().int().min(0).max(100),
  club: ShortStringSchema,
  clubId: ClubIdSchema.optional(),
  league: ShortStringSchema,
  apps: z.number().int().min(0).max(1000),
  goals: z.number().int().min(0).max(1000),
  assists: z.number().int().min(0).max(1000),
  cs: z.number().int().min(0).max(1000),
  rating: z.number().min(0).max(10),
  rank: z.union([z.number().int().min(0).max(100), z.string().max(20)]),
  ovr: z.number().int().min(0).max(200),
  honors: z.array(CareerHonorSchema).max(30),
  mil: z.boolean().optional(),
  ch: z.array(z.string().max(16)).max(10).optional(),
});

const YearTextSchema = z.strictObject({
  year: z.number().int().min(2000).max(2200),
  t: z.string().max(80),
});

const StyleCountSchema = z.number().int().min(0).max(STYLE_COUNT_MAX);
/**
 * T-10-077 플레이 성향 — 커리어 내내 유저가 한 선택을 센 값(은퇴 화면 성향 카드). 무엇을 골랐는지 목록은
 * 담지 않고 횟수만 센다(각 카운터의 뜻은 play-style.ts). 이 기능이 나온 뒤의 선택만 세므로 `from`(세기 시작한
 * 나이)부터의 기록이다.
 */
export const PlayStyleSchema = z.strictObject({
  from: z.number().int().min(0).max(100),
  /** 확률 선택들의 성공 확률 합(%, 정수). betWins와 견주면 기대보다 운이 좋았는지 나온다. */
  betOdds: z
    .number()
    .int()
    .min(0)
    .max(STYLE_COUNT_MAX * 100),
  /** 가장 낮은 확률로 성공한 선택(이벤트 id · 성공 확률). */
  best: z
    .strictObject({ id: EventLogEntrySchema.shape.id, p: z.number().min(0).max(1) })
    .optional(),
  ...(Object.fromEntries(STYLE_COUNTERS.map((k) => [k, StyleCountSchema])) as Record<
    StyleCounter,
    typeof StyleCountSchema
  >),
});
export type PlayStyle = z.infer<typeof PlayStyleSchema>;

/**
 * T-11-992 결말 기록. 은퇴 이유 · 큰 부상 · 대표팀 소집 거절을 남긴다. `from`은 세기 시작한 나이다 — 이 기록이 나오기 전에
 * 시작한 커리어는 그 전 일을 모르므로, `from`이 첫 시즌 나이보다 크면 "없었다"고 말할 수 없다.
 */
export const CareerFinishSchema = z.strictObject({
  /** own = 스스로 은퇴, noOffer = 고를 제안이 없었음, age = 정해진 은퇴 나이. */
  why: z.enum(['own', 'noOffer', 'age']),
  from: z.number().int().min(0).max(100),
  /** 경기 중 큰 부상(그해 · 결장 경기 수). */
  inj: z
    .array(
      z.strictObject({
        y: z.number().int().min(2000).max(2200),
        n: z.number().int().min(1).max(99),
      }),
    )
    .max(40),
  /** 대표팀 소집을 거절한 해(가장 최근). */
  refuse: z.number().int().min(2000).max(2200).optional(),
});
export type CareerFinish = z.infer<typeof CareerFinishSchema>;

/**
 * 은퇴 선수 상세(시즌별 기록 · 수상 · 여정)를 다시 그리는 데 필요한 커리어 스냅샷. 선수 이름은 담지
 * 않는다 — 공개 이름은 `publicName`으로 따로 보내고, 공개하지 않으면 서버에 이름이 남지 않는다.
 * 필드 모양은 web `GameState`의 같은 이름 필드와 같다(은퇴 리포트 코드를 그대로 재사용하기 위해).
 */
export const LegendSnapshotSchema = z.strictObject({
  number: z.number().int().min(0).max(99),
  pos: CareerPosSchema,
  dpos: DetailPosSchema.optional(),
  age: z.number().int().min(0).max(100),
  peak: z.number().int().min(0).max(200),
  lastClub: ShortStringSchema,
  lastClubId: ClubIdSchema.optional(),
  career: z.array(LegendSeasonSchema).max(40),
  trophies: z
    .array(YearTextSchema.extend({ club: ShortStringSchema, clubId: ClubIdSchema.optional() }))
    .max(300),
  awards: z.array(YearTextSchema).max(300),
  ballon: z
    .array(
      z.strictObject({
        year: z.number().int().min(2000).max(2200),
        rank: z.number().int().min(1).max(30),
      }),
    )
    .max(40),
  nat: z.strictObject({
    caps: z.number().int().min(0).max(10000),
    /** T-10-086 A매치 통산 골·도움. 옛 스냅샷엔 없다(그땐 출전 수만 남겼다). */
    goals: z.number().int().min(0).max(10000).optional(),
    assists: z.number().int().min(0).max(10000).optional(),
  }),
  storyLog: z
    .array(
      z.strictObject({
        year: z.number().int().min(2000).max(2200),
        key: z.string().max(32),
        name: z.string().max(40),
        ending: z.string().max(80),
      }),
    )
    .max(80),
  miles: z.array(YearTextSchema).max(300),
  /** T-10-026 획득한 칭호(year 0 = 칭호 도입 전 기록). 옛 스냅샷엔 없다. */
  titles: z
    .array(z.strictObject({ id: TitleIdSchema, year: z.number().int().min(0).max(2200) }))
    .max(200)
    .optional(),
  /** T-10-077 플레이 성향. 기능이 나오기 전에 은퇴한 스냅샷엔 없다. */
  style: PlayStyleSchema.optional(),
  /** T-11-733 은퇴 유산(종류 · 등급 1~4). 금액은 남기지 않는다. 고르지 않았거나 기능 전 스냅샷엔 없다. */
  legacy: z
    .strictObject({ k: z.enum(['academy', 'charity', 'club']), t: z.number().int().min(1).max(4) })
    .optional(),
  /** T-11-735 명품 경매 대표 소장품(종류 · 등급 1~4, 높은 등급 순 3개까지). 사지 않았거나 기능 전 스냅샷엔 없다. */
  items: z
    .array(
      z.strictObject({
        k: z.enum(['watch', 'car', 'art', 'trophy', 'wine', 'shirt']),
        g: z.number().int().min(1).max(4),
      }),
    )
    .max(3)
    .optional(),
  /** T-11-992 은퇴할 때 정한 엔딩 id. 엔딩 표가 늘어도 이미 은퇴한 선수의 엔딩이 바뀌지 않게 남긴다. 옛 스냅샷 · 옛 앱엔
   * 없고, 모양이 틀려도 은퇴는 받는다. */
  ending: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9]{1,31}$/)
    .optional()
    .catch(undefined),
  /** T-11-992 결말 기록. 옛 스냅샷 · 옛 앱엔 없고, 모양이 틀려도 은퇴는 받는다. */
  fin: CareerFinishSchema.optional().catch(undefined),
});
export type LegendSnapshot = z.infer<typeof LegendSnapshotSchema>;

/** 은퇴 PUT 본문 = 요약 + (선택) 공개 이름 · 상세 스냅샷. 두 필드가 없는 옛 클라이언트 본문도 그대로 통과한다.
 * 같은 커리어로 다시 PUT하면 공개 이름을 바꿀 수 있다(이름 공개 토글). */
export const PutRetirementBodySchema = RetirementSummarySchema.extend({
  publicName: PublicNameSchema.nullable().optional(),
  snapshot: LegendSnapshotSchema.optional(),
  /** T-10-092 최고 시점 능력치. 옛 클라이언트는 없다 — 모양이 틀려도 은퇴는 받는다. */
  profile: PeakProfileSchema.optional().catch(undefined),
  /** T-11-030 은퇴 때 공개되는 실제 잠재력(스카우트 평가 + 숨은 성장). 관찰 전용 — 옛 클라이언트는 없고, 모양이 틀려도 은퇴는 받는다. */
  potReal: z.number().int().min(0).max(150).optional().catch(undefined),
  /** T-11-191 첫 은퇴 때 보내는 도트 선수 꾸미기(game look.ts lookCode, 예: `s2h5y3`). 옛 클라이언트는 없고, 모양이 틀려도 은퇴는 받는다. */
  look: LookCodeSchema.optional().catch(undefined),
});
export type PutRetirementBody = z.infer<typeof PutRetirementBodySchema>;

/** T-11-297 명예의 전당 선수를 키운 구단주. 프로필 id는 내보내지 않는다. */
export const HofRaiserSchema = z.strictObject({
  nickname: z.string().nullable(),
  teamId: z.string().nullable(),
  teamName: z.string().nullable(),
});
export type HofRaiser = z.infer<typeof HofRaiserSchema>;

/** `GET /v1/hof` 목록 한 줄. `name`이 null이면 익명(유저가 이름 공개를 끔). */
export const PublicHofEntrySchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().nullable(),
  pos: CareerPosSchema,
  /** T-10-091 세부 포지션. 프리시즌 선수·옛 기록은 null(배포 전 엣지 캐시 응답엔 없다). */
  dpos: DetailPosSchema.nullable().optional(),
  /** T-10-096 국적 코드. 대한민국·옛 기록은 null(배포 전 엣지 캐시 응답엔 없다). */
  nation: z.string().nullable().optional(),
  number: z.number().int().nullable(),
  retireAge: z.number().int(),
  peak: z.number().int(),
  /** 은퇴 때 저장한 잠재력. 옛 기록·옛 서버 응답에는 없다. 진행 중 커리어에는 공개하지 않는다. */
  potReal: z.number().int().min(0).max(150).nullable().optional(),
  legendScore: z.number().int(),
  apps: z.number().int(),
  goals: z.number().int(),
  assists: z.number().int(),
  trophies: z.number().int(),
  awards: z.number().int(),
  caps: z.number().int(),
  ballon: z.number().int(),
  lastClub: z.string(),
  /** T-10-066 마지막 소속 클럽 id. 옛 기록·옛 클라이언트 은퇴는 null(배포 전 엣지 캐시 응답엔 없다). */
  lastClubId: z.string().nullable().optional(),
  /** T-11-191 도트 선수 꾸미기 코드(없으면 커리어 ID로 정한 기본 모습). 배포 전 엣지 캐시 응답엔 없다. */
  look: z.string().nullable().optional(),
  retiredAt: z.string(),
  hasDetail: z.boolean(),
  /** T-10-026 대표 칭호 id(없으면 null). */
  title: z.string().nullable(),
  wallOfHonor: z.boolean().optional(),
  /** T-10-076 이 선수가 가진 영구결번(없으면 null, 배포 전 엣지 캐시 응답엔 없다). */
  retiredNumber: RetiredSlotSchema.extend({ seq: z.number().int() }).nullable().optional(),
  /** T-10-100 은퇴 가치(만 원). 아직 소급하지 못한 옛 기록은 null(배포 전 엣지 캐시 응답엔 없다). */
  value: z.number().int().nullable().optional(),
  /**
   * T-11-029 이 선수가 속한 서비스 시즌(careers.service_season — 처음 올라온 시각의 시즌, 0 = 프리시즌, 시즌 사이
   * 휴식기에 올라왔으면 null). 배포 전 엣지 캐시 응답엔 없다.
   */
  season: z.number().int().nonnegative().nullable().optional(),
  /** T-10-101 이름 검색 결과에만: 고른 순위 유형·시즌에서의 실제 순위(1부터). */
  rank: z.number().int().min(1).optional(),
  /**
   * T-11-297 이 선수를 키운 구단주(커리어를 올린 프로필 — 카드가 팔려도 바뀌지 않는다). 닉네임은 팀 프로필·업적 랭킹에
   * 보이는 공개 닉네임, team은 그 구단주의 가장 최근 팀(구단주 프로필은 팀 id로 연다). 선수가 익명이면 구단주도 null,
   * 닉네임·팀이 둘 다 없어도 null. 배포 전 엣지 캐시 응답엔 없다.
   */
  raiser: HofRaiserSchema.nullable().optional(),
  /** T-11-297 은퇴 때 남긴 최고 시점의 대표 능력치 6개(상세 응답에만). 이 기능 전에 은퇴한 옛 기록은 null. */
  attrs: PeakProfileSchema.shape.attrs.nullable().optional(),
});
export type PublicHofEntry = z.infer<typeof PublicHofEntrySchema>;

/** `total`은 공개 명예의 전당 전체 인원(페이지 수 계산용). */
export const HofListResponseSchema = z.strictObject({
  entries: z.array(PublicHofEntrySchema),
  total: z.number().int().min(0),
});
export type HofListResponse = z.infer<typeof HofListResponseSchema>;

/** T-11-723 `GET /v1/hof/daily` 오늘의 랭킹. entries는 순위 순(1위부터), winners는 어제 굳힌 1 · 2 · 3위. */
const DailyRankDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const DailyRankResponseSchema = z.strictObject({
  /** 오늘(한국 날짜)과 순위가 굳는 시각(다음 자정). */
  day: DailyRankDaySchema,
  resetAt: z.iso.datetime(),
  entries: z.array(PublicHofEntrySchema),
  /** 어제 결과. 아직 굳히지 않았거나 오른 선수가 없으면 null. */
  yesterday: z
    .strictObject({
      day: DailyRankDaySchema,
      winners: z.array(
        z.strictObject({ rank: z.number().int().min(1).max(3), entry: PublicHofEntrySchema }),
      ),
    })
    .nullable(),
});
export type DailyRankResponse = z.infer<typeof DailyRankResponseSchema>;

export const HofDetailResponseSchema = z.strictObject({
  entry: PublicHofEntrySchema,
  snapshot: LegendSnapshotSchema.nullable(),
});
export type HofDetailResponse = z.infer<typeof HofDetailResponseSchema>;

/** T-10-013 `GET /v1/careers/mine`. 이 계정(프로필)의 은퇴 선수. `linked`가 false면 익명 프로필이라
 * 웹은 기기 기록(ft_hof)을 그대로 보여 준다. 이름은 서버에 없으므로(공개를 고른 경우만) 같은 기기의 기록이 채운다. */
export const MyCareersResponseSchema = z.strictObject({
  linked: z.boolean(),
  entries: z.array(PublicHofEntrySchema),
});
export type MyCareersResponse = z.infer<typeof MyCareersResponseSchema>;

/** T-11-889 `GET /v1/careers/mine?active=1`. 이 프로필의 진행 중 커리어 중 가장 최근에 시즌을 올린 하나(최근
 * `MY_ACTIVE_CAREER_DAYS`일 안). 로그인 직후 기기에 세이브가 없을 때 '진행은 기기에 저장돼요' 안내를 띄울지 판정하는
 * 데만 쓴다. 이름 · 세이브는 서버에 없다. 옛 클라이언트의 엄격한 응답 스키마를 건드리지 않게 쿼리로만 고른다. */
export const MY_ACTIVE_CAREER_DAYS = 14;
export const MyActiveCareerResponseSchema = z.strictObject({
  active: z.strictObject({ careerId: z.uuid(), updatedAt: z.string() }).nullable(),
});
export type MyActiveCareerResponse = z.infer<typeof MyActiveCareerResponseSchema>;

export const HofListQuerySchema = z.coerce.number().int().min(1).max(100).default(50);
/** `GET /v1/hof?sort=` 명예의 전당 순위 유형. score(레전드 점수) 말고는 그 기록이 0인 선수는 빠진다.
 * ga = 공격포인트(골 + 도움), value = 은퇴 가치(T-10-100). */
export const HofSortSchema = z
  .enum([
    'score',
    'value',
    'goals',
    'assists',
    'ga',
    'apps',
    'trophies',
    'awards',
    'ballon',
    'caps',
    'peak',
  ])
  .default('score');
export type HofSort = z.infer<typeof HofSortSchema>;
/** `GET /v1/hof?page=` 1부터 시작하는 페이지 번호(한 페이지 = limit명). */
export const HofPageQuerySchema = z.coerce.number().int().min(1).max(10000).default(1);
/** T-10-101 `GET /v1/hof?q=` 공개 이름 검색(부분 일치). 비었으면 검색하지 않는다. */
export const HofSearchQuerySchema = z
  .string()
  .trim()
  .max(20)
  .optional()
  .transform((v) => v || undefined);
/**
 * T-10-090 `GET /v1/hof?season=` 서비스 시즌 순위(service-seasons.ts의 id → 그 시즌). 없으면 전체 명예의 전당.
 * T-11-029 season=0은 프리시즌(개막 전에 처음 올라온 선수 — 개막 뒤에 은퇴해도 포함).
 */
export const HofSeasonQuerySchema = z.coerce
  .number()
  .int()
  .refine((id) => seasonById(id) !== undefined, '시즌을 찾을 수 없어요.')
  .transform((id) => seasonById(id)!)
  .optional();
/**
 * T-11-029 `?season=` 시즌 id(0 = 프리시즌, 그 밖엔 service-seasons.ts의 id). 없으면 서버가 지금 시즌을 쓴다
 * (displaySeasonAt — 개막 전이면 프리시즌, 휴식기면 마지막 시즌).
 */
export const SeasonPickQuerySchema = z.coerce
  .number()
  .int()
  .refine((id) => seasonById(id) !== undefined, '시즌을 찾을 수 없어요.')
  .optional();
/** T-11-018 `GET /v1/hof?pos=` 그 포지션 선수만(포지션별 순위). 없으면 모든 포지션. */
export const HofPosQuerySchema = CareerPosSchema.optional();
export const HofDetailPosQuerySchema = z.enum(DETAIL_POSITIONS).optional();

// ───────── T-10-027 서버 최초 기록 ─────────

export const ServerFirstCatSchema = z.enum(['total', 'season', 'honor']);
export type ServerFirstCat = z.infer<typeof ServerFirstCatSchema>;

/** 기록을 가진 커리어. 이름은 명예의 전당에 이름 공개를 고른 경우만. */
const FirstHolderSchema = z.strictObject({
  careerId: z.string().min(1),
  name: z.string().nullable(),
  pos: CareerPosSchema,
  number: z.number().int().nullable(),
});

/** 기록 하나. 아직 아무도 못 채웠으면 achievedAt·holder가 null. */
export const ServerFirstSchema = z.strictObject({
  id: z.string().min(1).max(32),
  cat: ServerFirstCatSchema,
  label: z.string().max(80),
  achievedAt: z.string().nullable(),
  holder: FirstHolderSchema.nullable(),
});
export type ServerFirst = z.infer<typeof ServerFirstSchema>;

/** T-10-056 서버 기록(깨질 수 있는 최고 기록). 아직 아무도 없으면 value·achievedAt·holder가 null. */
export const ServerRecordSchema = z.strictObject({
  id: z.string().min(1).max(32),
  label: z.string().max(80),
  unit: z.string().max(16),
  value: z.number().int().nullable(),
  achievedAt: z.string().nullable(),
  holder: FirstHolderSchema.nullable(),
});
export type ServerRecord = z.infer<typeof ServerRecordSchema>;

/**
 * `GET /v1/firsts?season=`. items는 규칙 순서 그대로(미달성 포함 — 달성 개수는 holder로 센다). 끝없는 단계는 달성된
 * 단계와 그 위 다음 목표 하나까지만 담는다(T-10-056). records는 서버 기록.
 * T-11-029 기록은 시즌마다 따로 겨룬다 — season은 이 목록의 시즌(0 = 프리시즌).
 */
export const FirstsResponseSchema = z.strictObject({
  season: z.number().int().nonnegative(),
  items: z.array(ServerFirstSchema),
  records: z.array(ServerRecordSchema),
});
export type FirstsResponse = z.infer<typeof FirstsResponseSchema>;

/**
 * T-10-076 `GET /v1/retired-numbers?season=` 한 시즌의 영구결번(결번 순). 이름은 공개를 고른 경우에만.
 * T-11-029 결번은 시즌마다 따로다 — season은 이 목록의 시즌(0 = 프리시즌).
 */
const RetiredNumberItemSchema = RetiredSlotSchema.extend({
  seq: z.number().int(),
  grantedAt: z.string(),
  careerId: z.string(),
  name: z.string().nullable(),
  pos: CareerPosSchema,
  dpos: DetailPosSchema.nullish(),
});
/** T-11-121 명예의 벽 한 명 — 칭호를 받을 뻔한 구단·번호(clubId·club·number)와 받은 때. 이름은 공개한 경우에만. */
const WallOfHonorItemSchema = RetiredNumberItemSchema.omit({ seq: true });
export type WallOfHonorItem = z.infer<typeof WallOfHonorItemSchema>;
export const RetiredNumbersResponseSchema = z.strictObject({
  season: z.number().int().nonnegative(),
  items: z.array(RetiredNumberItemSchema),
  /** T-11-101 최신순 페이지(`?before=`)일 때만 — 다음 페이지의 before(더 없으면 null). */
  next: z.number().int().nullable().optional(),
  /** T-11-234 구단(`?club=`)일 때만 — 그 구단 명예의 벽(T-11-235 최근에 오른 선수 먼저, 상한 1000). 시즌 요약은 상한이 있어 구단 몫이 잘린다. */
  wall: z.array(WallOfHonorItemSchema).optional(),
});
export type RetiredNumbersResponse = z.infer<typeof RetiredNumbersResponseSchema>;

/** T-11-101 `GET /v1/retired-numbers?club=` 한 구단의 결번만 — 결번은 게임에 있는 구단에만 있다(캐시 키를 마음대로 늘리지 못하게). */
export const RetiredClubQuerySchema = ClubIdSchema.refine(
  isDefaultClubId,
  '게임에 없는 구단이에요.',
).optional();
/** T-11-101 `GET /v1/retired-numbers?before=` 최신순 페이지 — 이 순번보다 앞선 결번부터. 첫 페이지는 0. */
export const RetiredBeforeQuerySchema = z.coerce.number().int().nonnegative().optional();
/** T-11-101 최신순 한 페이지의 결번 수. */
export const RETIRED_PAGE = 24;

/**
 * T-11-101 `GET /v1/retired-numbers/summary?season=` 벽 첫 화면 — 구단별 결번 수와 최근 결번 몇 개.
 * 결번 타일은 구단을 고르거나(`?club=`) 최신순 페이지(`?before=`)를 열 때 받는다.
 */
export const RetiredNumbersSummarySchema = z.strictObject({
  season: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  /** 결번이 있는 구단 — 많은 구단 먼저, 같으면 먼저 결번을 낸 구단 먼저. */
  clubs: z.array(
    z.strictObject({
      clubId: z.string().min(1),
      club: z.string(),
      count: z.number().int().positive(),
    }),
  ),
  recent: z.array(RetiredNumberItemSchema),
  /**
   * T-11-121 그 시즌 명예의 벽 — 결번 자격을 채웠지만 후보 구단의 번호가 모두 먼저 결번돼 칭호로 남은 선수.
   * T-11-234 최근에 오른 선수 먼저, 상한까지만(전체 수는 wallTotal). 구단 화면은 구단 응답의 wall을 쓴다. 이 필드 전의 캐시 응답에는 없다.
   */
  wall: z.array(WallOfHonorItemSchema).optional(),
  /** T-11-234 그 시즌 명예의 벽 전체 수(wall은 상한까지만 싣는다). */
  wallTotal: z.number().int().nonnegative().optional(),
});
export type RetiredNumbersSummary = z.infer<typeof RetiredNumbersSummarySchema>;

/** T-10-076 `GET /v1/careers/:careerId/retired-number` 내 선수의 결번 심사 결과(소급으로 받은 결번·이미 찬 자리 포함). */
export const RetiredNumberCheckResponseSchema = z.strictObject({
  title: TitleIdSchema.nullable().optional(),
  retiredNumber: RetiredNumberResultSchema.nullable(),
  retiredNumberMiss: RetiredNumberMissSchema.optional(),
});
export type RetiredNumberCheckResponse = z.infer<typeof RetiredNumberCheckResponseSchema>;

/** Read-only guidance from uploaded seasons; never reserves or grants a number. */
export const RetiredNumberProgressSchema = z.strictObject({
  season: z.number().int().nonnegative(),
  number: z.number().int().min(1).max(99),
  minSeasons: z.number().int().positive(),
  recordedSeasons: z.number().int().nonnegative(),
  clubs: z.array(
    z.strictObject({
      clubId: z.string(),
      club: z.string(),
      seasons: z.number().int().nonnegative(),
      progress: z.number().int().min(0).max(100),
      eligible: z.boolean(),
      candidate: z.boolean(),
      availability: z.enum(['open', 'taken', 'unknown']),
      /** T-11-429 지금은 기준을 넘지만 이 구단을 떠나면 기준 아래로 내려간다. 그 전 응답엔 없다. */
      leaveRisk: z.boolean().optional(),
    }),
  ),
});
export type RetiredNumberProgress = z.infer<typeof RetiredNumberProgressSchema>;
export const RetiredNumberPreviewQuerySchema = z.coerce.number().int().min(1).max(99);
