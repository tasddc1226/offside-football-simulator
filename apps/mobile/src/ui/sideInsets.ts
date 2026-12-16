// T-11-962 좌우 safe area. iPhone Duo 바깥 화면 · 안쪽 가로는 오른쪽 위 상태 표시(시계 · 신호) 자리를 오른쪽 inset으로 준다.
// 앱 루트 밖에 그려지는 Modal 시트는 루트 틀의 여백을 받지 못하므로 시트 바깥 틀에 이 padding을 직접 준다.
// 일반 아이폰은 세로 고정이라 좌우가 0이다.
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function useSideInsets() {
  const { left, right } = useSafeAreaInsets();
  return { paddingLeft: left, paddingRight: right };
}
