// T-10-005 은퇴 선수 상세(웹 Legend.svelte) — 명예의 전당 · 구단주의 내 선수에서 언제든 다시 들어온다.
import { useSnapshot } from 'valtio';
import type { LegendView } from '@offside/app-core/state';
import { go, goBack } from '../../game/nav';
import { appState } from '../../store';
import { AdSlot } from '../../components/AdSlot';
import { NameReport, NameReports } from '../../components/NameReport';
import { Topbar } from '../../ui/Topbar';
import { CreditDock } from './CreditDock';
import { CreditScreen } from './credit';
import { LegendReport } from './LegendReport';
import { OwnHofCards } from './OwnHofCards';
import { ShareBar } from './ShareBar';

export default function Legend() {
  const snap = useSnapshot(appState);
  // 화면은 스냅숏으로 그린다 — 쓰기(이름 공개·대표 칭호)는 own.ts가 원본을 찾아 고친다.
  const v = snap.legend as unknown as LegendView | null;
  return (
    <CreditScreen
      overlay={<CreditDock play={!!v} onBack={() => goBack(() => go(appState.legendBack))} />}
    >
      <Topbar />
      {v?.shareId ? <ShareBar inline id={v.shareId} home={false} /> : null}
      {v ? (
        <>
          <LegendReport v={v} />
          {v.own?.id ? <OwnHofCards v={v} /> : null}
          {v.reportId ? (
            <NameReports>
              <NameReport kind="career" id={v.reportId} name={v.name} />
            </NameReports>
          ) : null}
          <AdSlot place="legend-bottom" />
        </>
      ) : null}
    </CreditScreen>
  );
}
