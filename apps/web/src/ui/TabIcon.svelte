<script lang="ts">
  // 하단 메뉴 · 머리 도구 버튼 아이콘(경로는 app-core navIcons). currentColor라 테마 · 고른 탭 색을 그대로 따른다.
  import { NAV_ICON, type NavIconName } from '@offside/app-core/navIcons';
  const { name }: { name: NavIconName } = $props();
</script>

<svg class="tab-ic" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={NAV_ICON[name]} /></svg>
