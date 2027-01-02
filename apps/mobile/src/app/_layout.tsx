import '../platform/setup';
import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  BarlowCondensed_400Regular,
  BarlowCondensed_500Medium,
  BarlowCondensed_600SemiBold,
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold,
} from '@expo-google-fonts/barlow-condensed';
import { boot } from '../game/boot';
import { startAppLinks } from '../platform/appLink';
import { startAuthReturns } from '../platform/auth';
import { openAppLink } from '../platform/inbox';
import { startPush } from '../platform/push';
import { syncAdFree } from '../platform/adFree';
import { startTracking } from '../analytics';
import { recoverIapItems } from '../platform/iapItems';
import { recoverSeasonPass } from '../platform/seasonPass';
import { recoverStarterPack } from '../platform/starterPack';
import { recoverMembership } from '../platform/membership';
import { useColors, useIsDark } from '../theme/useColors';
import { useSnapshot } from 'valtio';
import { prefs } from '../store';
import { ground } from '../ui/ground';
import { RevealEdgeHost } from '../components/RevealFx';
import { PushPicker } from '../components/PushPicker';
import { countTouch } from '../platform/playSignals';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const c = useColors();
  const dark = useIsDark();
  // 머리가 잔디색인 화면은 라이트에서도 상태 막대 글자가 희다(T-11-1016).
  const onPitch = useSnapshot(ground).n > 0;
  // T-11-102 언어를 바꾸면 화면 전체를 다시 그린다(문구는 그릴 때 읽는다).
  const { lang } = useSnapshot(prefs);
  const [fonts] = useFonts({
    BarlowCondensed_400Regular,
    BarlowCondensed_500Medium,
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
    BarlowCondensed_800ExtraBold,
  });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void boot().finally(() => setReady(true));
  }, []);
  const show = ready && fonts;
  useEffect(() => {
    if (!show) return;
    // T-11-740 iOS 추적 허용 창은 첫 화면이 뜨면 바로 묻는다(광고 · 다른 권한 창보다 먼저).
    void startTracking();
    startPush();
    startAppLinks(openAppLink);
    startAuthReturns();
    void syncAdFree();
    void recoverIapItems();
    void recoverSeasonPass();
    void recoverStarterPack();
    void recoverMembership();
  }, [show]);
  useEffect(() => {
    if (show) void SplashScreen.hideAsync();
  }, [show]);
  if (!show) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }} onTouchStart={countTouch}>
      <StatusBar style={dark || onPitch ? 'light' : 'dark'} />
      <Stack
        key={lang}
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}
      />
      <RevealEdgeHost />
      <PushPicker />
    </GestureHandlerRootView>
  );
}
