<script lang="ts">
  import Topbar from '../Topbar.svelte';
  import { ownerPlayersText as L } from '@offside/app-core/i18n/ko/ownerPlayers';
  import MyPlayers from '../MyPlayers.svelte';
</script>
<div class="wrap" data-owner-players-screen><Topbar title={L.title} /><MyPlayers /></div>

