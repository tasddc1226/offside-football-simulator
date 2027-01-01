// T-11-1005 결산 이야기 곡(웹 bgm-story와 같은 음원, 운영자가 직접 만들었다). 효과음과 같은 재생 설정을 써서 기기 무음 모드에서는
// 나지 않고 다른 앱 소리와 섞인다. 모듈이 없는 빌드에서는 조용히 넘어간다.
import { AppState } from 'react-native';
import { loadAudio } from './sfx';

/** 틀고, 멈추는 함수를 돌려준다. 앱이 뒤로 가면 멈췄다가 돌아오면 잇는다. */
export function playStoryMusic(): () => void {
  let live = true;
  let stop = () => {};
  void loadAudio()
    .then((m) => {
      if (!m || !live) return;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const p = m.createAudioPlayer(require('../../assets/story/story.m4a') as number);
      p.loop = true;
      p.volume = 0.35;
      const sync = () => (AppState.currentState === 'active' ? p.play() : p.pause());
      const sub = AppState.addEventListener('change', sync);
      sync();
      stop = () => {
        sub.remove();
        p.remove();
      };
    })
    .catch(() => {});
  return () => {
    live = false;
    stop();
  };
}
