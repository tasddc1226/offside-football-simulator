// Compare computed fingerprints with existing store builds; never override runtimeVersion.
// T-11-600 1.1.6 added @shopify/react-native-skia (lounge field). The fingerprint also hashes app.config.js and
// plugins/withAdMediation.js (comments included), so changing them needs a new store build.
// T-11-563 1.1.7 added the Meta app events module (Android native).
// T-11-698 1.1.8 added expo-tracking-transparency (iOS ATT). T-11-738 1.1.10 added expo-audio (result sounds). 1.1.7 moved to the legacy lane (prepare-ota-legacy.mjs).
// T-11-750 Android 1.1.11 added the Reanimated ANR pnpm patch (Android first).
// T-11-974 iOS 1.1.12 (T-11-962 Xcode 27 image and UIKit scene lifecycle, Reanimated patch included) became current on
// 2026-12-17. iOS 1.1.10 moved to the 1.1.10 lane (prepare-ota-legacy.mjs).
// T-11-993 iOS 1.1.13 (build 43; its fingerprint also differs from 1.1.12) became current on 2026-12-26. iOS 1.1.12 moved to
// the 1.1.12 lane. Build 43 was built from PR #1460's branch commit ccb7aa48; `source` is that PR's squash on main, which
// differs from it only in docs/tracking/board.md, because the deploy checkout cannot fetch the branch commit.
// T-11-1002 Android 1.1.13 (build 36) has been at 100% on Google Play since 2026-12-20. Android 1.1.11 and 1.1.12 moved to
// their own lanes. Build 36 was built from PR #1436's branch commit d56c5150; every native input there equals `source`.
// 1.1.2 and 1.1.3 OTA ended in T-11-559, 1.1.4 to 1.1.6 in T-11-719.
// Change each platform only after its store release is available. While a newer binary is in review,
// the disposable OTA checkout restores this exact native snapshot and keeps the latest JavaScript.
export const STORE_BUILDS = Object.freeze({
  ios: {
    version: '1.1.13',
    source: '3114eb4b1aadfa60b24b41fd4ba1462111c6aceb',
    runtime: 'af50e524b712f59ff819dbc6ca37aad61dd6e0bb', // iOS build 43; public since 2026-12-26
  },
  android: {
    version: '1.1.13',
    source: '3114eb4b1aadfa60b24b41fd4ba1462111c6aceb',
    runtime: '1275359ebcc283b63135d81337b372a4f76f0e99', // Android build 36; 100% since 2026-12-20
  },
});
export const STORE_RUNTIMES = Object.freeze(
  Object.fromEntries(
    Object.entries(STORE_BUILDS).map(([platform, build]) => [platform, build.runtime]),
  ),
);
export function assertStoreRuntime(platform, fingerprint) {
  if (!STORE_RUNTIMES[platform] || STORE_RUNTIMES[platform] !== fingerprint)
    throw new Error(
      `${platform}: computed native fingerprint differs from the reviewed ${STORE_BUILDS[platform]?.version ?? 'unknown'} store build; do not publish (${fingerprint})`,
    );
}
if (process.argv[1]?.endsWith('/ota-store-runtime.mjs')) {
  assertStoreRuntime(process.argv[2], process.argv[3]);
  console.log(
    `${process.argv[2]}: computed fingerprint matches the reviewed ${STORE_BUILDS[process.argv[2]].version} store runtime`,
  );
}
