<script lang="ts">
  // T-11-577 사용자: 실시간 구단주 현황 + 일일 수집(접속 · 가입 · GA4 · 재방문) 추세.
  import type { AdminStats, KpiReport } from '@offside/contracts';
  import { fmt, KPI_EMPTY, nonEmpty, ratio, tile, valueOn, fmtChange } from '../kpi.ts';
  import { byDim, retention, viewOf } from '../kpi-page.ts';
  import { langTable, overseasShare, regionTable } from '../kpi-region.ts';
  import { loader } from '../load.svelte.ts';
  import Load from '../ui/Load.svelte';
  import Stat from '../ui/Stat.svelte';
  import StackedBars from '../ui/StackedBars.svelte';

  let { days, tick }: { days: number; tick: number } = $props();
  const stats = loader<AdminStats>(() => '/v1/admin/stats', () => tick);
  const kpi = loader<KpiReport>(() => `/v1/admin/kpi?days=${days}`, () => tick);
  const pct = (r: number | null) => (r === null ? '-' : `${Math.round(r * 100)}%`);
</script>

<div class="page">
  <Load r={stats.r} height={128}>
    {#snippet children(s)}
      <div class="stats">
        <Stat label="전체 구단주" value={s.profiles.total} sub={`7일 신규 ${fmt(s.profiles.new7d)}`} trend={s.daily.map((x) => x.profiles)} />
        <Stat label="로그인 연결" value={s.profiles.linked} sub={`전체의 ${pct(ratio(s.profiles.linked, s.profiles.total))}`} />
        <Stat label="24시간 접속" value={s.profiles.active24h} sub={`7일 접속의 ${pct(ratio(s.profiles.active24h, s.profiles.active7d))}`} />
        <Stat label="7일 접속" value={s.profiles.active7d} sub={`전체의 ${pct(ratio(s.profiles.active7d, s.profiles.total))}`} />
      </div>
    {/snippet}
  </Load>

  <h2 class="section-title">일별 추세 (일일 수집, {days}일)</h2>
  <Load r={kpi.r} height={260}>
    {#snippet children(rep)}
      {@const v = viewOf(rep)}
      {@const dau = byDim(v, 'dau')}
      {@const signup = tile(v.days, (d) => valueOn(v.idx, d, 'signups', ['all']))}
      {#if rep.rows.length}
        <div class="stats">
          <Stat label="어제 가입" value={signup.value} sub={signup.change === null ? '지난주 비교 없음' : `지난주 같은 요일 대비 ${fmtChange(signup.change)}`} />
          <Stat label="어제 접속 (운영 DB)" value={tile(v.days, (d) => valueOn(v.idx, d, 'active')).value} />
          {#if dau.length}<Stat label="어제 DAU (GA4)" value={tile(v.days, (d) => valueOn(v.idx, d, 'dau')).value} />{/if}
        </div>
      {/if}
      <div class="cols">
        <StackedBars
          title="신규 가입"
          days={v.days}
          empty={KPI_EMPTY}
          series={(() => {
            const linked = v.days.map((d) => valueOn(v.idx, d, 'signups', ['linked']));
            const all = v.days.map((d) => valueOn(v.idx, d, 'signups', ['all']));
            return nonEmpty([
              { key: 'linked', label: '로그인 연결', values: linked },
              { key: 'anon', label: '익명', values: all.map((x, i) => (x === null ? null : x - (linked[i] ?? 0))) },
            ]);
          })()}
        />
        <StackedBars title="접속 프로필 (운영 DB, 채널별)" days={v.days} series={byDim(v, 'active')} empty={KPI_EMPTY} />
        <StackedBars title="DAU (GA4, 플랫폼별)" days={v.days} series={dau} empty="GA4 수집(매일 08:50) 뒤 보여요." />
        <StackedBars title="GA4 신규 사용자" days={v.days} series={byDim(v, 'new_users')} empty="GA4 수집(매일 08:50) 뒤 보여요." />
      </div>

      <h2 class="section-title">재방문 (GA4 첫 방문 코호트)</h2>
      {@const r1 = retention(v, 1)}
      {@const r7 = retention(v, 7)}
      {@const cohorts = v.days
        .map((d) => ({
          day: d,
          base: valueOn(v.idx, d, 'retention_cohort'),
          d1: valueOn(v.idx, d, 'd1_retention'),
          d7: valueOn(v.idx, d, 'd7_retention'),
        }))
        .filter((x) => x.base !== null)
        .reverse()
        .slice(0, 14)}
      {#if cohorts.length}
        <div class="stats">
          <Stat label="D1 재방문" value={r1.rate} unit="pct" sub={`가입 코호트 ${r1.cohorts}일 가중 평균`} trend={v.days.map((d) => valueOn(v.idx, d, 'd1_retention'))} />
          <Stat label="D7 재방문" value={r7.rate} unit="pct" sub={r7.cohorts ? `가입 코호트 ${r7.cohorts}일 가중 평균` : '가입 7일 뒤부터 차요'} trend={v.days.map((d) => valueOn(v.idx, d, 'd7_retention'))} />
        </div>
        <section class="panel">
          <header><h2>최근 코호트</h2><span class="hint">첫 방문한 날 기준 · 최근 14일</span></header>
          <table class="tbl">
            <thead><tr><th>첫 방문</th><th class="num">사람</th><th class="num">D1</th><th class="num">D7</th></tr></thead>
            <tbody>
              {#each cohorts as c (c.day)}
                <tr>
                  <td>{c.day.slice(5)}</td>
                  <td class="num">{fmt(c.base)}</td>
                  <td class="num">{fmt(c.d1, 'pct')}</td>
                  <td class="num">{c.d7 === null ? '대기' : fmt(c.d7, 'pct')}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </section>
      {:else}
        <p class="note">GA4 재방문 수집(매일 08:50) 뒤 보여요. D1은 이틀, D7은 여드레 뒤에 처음 차요.</p>
      {/if}
      <p class="note">GA4 첫 방문은 기기 · 브라우저 기준이라 운영 DB 가입과 다를 수 있어요. 웹은 쿠키를 지우면 새 사람으로 세요.</p>

      <h2 class="section-title">국가 · 언어별 ({days}일)</h2>
      {@const regions = regionTable(v)}
      {@const langs = langTable(v)}
      {@const overseas = overseasShare(v)}
      {#if regions.length}
        {#if overseas !== null}
          <div class="stats">
            <Stat label="해외 비중 (활성 유저)" value={overseas} unit="pct" sub="GA4 일평균 활성 가운데 한국 밖" />
          </div>
        {/if}
        <div class="cols">
          <section class="panel">
            <header><h2>국가 묶음</h2><span class="hint">GA4 · 결제는 스토어 국가</span></header>
            <table class="tbl">
              <thead><tr><th>묶음</th><th class="num">일평균 활성</th><th class="num">비중</th><th class="num">신규</th><th class="num">D1</th><th class="num">앱 D1</th><th class="num">D7</th><th class="num">광고 보상</th><th class="num">아이템 결제</th></tr></thead>
              <tbody>
                {#each regions as x (x.key)}
                  <tr>
                    <td>{x.label}</td>
                    <td class="num">{fmt(x.dau)}</td>
                    <td class="num">{fmt(x.share, 'pct')}</td>
                    <td class="num">{fmt(x.newUsers)}</td>
                    <td class="num">{fmt(x.d1, 'pct')}</td>
                    <td class="num">{fmt(x.appD1, 'pct')}</td>
                    <td class="num">{fmt(x.d7, 'pct')}</td>
                    <td class="num">{fmt(x.earned)}</td>
                    <td class="num">{x.iapCount === null ? '—' : `${fmt(x.iapKrw, 'krw')} · ${fmt(x.iapCount)}건`}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </section>
          {#if langs.length}
          <section class="panel">
            <header><h2>기기 언어</h2><span class="hint">GA4</span></header>
            <table class="tbl">
              <thead><tr><th>언어</th><th class="num">일평균 활성</th><th class="num">비중</th><th class="num">신규</th><th class="num">D1</th><th class="num">D7</th><th class="num">광고 보상</th></tr></thead>
              <tbody>
                {#each langs as x (x.key)}
                  <tr>
                    <td>{x.label}</td>
                    <td class="num">{fmt(x.dau)}</td>
                    <td class="num">{fmt(x.share, 'pct')}</td>
                    <td class="num">{fmt(x.newUsers)}</td>
                    <td class="num">{fmt(x.d1, 'pct')}</td>
                    <td class="num">{fmt(x.d7, 'pct')}</td>
                    <td class="num">{fmt(x.earned)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </section>
          {/if}
        </div>
        <p class="note">GA4는 분석에 동의한 유저만 잡아 한국 비중이 실제보다 낮게 나와요(12월 기준 한국어 70%, 다른 언어 90% 안팎만 잡힘). 재방문은 플랫폼 차이가 커서 묶음끼리는 앱 D1로 견줘요. 아이템 결제는 스토어 국가 기준이고 웹 결제와 일부 Google 결제는 국가 모름으로 가요.</p>
      {:else}
        <p class="note">국가 · 언어별 GA4 수집(매일 08:50)이나 스토어 국가별 결제 집계(매일 04:00) 뒤 보여요.</p>
      {/if}
    {/snippet}
  </Load>
</div>
