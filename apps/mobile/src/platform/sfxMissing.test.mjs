// T-11-1001 소리 모듈(expo-audio)이 없는 옛 스토어 빌드. 소리를 불러도 화면이 멈추거나 앱이 꺼지지 않아야 한다.
import Module from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({ native: false, bundled: false, imports: 0, played: [] }));
vi.mock('expo', () => ({ requireOptionalNativeModule: () => (f.native ? {} : null) }));
vi.mock('react-native', () => ({ AppState: { currentState: 'active' } }));
vi.mock('../store', () => ({ prefs: { sfx: true } }));
vi.mock('expo-audio', () => {
  f.imports++;
  if (!f.bundled) throw new Error('Cannot find module');
  return {
    setAudioModeAsync: () => Promise.resolve(),
    createAudioPlayer: (src) => ({
      play: () => f.played.push(src),
      seekTo: () => Promise.resolve(),
    }),
  };
});

// 앱에서는 Metro가 음원을 자산으로 바꾼다. 여기서는 파일 이름만 돌려준다.
Module._extensions['.wav'] = (m, file) => void (m.exports = file);

const flush = () => new Promise((r) => setTimeout(r, 30));
const errors = [];
process.on('unhandledRejection', (e) => errors.push(e));

describe('forge sounds without the audio module', () => {
  beforeEach(() => {
    vi.resetModules();
    Object.assign(f, { native: false, bundled: false, imports: 0, played: [] });
    errors.length = 0;
  });
  const go = async () => {
    const m = await import('./sfx');
    expect(() => {
      m.primeSfx(['forge-up']);
      m.playSfx('forge-lift');
      m.playSfx('forge-great');
    }).not.toThrow();
    await flush();
    expect(errors).toEqual([]);
  };
  it('native module missing: never imports the package', async () => {
    await go();
    expect(f.imports).toBe(0);
  });
  it('package stripped from the bundle: the throw stays inside', async () => {
    f.native = true;
    await go();
    expect(f.played).toEqual([]);
  });
  it('module present: plays', async () => {
    f.native = f.bundled = true;
    await go();
    expect(f.played).toHaveLength(2);
  });
});
