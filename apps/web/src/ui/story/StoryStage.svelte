<script lang="ts">
  // 뒤에 이어지는 경기장. 장마다 카메라만 위아래로 움직인다.
  import { onMount } from 'svelte';
  import { motionOK } from '../motion.js';
  import { adStrip, drawAds, drawGrass, drawStand, loadLed, setup } from './led.js';
  const { width, height, cam, ad }: { width: number; height: number; cam: 'wide' | 'pitch' | 'stand'; ad: string } = $props();
  const horizon = $derived(Math.round(height * { wide: 0.7, pitch: 0.71, stand: 1.12 }[cam]));
  let stand: HTMLCanvasElement;
  let grass: HTMLCanvasElement;
  let ads: HTMLCanvasElement;
  let led = $state(false);
  onMount(() => { void loadLed().finally(() => (led = true)); });
  $effect(() => {
    if (!width || !height) return;
    drawStand(setup(stand, width, Math.round(height * 1.1)), width, Math.round(height * 1.1));
    drawGrass(setup(grass, width, Math.round(height * 0.5)), width, Math.round(height * 0.5));
  });
  $effect(() => {
    if (!width || !led) return;
    const strip = adStrip(ad);
    const x = setup(ads, width, 30);
    let shift = 0;
    drawAds(x, strip, width, 0, 2);
    if (!motionOK || cam === 'stand') return;
    const id = setInterval(() => { if (!document.hidden) drawAds(x, strip, width, 0, 2, ++shift % strip.w); }, 70);
    return () => clearInterval(id);
  });
</script>

<div class="scene" class:still={!motionOK} aria-hidden="true" style:--h="{horizon}px">
  <canvas class="stand" bind:this={stand}></canvas>
  <canvas class="grass" bind:this={grass}></canvas>
  <canvas class="ads" bind:this={ads}></canvas>
  <div class="beam {cam}"></div>
</div>

<style>
  .scene {position:absolute;inset:0;overflow:hidden;background:#05070b;}
  .scene > * {position:absolute;left:0;transition:transform .7s cubic-bezier(.3,.7,.2,1);}
  .still > * {transition:none;}
  .stand {bottom:100%;transform:translateY(var(--h));}
  .grass {top:0;transform:translateY(var(--h));}
  .ads {top:0;transform:translateY(calc(var(--h) - 27px));}
  .beam {inset:0;background:linear-gradient(#05070bd9,#05070b8c 34%,transparent 62%);}
  .beam.stand {bottom:0;transform:none;background:linear-gradient(#05070bd9,#05070ba6 40%,#05070bd9);}
</style>
