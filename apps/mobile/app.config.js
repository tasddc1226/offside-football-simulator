const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = ({ config }) => {
  const iosFile = process.env.OFFSIDE_FIREBASE_IOS_FILE;
  const androidFile = process.env.OFFSIDE_FIREBASE_ANDROID_FILE;
  const environment = process.env.OFFSIDE_ANALYTICS_ENVIRONMENT;
  const requested = process.env.OFFSIDE_NATIVE_ANALYTICS_ENABLED === 'true';
  if (requested && !['test', 'production'].includes(environment)) {
    throw new Error('Native analytics requires OFFSIDE_ANALYTICS_ENVIRONMENT=test|production');
  }
  for (const file of [iosFile, androidFile].filter(Boolean)) {
    if (!fs.existsSync(path.resolve(__dirname, file))) {
      throw new Error('The configured Firebase client configuration file does not exist');
    }
  }
  if (requested && !iosFile && !androidFile) {
    throw new Error('Native analytics requires a registered Firebase platform configuration');
  }
  // The analytics SDK plugins are always applied; @react-native-firebase/app needs a genuine client configuration.
  const plugins = [
    ...(config.plugins ?? []),
    ['@react-native-firebase/analytics', { ios: { withoutAdIdSupport: true } }],
    './plugins/withAndroidOptimization',
    './plugins/withPlayGames',
    // T-11-453 AdMob 미디에이션 어댑터(1.1.4부터, 네이티브라 스토어 빌드가 필요하다).
    './plugins/withAdMediation',
    [
      'expo-build-properties',
      {
        android: {
          // Play evaluates native DEX, so Metro's JavaScript minification is insufficient.
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
        },
        // T-11-962 iOS 27 SDK (Xcode 27 image) builds launch only with the UIKit scene life cycle; removes the iPhone Duo inner-display letterbox (1.1.12+).
        ios: { useFrameworks: 'dynamic', enableSceneSupport: true },
      },
    ],
  ];
  if (iosFile || androidFile) plugins.push('@react-native-firebase/app');
  plugins.push((nativeConfig) =>
    withAndroidManifest(nativeConfig, (mod) => {
      const { manifest } = mod.modResults;
      const app = manifest.application[0];
      const key = 'firebase_analytics_collection_deactivated';
      // @react-native-firebase/analytics 라이브러리 매니페스트도 같은 키를 firebase.json 값으로 넣는다. 앱 값이 이기게 한다.
      manifest.$['xmlns:tools'] ??= 'http://schemas.android.com/tools';
      app['meta-data'] = (app['meta-data'] ?? []).filter((item) => item.$['android:name'] !== key);
      app['meta-data'].push({
        $: {
          'android:name': key,
          'android:value': String(!requested || !androidFile),
          'tools:replace': 'android:value',
        },
      });
      return mod;
    }),
  );
  return {
    ...config,
    ios: {
      ...config.ios,
      ...(iosFile ? { googleServicesFile: iosFile } : {}),
      infoPlist: {
        ...config.ios?.infoPlist,
        FIREBASE_ANALYTICS_COLLECTION_DEACTIVATED: !requested || !iosFile,
      },
    },
    android: {
      ...config.android,
      // AD_ID 권한은 광고 SDK(AppLovin MAX·어댑터)가 쓰므로 막지 않는다. GA4의 광고 ID 미수집은 firebase.json이 맡는다.
      ...(androidFile ? { googleServicesFile: androidFile } : {}),
    },
    plugins,
    extra: {
      ...config.extra,
      nativeAnalytics: {
        enabled: requested,
        environment: environment ?? 'disabled',
        ios: !!iosFile,
        android: !!androidFile,
      },
    },
  };
};
