// T-11-1001 집중 훈련 소리 파일이 설계(voice.ts)와 같은지 본다. 바꿨으면 SFX_WRITE=1 pnpm test:mobile-unit 으로 다시 만든다.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { encodeWav } from '@offside/app-core/sfx';
import { FORGE_RATE, FORGE_VOICES, renderVoice } from './voice';

const file = (id) => new URL(`../../../assets/sfx/forge-${id}.wav`, import.meta.url);

describe('forge sounds', () => {
  it.each(FORGE_VOICES)('forge-%s.wav matches the design', (id) => {
    const pcm = renderVoice(id);
    expect(pcm.every((x) => Number.isFinite(x) && Math.abs(x) <= 1)).toBe(true);
    const wav = encodeWav(pcm, FORGE_RATE);
    if (process.env.SFX_WRITE === '1') writeFileSync(file(id), wav);
    expect(existsSync(file(id))).toBe(true);
    expect(Buffer.compare(readFileSync(file(id)), Buffer.from(wav))).toBe(0);
  });

  it('the player maps every forge sound to its file', () => {
    const src = readFileSync(new URL('../../platform/sfx.ts', import.meta.url), 'utf8');
    for (const id of FORGE_VOICES)
      expect(src).toContain(`'forge-${id}': require('../../assets/sfx/forge-${id}.wav')`);
  });
});
