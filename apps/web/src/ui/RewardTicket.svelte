<script lang="ts">
  import type { StoreItem } from '@offside/contracts/cup';
  let { item, size = 52 }: { item: StoreItem; size?: number } = $props();
  const uid = $props.id();
// 같은 이용권은 상점과 패스에서 같은 색과 문양으로 구분한다.
const tickets = {
  reroll: [
    '#b8e9ff',
    '#4796f3',
    '#123963',
    'M15 31a10 10 0 1 1 5 10l2-4a6 6 0 1 0-3-6h5l-7 7-7-7Z',
  ],
  boost: ['#b5ffe6', '#26cc98', '#064737', 'M29 18L14 33h10l-4 13 16-17h-10Z'],
  scout: ['#fff0a5', '#f4a21d', '#603500', 'M25 18l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z'],
  rename: [
    '#f7cdff',
    '#ae7af5',
    '#431775',
    'M14 43l2-8 14-14 6 6-14 14ZM32 19l3-3 6 6-3 3ZM26 42h13v3H26Z',
  ],
  portrait: ['#c2fff2','#41bc9e','#094a40','M25 17a6 6 0 1 0 0 12a6 6 0 1 0 0-12ZM13 43a12 12 0 1 1 24 0Z'],
  physique: [
    '#ffdfbe',
    '#ff826e',
    '#692415',
    'M14 21h22v21H14ZM18 25v13h14V25h-3v6h-3v-6h-3v4h-2v-4Z',
  ],
} as const;

  const face = $derived(tickets[item]);
</script>

<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style="flex:none">
  <defs>
    <linearGradient id="{uid}-face" x2="0.7" y2="1">
      <stop stop-color={face[0]} />
      <stop offset="1" stop-color={face[1]} />
    </linearGradient>
  </defs>
  <g transform="rotate(-19 32 32)">
    <path fill={face[1]} opacity=".52" d="M6 19H58V53H6Z" />
    <path stroke={face[0]} stroke-width="1.4" fill="url(#{uid}-face)" d="M6 14H58V26Q48 32 58 38V49H6V38Q16 32 6 26Z" />
    <path d="M43 16V48" stroke={face[2]} stroke-width="2" stroke-dasharray="4 3" opacity=".46" />
    <path fill={face[2]} fill-rule="evenodd" d={face[3]} />
  </g>
  <path fill={face[0]} d="M47 0L49 7L56 9L49 11L47 18L45 11L38 9L45 7Z" />
</svg>
