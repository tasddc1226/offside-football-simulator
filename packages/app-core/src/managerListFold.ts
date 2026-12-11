// T-11-914 감독 화면 '내 감독' 칸 접기(건의 vox_7dbb). 접힘 상태는 기기에만 둔다(웹 localStorage · 앱 기기 저장소, 같은 키).
import { loadKey, saveKey } from '@offside/game/storage';

export const MANAGER_LIST_FOLD_KEY = 'ft_mgr_list_folded';

/** 접어 둔 적이 있으면 true. 기본은 펼침. */
export const managerListFolded = (): boolean => loadKey<boolean>(MANAGER_LIST_FOLD_KEY) === true;

export function setManagerListFolded(folded: boolean): void {
  saveKey(MANAGER_LIST_FOLD_KEY, folded);
}
