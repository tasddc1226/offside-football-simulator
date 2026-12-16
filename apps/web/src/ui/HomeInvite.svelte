<script lang="ts">
  // T-11-175 홈의 친구 초대 이벤트 타일. 제목 · 보상 장수를 친구 화면과 같은 곳(friend 문구 · INVITE_REROLLS)에서 가져와서
  // 첫 화면 번들 밖 지연 청크로 둔다(Home.svelte가 import()로 부른다).
  // T-11-834 크리스마스 기간이면 2배(friendText inviteReward와 같은 계산). friendText를 부르면 친구 화면 문구가 이 청크로 딸려와
  // 청크가 갈라지고 첫 화면 번들 목록이 커지므로 상수와 배수만 가져온다.
  import { INVITE_REROLLS, INVITE_SCOUTS } from '@offside/contracts/owner-team';
  import { xmasInviteMult } from '@offside/contracts/xmas-dates';
  import { friendText as LF } from '@offside/app-core/i18n/ko/friend';
  import { homeText as L } from '@offside/app-core/i18n/ko/home';
  import { openFriends } from './friendInvite.svelte.js';

  const k = xmasInviteMult(Date.now());
</script>

<button class="tile tile-link tile-wide" data-act="home-invite" onclick={openFriends}>
  <span class="eyebrow">Invite event</span><b>{LF.eventTitle}</b><span class="muted fs-sm">{L.inviteSub({ n: INVITE_REROLLS * k, s: INVITE_SCOUTS * k })}</span>
</button>
