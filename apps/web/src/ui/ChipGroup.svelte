<script lang="ts" generics="K extends string">
  // T-11-895d 거르기 · 정렬 칩 한 벌(앱 ui/ChipGroup.tsx). 높이 36 알약, 고른 칩은 잉크 면 + 흰 글자, 나머지는 옅은 면.
  // 모양은 전역 .hof-sort라 칩 사이에 다른 버튼(찾기 열기 등)을 섞어야 하는 화면은 그 클래스를 바로 써도 된다.
  let {
    items,
    value,
    label,
    onpick,
    data = 'chip',
    cls = '',
  }: {
    items: readonly { key: K; label: string }[];
    value: K | null | undefined;
    label: string;
    onpick: (k: K) => void;
    /** 칩마다 붙는 data-<data>={key}. */
    data?: string;
    cls?: string;
  } = $props();
</script>

<div class="hof-sorts {cls}" role="group" aria-label={label}>
  {#each items as it (it.key)}
    <button type="button" class="hof-sort" aria-pressed={value === it.key} {...{ [`data-${data}`]: it.key }} onclick={() => onpick(it.key)}>{it.label}</button>
  {/each}
</div>
