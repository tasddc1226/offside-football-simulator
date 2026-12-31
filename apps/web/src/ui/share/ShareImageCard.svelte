<script lang="ts">
 import ShareFormat from './ShareFormat.svelte';
 import {exportCard,download} from './exportCard.js';
 import {shareStep,shareFailure} from '@offside/app-core/shareActions';
 const kind='player' as const;
 let story=$state(false);
 import {bestRetirement} from '@offside/app-core/bestRetirement';
 import {loadHOF} from '@offside/game/hof-store';

  // T-10-079 은퇴한 내 선수의 SNS 공유용 한 장 이미지. 누르면 그리고(shareCard.ts), 미리 보기와 함께 휴대폰은 공유 시트로
  // 바로(인스타·카톡), 공유 시트가 없는 브라우저는 PNG로 저장한다. OwnHofCards가 따로 불러온다(첫 화면 번들 밖) — 그리는
  // 코드를 한 단계 더 나눠 불러오면 청크가 갈라져 첫 화면 번들이 오히려 커진다.
  // 카드 내용은 위 은퇴 리포트와 같은 LegendView(v)에서 뽑는다 — 영구결번도 리포트처럼 이번 접속의 심사 결과를 먼저 본다.
  // T-11-439 만든 뒤 대표 칭호·결번(이름 공개)이 바뀌면 낡은 이미지라고 알리고 '바뀐 내용 반영하기'를 주 버튼으로 둔다.
  // 그 밖의 다시 만들기는 작은 링크다.
  import {readPortrait,writePortrait} from '@offside/app-core/playerStyle';
  import {playerStyleText as P} from '@offside/app-core/i18n/ko/playerStyle';
  import {clubMemberNow} from '@offside/app-core/account';
  import {accountCache} from '../account-state.svelte.js';
  import type { LegendView } from '../state.svelte.js';
  import { legendTitleOf } from '../titles/legendTitle.svelte.js';
  import { rnOf } from '../retiredNumber.svelte.js';
  import { toast } from '../helpers.js';
  import { cardFile, drawShareCard, loadCardCrests, loadCardFonts, shareCardData } from './shareCard.js';
  import { shareCardKey } from '@offside/app-core/shareCard';
  import { endingOf, loadEndings } from '@offside/app-core/careerEnding';
  import { shareText as L } from '@offside/app-core/i18n/ko/share';

  const { v }: { v: LegendView } = $props();
  // 엔딩 문구를 못 불러오면 카드는 성향 · 대표 우승 칸으로 그린다.
  let endings = $state(false);
  void loadEndings().then((pick) => (endings = !!pick));
  const h = $derived(v.own!);

  let shot = $state<{ file: File; url: string; canShare: boolean; key: string } | null>(null);
  /** 지금 기록으로 그릴 카드 — 대표 칭호(picked)·결번(rnResults)이 바뀌면 다시 계산된다. */
  let portrait=$derived(readPortrait(h.id??'').image);
  let include=$state(false),gold=$state(false);
  const member=$derived(clubMemberNow(accountCache.value));
  function reset(){if(shot)URL.revokeObjectURL(shot.url);shot=null}
  const card = $derived({...shareCardData({ ...v, rn: rnOf(h.id!, v.rn) }, legendTitleOf(h.id ?? '', h.title), endings ? endingOf : undefined),goldEdition:gold&&member,withPhoto:include&&!!portrait});
  const stale = $derived(!!shot && shot.key !== shareCardKey(card));
  let busy = $state(false);
  $effect(() => () => {
    if (shot) URL.revokeObjectURL(shot.url);
  });

  async function make() {
    if (busy) return;
    busy = true;
    try {
      endings = !!(await loadEndings());
      const data = {...card,goldEdition:gold&&clubMemberNow(accountCache.value)};
      let photo:HTMLImageElement|undefined;
      if(data.withPhoto){photo=new Image();photo.src=portrait;await photo.decode()}
      const [crests] = await Promise.all([loadCardCrests(data), loadCardFonts(data)]);
      const canvas = document.createElement('canvas');
      drawShareCard(canvas, data, crests,photo);
      const file = await exportCard(await cardFile(canvas, h.name),kind,story,bestRetirement(loadHOF(),h.id,v.score)?L.smbest:'');
      canvas.width = 0; // 큰 캔버스 메모리를 바로 놓는다(iOS 사파리 캔버스 한도).
      if (shot) URL.revokeObjectURL(shot.url);
      shot = {
        file,
        url: URL.createObjectURL(file),
        canShare: !!navigator.canShare?.({ files: [file] }),
        key: shareCardKey(data),
      };
    } catch {
      shareStep(kind,'make_fail');
      toast(L.imageFailed);
    } finally {
      busy = false;
    }
  }

  async function share() {
    if (!shot) return;
    try {
      shareStep(kind,'click');shareStep(kind,'sheet');
      await navigator.share({ files: [shot.file], text: L.imageText({ name: h.name }) });
      shareStep(kind,'returned');
    } catch (e) {
      shareFailure(kind,e);
      // 공유 시트를 닫은 건 실패가 아니다.
      if ((e as DOMException)?.name !== 'AbortError') save(true);
    }
  }

  function save(fallback=false) {
    if (!shot) return;
    download(kind,shot.url,shot.file.name,fallback);
  }
</script>

<section class="card stack" data-share-image>
 <ShareFormat {busy} {story} change={(v)=>{story=v;if(shot)URL.revokeObjectURL(shot.url);shot=null;}}/>
  <div><div class="eyebrow">Share</div><h2>{L.imageTitle}</h2></div>
  {#if member}<label class="share-option"><input type="checkbox" disabled={busy} bind:checked={gold} onchange={reset}/> ★ {P.premium}</label>{/if}
  {#if portrait}<label class="share-option"><input type="checkbox" disabled={busy} bind:checked={include} onchange={reset}/> {P.include}</label><button class="link-btn" style="min-height:44px" disabled={busy} onclick={()=>{if(h.id&&writePortrait(h.id,{...readPortrait(h.id),image:''})){include=false;portrait='';reset()}else toast(P.error)}}>{P.remove}</button>{/if}
  {#if shot}
    <img class="share-image" src={shot.url} alt={L.imageAlt({ name: h.name })} width="1080" height={story?1920:1350} data-share-image-preview />
    {#if stale}
      <p class="fs-sm" data-share-image-stale>{L.imageStale}</p>
      <button class="btn btn-primary btn-block" data-act="share-image-refresh" onclick={make} disabled={busy}>
        {busy ? L.imageMaking : L.imageRefresh}
      </button>
    {/if}
    <div class="share-actions" class:share-actions-one={!shot.canShare}>
      <button class="btn" class:btn-primary={!stale && !shot.canShare} data-act="share-image-save" onclick={()=>save()}>{L.imageSave}</button>
      {#if shot.canShare}
        <button class="btn" class:btn-primary={!stale} data-act="share-image-send" onclick={share}>{L.imageSend}</button>
      {/if}
    </div>
    {#if !stale}
      <button class="link-btn share-remake" data-act="share-image-remake" onclick={make} disabled={busy}>
        {busy ? L.imageMaking : L.imageRemake}
      </button>
    {/if}
  {:else}
    <p class="muted fs-sm">{L.imageNote}</p>
    <button class="btn btn-primary btn-block" data-act="share-image-make" onclick={make} disabled={busy}>
      {busy ? L.imageMaking : L.imageMake}
    </button>
  {/if}
</section>
<style>.share-option{display:flex;align-items:center;gap:10px;min-height:44px}.share-option input{width:20px;height:20px;accent-color:var(--accent)}</style>
