// T-11-889 로그인 직후, 서버엔 최근 진행 중 커리어가 있는데 이 기기에 진행 중 세이브가 없으면 '진행은 기기에 저장돼요'
// 안내를 그 커리어마다 한 번 띄운다. 브라우저 데이터가 지워진 뒤 다시 로그인한 유저가 선수가 사라진 이유를 알게 한다
// (건의함 12-07: 시즌 업로드 4번 → 새 로그인 세션 → 새 커리어). 웹은 지연 청크로 불러온다.
import type { GameState } from '@offside/game/types';
import { loadKey, saveKey } from '@offside/game/storage';
import type { MyActiveCareerResponse } from '@offside/contracts';
import { cachedGet, type ApiResult } from './api/transport.js';
import { lostSaveText as L } from './i18n/ko/lostSave.js';
import type { SheetController } from './sheet-controller.js';

const SHOWN_KEY = 'ft_lost_save_notice';

/** 이 기기에 이어 할 세이브가 없는지 — 없을 때만 서버에 묻는다. */
export const noLocalCareer = (G: GameState | null | undefined): boolean => !G || !!G.retired;

/** 안내할 커리어 id(없으면 null). 세이브가 있거나, 이미 안내했거나, 이 기기의 은퇴 선수 자신이면 null. */
export async function lostCareerId(
  G: GameState | null | undefined,
  fetchActive: () => Promise<ApiResult<MyActiveCareerResponse>> = () =>
    cachedGet<MyActiveCareerResponse>('/v1/careers/mine?active=1', 60_000),
): Promise<string | null> {
  if (!noLocalCareer(G)) return null;
  const r = await fetchActive();
  const id = r.ok ? r.data.active?.careerId : undefined;
  if (!id || id === G?.cid || loadKey<string>(SHOWN_KEY) === id) return null;
  return id;
}

/** 안내 본문. 여러 기기를 쓰는 유저도 받으니 '다른 기기면 거기서 이어가요'와 '이 기기였다면 되살릴 수 없어요'를 함께 쓴다. */
export const lostSaveBody = (platform: 'web' | 'app'): string =>
  [L.other, platform === 'app' ? L.lostApp : L.lostWeb, L.retired, L.tip].join(' ');

/** 안내가 필요하면 시트를 띄우고 true. openBackup은 설정의 백업 카드로 가는 화면 동작. */
export async function showLostSaveNotice(
  G: GameState | null | undefined,
  sheet: Pick<SheetController, 'showSheet' | 'closeSheet'>,
  openBackup: () => void,
  platform: 'web' | 'app',
  fetchActive?: () => Promise<ApiResult<MyActiveCareerResponse>>,
): Promise<boolean> {
  const id = await lostCareerId(G, fetchActive);
  if (!id) return false;
  saveKey(SHOWN_KEY, id);
  sheet.showSheet(
    { kind: 'notice', eyebrow: 'Save', title: L.title, text: lostSaveBody(platform) },
    [
      {
        label: L.backup,
        cls: 'btn-primary',
        fn: () => {
          sheet.closeSheet();
          openBackup();
        },
      },
      { label: L.ok, fn: () => sheet.closeSheet() },
    ],
  );
  return true;
}
