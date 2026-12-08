import type { Translation } from '../core';
import type { LostSaveMsgs } from '../ko/lostSave';

export const lostSave: Translation<LostSaveMsgs> = {
  title: '這台裝置上沒有進行中的球員',
  other: '如果是在其他裝置上培養，可以在那台裝置上繼續。',
  lostWeb: '如果是在這台裝置上培養的球員，進度存在裝置上而不是伺服器，清除瀏覽器資料後就無法復原。',
  lostApp:
    '如果是在這台裝置上培養的球員，進度存在裝置上而不是伺服器，刪除 App 或清除 App 資料後就無法復原。',
  retired: '已退役球員的紀錄仍保留在帳號中。',
  tip: '下次可以在設定的「進行中生涯備份」中，把進行中的球員存成備份碼。',
  backup: '查看備份方法',
  ok: '確定',
};
