<script lang="ts">
  // 전광판 한 줄. 수는 0에서 올라가며 켜진다. 화면 읽기에는 글자 그대로 읽힌다.
  import { onMount } from 'svelte';
  import { motionOK } from '../motion.js';
  import { drawLed, ledHeight, loadLed, setup } from './led.js';
  const { text, width, max }: { text: string; width: number; max: number } = $props();
  let canvas: HTMLCanvasElement;
  let ready = $state(false);
  onMount(() => { void loadLed().finally(() => (ready = true)); });
  $effect(() => {
    if (!ready || !width) return;
    const cell = width / Math.round(width / (text.length > 6 ? 2.9 : 3.5));
    const h = Math.round(ledHeight(text, width, max, cell));
    const x = setup(canvas, width, h);
    const paint = (s: string) => drawLed(x, s, [0, 0, width, h], cell);
    const m = /^(\D*)([\d,]+)(?![\d,.])(.*)$/.exec(text);
    const n = m ? Number(m[2]!.replace(/,/g, '')) : 0;
    if (!motionOK || !m || n < 10) return paint(text);
    const start = performance.now();
    let raf = 0;
    let seen = -1;
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - start) / 750));
      const v = Math.round(n * (1 - (1 - p) ** 3));
      if (v !== seen) { seen = v; paint(m[1]! + (m[2]!.includes(',') ? v.toLocaleString('en-US') : v) + m[3]!); }
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  });
</script>

<div class="led" data-story-led><canvas bind:this={canvas} aria-hidden="true"></canvas><strong class="sr-only">{text}</strong></div>

<style>
  .led {position:relative;flex:none;min-height:40px;margin:2px -22px;background:#050608;border-block:5px solid #20252c;box-shadow:0 1px 0 #3a424c inset,0 14px 50px #000c,0 0 70px #ffae2e1f;}
  canvas {display:block;}
</style>
