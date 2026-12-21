import { loadKey, saveKey } from '@offside/game/storage';
import { profileKey } from './retireExperiment.js';
import { shareText as L } from './i18n/ko/share.js';
import { qrData } from './shareQrData.js';
import type { ShareCardKind } from './shareActions.js';

export function qrRows(kind: ShareCardKind, from: 'web' | 'app') {
  return qrData[kind][from].map((hex) => Number.parseInt(hex, 16).toString(2).padStart(49, '0'));
}
export function qrPath(kind: ShareCardKind) {
  return qrRows(kind, 'app')
    .map((row, y) =>
      Array.from(
        row.matchAll(/1+/g),
        (r) => `M${r.index} ${y}h${r[0].length}v1h-${r[0].length}z`,
      ).join(''),
    )
    .join('');
}
// Only compare personal rankings seen on this device. Never send account keys to analytics.
export function rankRecord(profile: { id: string } | null | undefined | 'error', rank: number) {
  if (!profile || profile === 'error' || rank < 1) return false;
  const key = 'ft_share_rank_' + profileKey(profile.id);
  const prior = loadKey<number>(key);
  if (!Number.isInteger(prior) || prior === null || prior <= 0) {
    saveKey(key, rank);
    return false;
  }
  if (rank >= prior) return false;
  saveKey(key, rank);
  return true;
}
export function rankCaption(count: number, improved: boolean) {
  const target = [100, 50, 30, 20, 10, 5, 1].find((n) => count >= n);
  return [improved ? L.smrankUp : '', target ? target + ' · ' + L.smmark : '']
    .filter(Boolean)
    .join('  /  ');
}
