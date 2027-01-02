<script lang="ts">
 import ShareFormat from '../share/ShareFormat.svelte';
 import {exportCard,download} from '../share/exportCard.js';
 import {shareStep,shareFailure} from '@offside/app-core/shareActions';
 const kind='daily' as const;
 let story=$state(false);

  // T-11-865d 오늘의 커리어 결과 공유 이미지. 은퇴 카드와 같은 1080×1350 도안(share/shareCard.ts)에 날짜 · 포지션 · 점수 · 순위 ·
  // 핵심 기록 3개를 싣는다. 이미지에는 웹 주소를 넣지 않고(noUrl), 그날 공개 페이지 링크는 공유 문구에만 붙인다. 거친 구단은 싣지 않는다.
  import type { DailyChallenge, DailyMeResponse, DailySummary } from '@offside/contracts';
  import { dailyDateLabel, dailyShareCard } from '@offside/app-core/dailyView';
  import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
  import { cardFile, drawShareCard, loadCardFonts } from '../share/shareCard.js';
  import { toast } from '../helpers.js';

  const {
    challenge,
    result,
    me,
  }: { challenge: DailyChallenge; result: { score: number; summary: DailySummary }; me: DailyMeResponse | null } =
    $props();

  let shot = $state<{ file: File; url: string; canShare: boolean } | null>(null);
  let busy = $state(false);
  $effect(() => () => {
    if (shot) URL.revokeObjectURL(shot.url);
  });

  async function make() {
    if (busy) return;
    busy = true;
    try {
      const data = dailyShareCard(challenge, result, me);
      await loadCardFonts(data);
      const canvas = document.createElement('canvas');
      drawShareCard(canvas, data, []);
      const file = await exportCard(await cardFile(canvas, `daily-${challenge.day}`),kind,story);
      canvas.width = 0;
      if (shot) URL.revokeObjectURL(shot.url);
      shot = { file, url: URL.createObjectURL(file), canShare: !!navigator.canShare?.({ files: [file] }) };
    } catch {
      shareStep(kind,'make_fail');
      toast(L.shareFailed);
    } finally {
      busy = false;
    }
  }

  function save(fallback=false) {
    if (!shot) return;
    download(kind,shot.url,shot.file.name,fallback);
  }

  async function send() {
    if (!shot) return;
    const text = `${L.shareText({ date: dailyDateLabel(challenge.day), score: result.score.toLocaleString() })} ${location.origin}/daily/${challenge.day}/`;
    try {
      shareStep(kind,'click');shareStep(kind,'sheet');
      await navigator.share({ files: [shot.file], text });
      shareStep(kind,'returned');
    } catch (e) {
      shareFailure(kind,e);
      if ((e as DOMException)?.name !== 'AbortError') save(true);
    }
  }
</script>

<section class="stack" data-daily-share>
 <ShareFormat {busy} {story} change={(v)=>{story=v;if(shot)URL.revokeObjectURL(shot.url);shot=null;}}/>
  <h2 class="fs-md" style="margin:0">{L.shareTitle}</h2>
  {#if shot}
    <img class="daily-share-img" src={shot.url} alt={L.shareAlt} width="1080" height={story?1920:1350} data-daily-share-preview />
    <div class="row" style="gap:8px">
      <button class="btn" style="flex:1" data-act="daily-share-save" onclick={()=>save()}>{L.shareSave}</button>
      {#if shot.canShare}<button class="btn btn-primary" style="flex:1" data-act="daily-share-send" onclick={send}>{L.shareSend}</button>{/if}
    </div>
  {:else}
    <p class="muted fs-sm" style="margin:0">{L.shareNote}</p>
    <button class="btn btn-block" data-act="daily-share-make" disabled={busy} onclick={make}>{busy ? L.shareMaking : L.shareMake}</button>
  {/if}
</section>

<style>
  .daily-share-img {
    width: 100%;
    height: auto;
    border-radius: var(--radius-sm);
  }
</style>
