<script lang="ts" generics="K extends string">
  // T-11-860 길드 화면 탭(찾기 · 만들기 / 채팅 · 길드원 · 정보). T-11-895d 공용 Tabs 한 벌을 쓴다(data-guild-tab · 가입 신청 수 배지).
  import Tabs from '../Tabs.svelte';

  let { tabs, value, label, onpick }: {
    tabs: readonly { key: K; label: string; badge?: number; badgeLabel?: string }[];
    value: K;
    label: string;
    onpick: (k: K) => void;
  } = $props();
</script>

<Tabs {tabs} {value} {label} {onpick} data="guild-tab" cls="guild-tabs" activate="auto" />

<style>
  :global(.hof-tabs.guild-tabs) {margin:14px 12px 4px;}
</style>
