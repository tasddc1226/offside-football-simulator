// T-11-891 화면 안 단계(앱 기록에 쌓지 않는 하위 화면)가 '뒤로'를 먼저 받는 자리. 예: 길드의 '다른 길드 보기'.
// iOS 가장자리 밀기(EdgeSwipeBack)가 이 손잡이를 먼저 보고, 있으면 navStack.back() 대신 부른다(Android는 화면이
// hardwareBackPress를 직접 받는다). 한 번에 한 화면만 등록하고, 해제는 자기 손잡이일 때만 지운다.
type Handler = () => void;
let current: Handler | null = null;

/** 뒤로 손잡이를 등록하고 해제 함수를 돌려준다. */
export function setScreenBack(fn: Handler): () => void {
  current = fn;
  return () => {
    if (current === fn) current = null;
  };
}

/** 지금 등록된 화면 안 뒤로 손잡이(없으면 null). */
export function screenBack(): Handler | null {
  return current;
}
