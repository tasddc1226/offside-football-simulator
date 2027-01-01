<script lang="ts">
  // T-11-1016 디자인 견본(웹) — 새 화면은 이 파일을 복사해 시작하고 쓰지 않는 구역을 지운다. 앱의 같은 견본은
  // apps/mobile/src/screens/dev/DesignSample.tsx, 규칙은 docs/operations/design-system.md.
  // 여기 문구는 견본이라 한국어로 적는다. 진짜 화면은 i18n 사전에서 가져온다.
  // 이 파일에는 <style>이 없다. 새 화면도 먼저 공용 부품과 클래스로 그려 보고, 모자란 배치만 <style>에 더한다.
  import ActionBar from '../ActionBar.svelte';
  import ListRow from '../ListRow.svelte';
  import LoadState, { type LoadStatus } from '../LoadState.svelte';
  import PopSheet from '../PopSheet.svelte';
  import ResultState from '../ResultState.svelte';
  import Tabs from '../Tabs.svelte';
  import Topbar from '../Topbar.svelte';

  const TABS = [
    { key: 'pick', label: '고르기' },
    { key: 'list', label: '목록' },
    { key: 'state', label: '상태' },
  ] as const;
  const FILTERS = [
    { key: 'all', label: '전체' },
    { key: 'fw', label: '공격수' },
    { key: 'mf', label: '미드필더' },
  ] as const;
  const PLANS = [
    { key: 'speed', name: '스피드 훈련', sub: '스피드가 올라요' },
    { key: 'shoot', name: '슈팅 훈련', sub: '슈팅이 올라요' },
    { key: 'rest', name: '휴식', sub: '컨디션이 회복돼요' },
  ] as const;
  const PLAYERS = [
    { name: '선수 하나', sub: '공격수 · 시즌 3', ovr: 88 },
    { name: '이름이 아주 길어서 한 줄에 다 들어가지 않는 선수', sub: '미드필더 · 시즌 2', ovr: 84 },
  ] as const;

  let tab = $state<(typeof TABS)[number]['key']>('pick');
  let filter = $state<(typeof FILTERS)[number]['key']>('all');
  let plan = $state<(typeof PLANS)[number]['key']>('speed');
  let on = $state(true);
  let status = $state<LoadStatus>('error');
  let sheet = $state(false);
</script>

<!-- 1. 머리: 화면 이름 하나 + 가장 중요한 숫자 하나. 뒤로 · 소식 · 설정은 Topbar가 알아서 그린다. -->
<div class="wrap" data-design-sample>
  <Topbar title="디자인 견본">
    {#snippet side()}<span>구단 자금</span><b>20억</b>{/snippet}
  </Topbar>

  <!-- 2. 화면 안에서 영역을 나누는 탭. -->
  <Tabs tabs={TABS} value={tab} label="견본 영역" onpick={(k) => (tab = k)} />

  {#if tab === 'pick'}
    <!-- 3. 카드: 제목 → 설명 → 내용. 고르는 칸은 .opt, 고른 칸은 aria-pressed만 바꾼다. -->
    <section class="card stack">
      <h2>훈련을 골라요</h2>
      <p class="muted">고른 칸은 초록 테두리로 보여요.</p>
      <div class="stack" role="group" aria-label="훈련">
        {#each PLANS as p (p.key)}
          <button class="opt" aria-pressed={plan === p.key} onclick={() => (plan = p.key)}><b>{p.name}</b><small>{p.sub}</small></button>
        {/each}
      </div>
    </section>
    <section class="card">
      <div class="settings-row">
        <div class="settings-label"><strong id="sample-switch">결과만 보기</strong><span class="muted">켜면 연출을 건너뛰어요.</span></div>
        <button class="switch" role="switch" aria-checked={on} aria-labelledby="sample-switch" onclick={() => (on = !on)}></button>
      </div>
    </section>
  {:else if tab === 'list'}
    <!-- 4. 거르기 칩 + 목록 줄. ListRow가 긴 이름을 자르고 숫자 자리를 지킨다. 누르는 줄만 onclick을 준다. -->
    <section class="card stack">
      <h2>보유 선수</h2>
      <div class="hof-sorts" role="group" aria-label="포지션">
        {#each FILTERS as f (f.key)}
          <button class="hof-sort" aria-pressed={filter === f.key} onclick={() => (filter = f.key)}>{f.label}</button>
        {/each}
      </div>
      {#each PLAYERS as p (p.name)}
        <ListRow title={p.name} sub={p.sub} value={p.ovr} onclick={() => (sheet = true)} />
      {/each}
    </section>
    <section class="card stack">
      <h2>상태 표시</h2>
      <div class="row"><span class="pill">대기</span><span class="pill good">완료</span><span class="pill bad">부상</span></div>
      <div class="row">
        <button class="btn">보통</button><button class="btn btn-tonal">중간 강조</button><button class="btn btn-danger" onclick={() => (sheet = true)}>방출</button>
      </div>
    </section>
  {:else}
    <!-- 5. 불러오는 중 · 실패 · 빈 화면 · 로그인 안내는 한 틀(LoadState · ResultState). -->
    <section class="card">
      <LoadState {status} failText="목록을 불러오지 못했어요." retry={() => (status = 'loading')}><p>불러온 내용</p></LoadState>
    </section>
    <section class="card"><ResultState body="아직 은퇴한 선수가 없어요." compact /></section>
    <section class="card">
      <ResultState variant="loginGate" body="로그인하면 구단을 다른 기기에서도 볼 수 있어요.">
        {#snippet action()}<button class="btn">로그인</button>{/snippet}
      </ResultState>
    </section>
  {/if}

  <!-- 6. 금색 버튼은 화면에 하나. 아래에 고정할 때는 ActionBar를 .wrap의 마지막에 둔다. -->
  <ActionBar><button class="btn btn-primary btn-block" onclick={() => (sheet = true)}>훈련 진행</button></ActionBar>
</div>

<!-- 7. 확인 창: 강한 버튼 하나 + 약한 버튼 하나. -->
{#if sheet}
  <PopSheet label="선수 방출" onclose={() => (sheet = false)} closeX={false}>
    <div class="stack">
      <h2>이 선수를 방출할까요?</h2>
      <p class="muted">방출한 선수는 되돌릴 수 없어요.</p>
      <button class="btn btn-danger btn-block" onclick={() => (sheet = false)}>방출</button>
      <button class="btn btn-ghost btn-block" onclick={() => (sheet = false)}>취소</button>
    </div>
  </PopSheet>
{/if}
