import { memo } from 'react';
import type { AvatarSpec } from '@offside/game/avatar';
import type { AvatarCrop } from '@offside/game/avatar-image';
import { ImageAvatar } from './ImageAvatar';

/** Existing call sites keep their dimensions and appearance contract; artwork is PNG. */
export const PixelAvatar = memo(function PixelAvatar({
  spec,
  width,
  portrait = false,
  rim,
}: {
  spec: AvatarSpec;
  width: number;
  portrait?: AvatarCrop;
  /** 어두운 카드에서 그림 둘레에 두르는 밝은 테두리 색. */
  rim?: string | undefined;
}) {
  return <ImageAvatar {...{ spec, width, portrait, rim }} />;
});
