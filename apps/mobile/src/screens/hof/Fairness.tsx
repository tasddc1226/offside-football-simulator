// T-11-141 확률 도감의 '확률과 공정성'(웹 ui/Fairness.svelte). 내용은 app-core fairnessView, 이력은 펼칠 때만 불러온다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  fairnessView,
  subscribeFairness,
  loadHistoryRows,
  type FocusFairness,
  type HistoryRow,
} from '@offside/app-core/fairness';
import { kstParts } from '@offside/app-core/boardText';
import { fairnessText as L } from '@offside/app-core/i18n/ko/fairness';
import { fetchEnhanceStats } from '@offside/app-core/api/cardEnhance';
import { enhanceStatsView, type EnhanceStatsView } from '@offside/app-core/cardEnhance';
import { cardEnhanceText as E } from '@offside/app-core/i18n/ko/cardEnhance';
import { focusTallyLines } from '@offside/app-core/focusTraining';
import { openBoard } from '../../game/nav';
import { stampFairnessNote, stampNeedsAccount } from '@offside/app-core/completionStamp';
import { ensureAccount } from '../../game/host';
import { accountCache } from '../../store';
import { useSnapshot } from 'valtio';
import { rem } from '../../theme/type';
import { useColors } from '../../theme/useColors';
import { Pill } from '../../ui/bits';
import { Txt } from '../../ui/Txt';
import { Fold, foldLine as line, Terms } from './Fold';

/** 표 한 줄: 왼쪽 이름, 오른쪽 숫자 칸들. */
function Cells({ cells, head }: { cells: readonly string[]; head?: boolean }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        paddingVertical: 6,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
      }}
    >
      {cells.map((t, i) => (
        <Txt
          key={i}
          tone={head ? 'muted' : undefined}
          bold={head}
          style={{
            flex: 1,
            fontSize: head ? rem(FONT.caption) : line.fontSize,
            textAlign: i ? 'right' : 'left',
            fontVariant: ['tabular-nums'],
          }}
        >
          {t}
        </Txt>
      ))}
    </View>
  );
}

const H3 = ({ children }: { children: string }) => (
  <Txt bold style={{ fontSize: rem(FONT.body2), marginTop: 14, marginBottom: 4 }}>
    {children}
  </Txt>
);
const Note = ({ children }: { children: string }) => (
  <Txt
    tone="muted"
    style={{ fontSize: rem(FONT.caption), lineHeight: rem(FONT.caption) * 1.5, marginTop: 6 }}
  >
    {children}
  </Txt>
);

function History() {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<HistoryRow[] | 'error' | null>(null);
  const toggle = () => {
    setOpen((v) => !v);
    if (open || (rows !== null && rows !== 'error')) return;
    setRows(null);
    void loadHistoryRows().then(setRows);
  };
  return (
    <View style={{ marginTop: 14 }}>
      <Fold title={L.historyTitle} open={open} onToggle={toggle} testID="fair-history">
        {rows === null ? (
          <Txt tone="muted" accessibilityLiveRegion="polite" style={line}>
            {L.historyLoading}
          </Txt>
        ) : rows === 'error' ? (
          <Txt tone="muted" style={line}>
            {L.historyError}
          </Txt>
        ) : !rows.length ? (
          <Txt tone="muted" style={line}>
            {L.historyEmpty}
          </Txt>
        ) : (
          <View style={{ gap: 10 }}>
            {rows.map((h) => (
              <View
                key={h.id}
                testID={`fair-row-${h.kind}`}
                style={{
                  padding: 10,
                  borderRadius: RADIUS.sm,
                  backgroundColor: c.surface2,
                  gap: 4,
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Txt bold style={[line, { flex: 1 }]}>
                    {h.kind === 'version'
                      ? L.historyVersion({ v: h.version, day: kstParts(h.appliedAt).day })
                      : h.title}
                  </Txt>
                  {h.kind === 'patch' ? (
                    <Pill>{L.historyPatch}</Pill>
                  ) : h.active ? (
                    <Pill>{L.historyActive}</Pill>
                  ) : null}
                </View>
                {h.kind === 'patch' ? (
                  <>
                    <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
                      {L.historyPatchDay({ day: kstParts(h.appliedAt).day })}
                    </Txt>
                    {h.items.map((item) => (
                      <Txt key={item} style={line}>
                        {`· ${item}`}
                      </Txt>
                    ))}
                  </>
                ) : null}
                {h.changes.length ? (
                  h.changes.map(([name, diff]) => (
                    <Txt key={name} style={line}>
                      {`· ${name}`}
                      {diff ? (
                        <Txt tone="muted" style={line}>
                          {` ${diff}`}
                        </Txt>
                      ) : null}
                    </Txt>
                  ))
                ) : h.kind === 'version' ? (
                  <Txt tone="muted" style={line}>
                    {L.historySame}
                  </Txt>
                ) : null}
                {h.kind === 'patch' && h.postId ? (
                  <Txt
                    tone="muted"
                    style={[line, { textDecorationLine: 'underline', marginTop: 2 }]}
                    accessibilityRole="link"
                    testID="fair-patch-note"
                    onPress={() => openBoard('release', h.postId ?? null)}
                  >
                    {L.historyOpenNote}
                  </Txt>
                ) : null}
              </View>
            ))}
            <Note>{L.historyNote}</Note>
          </View>
        )}
      </Fold>
    </View>
  );
}

/** T-11-758 카드 강화 실제 결과(표시 확률별 실제 성공률). 펼칠 때만 받고, 서버가 6시간에 한 번 집계하므로 그동안 다시 부르지 않는다. */
function EnhanceStats() {
  const [open, setOpen] = useState(false);
  const [stats, setStats] = useState<EnhanceStatsView | 'empty' | 'error' | null>(null);
  /** T-11-1001 새 방식 시도의 대성공 · 확정 성공(기록이 있을 때만). */
  const [tally, setTally] = useState<string[]>([]);
  const toggle = () => {
    setOpen((v) => !v);
    if (open || (stats !== null && stats !== 'error')) return;
    setStats(null);
    void fetchEnhanceStats().then((r) => {
      setStats(r.ok ? (enhanceStatsView(r.data) ?? 'empty') : 'error');
      setTally(r.ok ? focusTallyLines(r.data.focus) : []);
    });
  };
  return (
    <View style={{ marginTop: 14 }}>
      <Fold title={E.statsTitle} open={open} onToggle={toggle} testID="fair-enhance-stats">
        {stats === null ? (
          <Txt tone="muted" accessibilityLiveRegion="polite" style={line}>
            {E.statsLoading}
          </Txt>
        ) : stats === 'error' ? (
          <Txt tone="muted" style={line}>
            {E.statsFail}
          </Txt>
        ) : stats === 'empty' ? (
          <Txt tone="muted" style={line}>
            {E.statsEmpty}
          </Txt>
        ) : (
          <>
            <Cells head cells={[E.statsShown, E.statsActual, E.statsTries]} />
            {stats.lines.map((l) => (
              <Cells key={l.rateBp} cells={[l.shown, l.actual, l.tries]} />
            ))}
            {tally.map((t) => (
              <Note key={t}>{t}</Note>
            ))}
            <Note>{stats.note}</Note>
          </>
        )}
      </Fold>
    </View>
  );
}

/** T-11-1001 집중 훈련이 켜졌을 때의 확률표(코치별 확률 · 비용 · 규칙). */
function FocusTables({ focus }: { focus: FocusFairness }) {
  return (
    <>
      {focus.coaches.map((coach) => (
        <View key={coach.name} style={{ marginTop: 8 }}>
          <Txt bold style={line}>
            {coach.name}
          </Txt>
          <Note>{coach.note}</Note>
          <Cells head cells={focus.oddsHead} />
          {coach.rows.map((row) => (
            <Cells key={row[0]} cells={row} />
          ))}
        </View>
      ))}
      <View style={{ marginTop: 8 }}>
        <Cells head cells={focus.costHead} />
        {focus.costs.map((row) => (
          <Cells key={row[0]} cells={row} />
        ))}
      </View>
      {focus.notes.map((note) => (
        <Note key={note}>{note}</Note>
      ))}
    </>
  );
}

/** 펼쳤을 때만 그린다. */
function FairnessBody() {
  const [V, setView] = useState(fairnessView);
  useEffect(
    () =>
      subscribeFairness((view) => {
        setView(view);
        if (stampNeedsAccount()) ensureAccount();
      }),
    [],
  );
  // T-11-1004 완주 도장(켜져 있고 이 계정에 열렸을 때만).
  const { value: profile } = useSnapshot(accountCache);
  const stampNote = stampFairnessNote(profile && profile !== 'error' ? profile.id : null);
  return (
    <>
      <Txt tone="muted" style={line}>
        {L.intro}
      </Txt>
      <Terms list={V.promises} />

      <H3>{L.potTitle}</H3>
      <Cells head cells={[L.gradeHead, L.colSeason, L.colPre]} />
      {V.pot.map((row) => (
        <Cells key={row[0]} cells={row} />
      ))}
      {V.potNotes.map((n) => (
        <Note key={n}>{n}</Note>
      ))}
      {stampNote ? <Note>{stampNote}</Note> : null}

      <H3>{L.boostTitle}</H3>
      {V.boost.map((row) => (
        <Cells key={row[0]} cells={row} />
      ))}
      <Note>{V.boostNote}</Note>

      <H3>{L.enhanceTitle}</H3>
      {V.focus ? (
        <FocusTables focus={V.focus} />
      ) : (
        <>
          <Cells
            head
            cells={[
              L.enhanceColLv,
              L.enhanceColUp,
              L.enhanceColKeep,
              L.enhanceColDown,
              L.enhanceColCost,
            ]}
          />
          {V.enhance.map((row) => (
            <Cells key={row[0]} cells={row} />
          ))}
          {V.enhanceNotes.map((note) => (
            <Note key={note}>{note}</Note>
          ))}
        </>
      )}
      <EnhanceStats />

      <H3>{L.hiddenTitle}</H3>
      <Terms list={V.hidden} />

      <History />
    </>
  );
}

export function Fairness({ initialOpen }: { initialOpen: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <Fold title={L.title} open={open} onToggle={() => setOpen((v) => !v)} testID="fairness">
      <FairnessBody />
    </Fold>
  );
}
