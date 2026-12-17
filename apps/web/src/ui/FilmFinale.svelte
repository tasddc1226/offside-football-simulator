<script lang="ts">
  // 크레딧의 마지막 휘슬 — 선수 은퇴 리포트와 감독 엔딩 크레딧(T-11-971)이 함께 쓴다. 감싸는 .film-finale 장면은 쓰는 쪽이 둔다
  // (커리어 재생이 data-credit="finale"의 자리를 잰다). 구단이나 나이를 모르면 그 줄을 뺀다.
  import { legendText as L } from '@offside/app-core/i18n/ko/legend';
  import { tn } from '@offside/game/i18n/names';
  import ClubMark from './ClubMark.svelte';

  const { name, age, club, clubId = null }: { name: string; age: number | null; club: string | null; clubId?: string | null | undefined } = $props();
</script>

<ClubMark name={club} id={clubId} size={56} />
<div class="eyebrow film-kicker">The Final Whistle</div>
<p>{#if club && age !== null}{L.finaleLine1({ age, club: tn(club) })}<br />{/if}{L.finaleLine2}</p>
<h2>{L.thanks({ name })}</h2>
<div class="film-end">Full Time</div>
