import { z } from 'zod';
import { COMMENT_NICKNAME_MAX } from './board-limits.js';
import { PUBLIC_NAME_CHARS } from './content-filter.js';
import { IsoUtcSchema } from './primitives.js';

/** 02 `ProfileSettings`. */
export const ProfileSettingsSchema = z.strictObject({
  reducedMotion: z.enum(['SYSTEM', 'ON', 'OFF']),
  textScale: z.union([z.literal(100), z.literal(125), z.literal(150)]),
  theme: z.enum(['SYSTEM', 'LIGHT', 'DARK']),
  defaultSimulationMode: z.enum(['FAST', 'CHAPTER']),
});

export type ProfileSettings = z.infer<typeof ProfileSettingsSchema>;

/**
 * API-PRO-001. 클라이언트에 노출되는 필드만(02 `LocalProfile` 전체가 아니다). `googleEmailMasked`는
 * `.default(null)`로 옵셔널 호환이다 — 이 필드가 없는 옛 응답·테스트 스텁도 그대로 파싱된다.
 */
export const ProfileSchema = z.strictObject({
  id: z.string().min(1),
  settings: ProfileSettingsSchema,
  linked: z.strictObject({ google: z.boolean(), toss: z.boolean(), apple: z.boolean() }),
  recoveryCodeIssuedAt: IsoUtcSchema.nullable(),
  createdAt: IsoUtcSchema,
  googleEmailMasked: z.string().nullable().default(null),
  /** T-10-028 댓글 닉네임(구글 로그인한 프로필만). 옛 응답엔 없다. */
  nickname: z.string().nullable().default(null),
  avatarId: z.uuid().nullable().optional(),
  /**
   * T-11-847 클럽 멤버십 혜택이 끝나는 시각(모든 구독 중 가장 늦은 끝). 구독한 적이 없으면 null. 구단주(구글 · 애플 연결)의
   * GET /v1/profile에만 싣는다. 앱은 이 값으로 다른 스토어 · 웹 결제 멤버십의 광고 제거를 켠다. 옛 응답 · 다른 프로필 응답엔 없다.
   */
  memberUntil: z.string().nullable().optional(),
  /**
   * T-11-849 이 구단주 계정에 묶인 광고 제거(비소모성)가 있나(환불되면 false). 구단주의 GET /v1/profile에만 싣는다. 앱은 이 값으로
   * 다른 스토어(iPhone ↔ Android)에서 산 광고 제거도 켠다.
   */
  adFree: z.boolean().optional(),
});

export type Profile = z.infer<typeof ProfileSchema>;

/** T-10-028 댓글 닉네임: 2~12자, 제어 문자·꺾쇠 없이, 보이는 글자가 있어야 한다(T-11-462). */
export const NicknameSchema = z
  .string()
  .trim()
  .min(2)
  .max(COMMENT_NICKNAME_MAX)
  .regex(PUBLIC_NAME_CHARS, '닉네임에 쓸 수 없는 문자가 있어요.');
export const PutNicknameBodySchema = z.strictObject({ nickname: NicknameSchema });
export type PutNicknameBody = z.infer<typeof PutNicknameBodySchema>;

/** API-PRO-002. */
export const PatchProfileSettingsBodySchema = ProfileSettingsSchema.partial();
export type PatchProfileSettingsBody = z.infer<typeof PatchProfileSettingsBodySchema>;

/** Cropped raster thumbnail only; null restores the initial avatar. */
export const PutAvatarBodySchema = z.strictObject({
  image: z
    .string()
    .max(16_384)
    .regex(/^data:image\/(png|webp);base64,[A-Za-z0-9+/]+={0,2}$/)
    .nullable(),
});
