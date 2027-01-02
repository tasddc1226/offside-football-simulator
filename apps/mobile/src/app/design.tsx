// T-11-1016 디자인 견본 입구. 개발 빌드에서만 offside://design 으로 열리고, 배포 빌드에는 견본 코드가 들어가지 않고 첫 화면으로 간다.
import { Redirect } from 'expo-router';
import type { ComponentType } from 'react';

const Home = () => <Redirect href="/" />;
// 배포 빌드에서 견본이 빠지려면 정적 import가 아니라 __DEV__ 갈래 안의 require여야 한다.
const Design: ComponentType = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('../screens/dev/DesignSample') as { default: ComponentType }).default
  : Home;

export default Design;
