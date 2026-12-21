import { useEffect, useState, useRef } from 'react';
import { View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import type { RnBoard, RnBook } from '@offside/contracts';
import { getRnBoard, getRnBook } from '@offside/app-core/api/client';
import {
  rnBadge,
  rnAwards,
  rnItemClub,
  rnDay,
  rnCollection,
  rnSeasons,
} from '@offside/app-core/retiredWall';
import { teamSeasonLabel } from '@offside/app-core/seasonName';
import { hofRnText as L } from '@offside/app-core/i18n/ko/hofRn';
import { openPublicLegendById } from '../../game/host';
import { useColors } from '../../theme/useColors';
import { Btn } from '../../ui/Btn';
import { Press } from '../../ui/Press';
import { Txt } from '../../ui/Txt';
import { ClubMark } from '../../ui/ClubBadge';
import { scrollTo } from '../../ui/scroll';
import { RecordsSelect } from './RecordsControls';

export default function OwnerLegends({ mine, now }: { mine: boolean; now: string }) {
  const [anchor, select] = useState<string | null>(null),
    [page, setPage] = useState(1),
    [season, setSeason] = useState(-1);
  const [board, setBoard] = useState<RnBoard>(),
    [book, setBook] = useState<RnBook | null>(),
    [error, fail] = useState('');
  const c = useColors();
  const details = mine || anchor !== null;
  useEffect(() => {
    let live = true;
    fail('');
    setBook(undefined);
    setBoard(undefined);
    if (details)
      void getRnBook(anchor).then((r) => {
        if (!live) return;
        if (r.ok) setBook(r.data);
        else fail(r.error.code === 'PROFILE_REQUIRED' ? L.rnLogin : L.loadFailed);
      });
    else
      void getRnBoard(page, season === -1 ? null : season).then((r) => {
        if (!live) return;
        if (r.ok) setBoard(r.data);
        else fail(L.loadFailed);
      });
    return () => {
      live = false;
    };
  }, [anchor, details, page, season]);
  function move(p: number) {
    scrollTo(0);
    setPage(p);
  }
  return (
    <View style={{ gap: 12 }}>
      {!details ? (
        <>
          <RecordsSelect
            label={L.season}
            testID="rn-owner-season"
            value={season}
            options={rnSeasons(now)}
            onChange={(v) => {
              setSeason(v);
              setPage(1);
            }}
          />
          <Txt tone="muted">{L.rnLead}</Txt>
        </>
      ) : !mine ? (
        <Btn
          onPress={() => {
            select(null);
            scrollTo(0);
          }}
        >
          ‹ {L.rnBack}
        </Btn>
      ) : null}
      {error ? (
        <Txt>{error}</Txt>
      ) : board ? (
        <View>
          {board.rows.map((row, i) => (
            <Press
              key={row.anchor ?? i}
              disabled={!row.anchor}
              onPress={() => {
                select(row.anchor);
                scrollTo(0);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 12,
                borderBottomWidth: 1,
                borderColor: c.line,
              }}
            >
              <Txt bold>#{row.rank}</Txt>
              <View style={{ flex: 1 }}>
                <Txt bold>{row.nickname || L.guest}</Txt>
                <Txt tone="muted" style={{ fontSize: 12 }}>
                  ★ {rnBadge(row.lifetime)}
                </Txt>
              </View>
              <Txt bold>
                {row.count} {L.sumRetired}
                {row.anchor ? ' ›' : ''}
              </Txt>
            </Press>
          ))}
          {!board.rows.length ? <Txt>{L.noRows}</Txt> : null}
          {board.pages > 1 ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 12,
              }}
            >
              <Btn disabled={page === 1} onPress={() => move(page - 1)}>
                {L.rnPrev}
              </Btn>
              <Txt>
                {page} / {board.pages}
              </Txt>
              <Btn disabled={page >= board.pages} onPress={() => move(page + 1)}>
                {L.rnForward}
              </Btn>
            </View>
          ) : null}
        </View>
      ) : book ? (
        <Book book={book} mine={mine} />
      ) : book === null && mine ? (
        <>
          <Txt>{L.noBook}</Txt>
          <Txt bold>{L.rnAwards}</Txt>
          {rnAwards().map((a) => (
            <Txt key={a.n} tone="muted">
              ☆ {a.n} · {a.title}
            </Txt>
          ))}
        </>
      ) : (
        <Txt>{book === null ? (mine ? L.noBook : L.noRows) : L.loading}</Txt>
      )}
    </View>
  );
}

function Book({ book, mine }: { book: RnBook; mine: boolean }) {
  const c = useColors(),
    card = useRef<View>(null);
  const [league, pick] = useState(''),
    [error, fail] = useState(false),
    [busy, setBusy] = useState(false);
  const collection = rnCollection(book),
    { owner } = book;
  async function share() {
    setBusy(true);
    fail(false);
    let uri: string | undefined;
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error();
      uri = await captureRef(card, { format: 'png', result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png' });
    } catch {
      fail(true);
    } finally {
      if (uri) releaseCapture(uri);
      setBusy(false);
    }
  }
  const gold = '#ffcf70';
  return (
    <>
      <View
        ref={card}
        collapsable={false}
        style={{
          backgroundColor: '#103e30',
          padding: 20,
          borderRadius: 16,
          borderColor: '#bd994e',
          borderWidth: 1,
          gap: 6,
        }}
      >
        <Txt bold style={{ color: gold }}>
          OFFSIDE · {L.lifetime} #{owner.rank}
        </Txt>
        <Txt bold style={{ fontSize: 19, color: '#fff' }}>
          {owner.nickname || L.guest}
        </Txt>
        <Txt bold style={{ color: '#fff' }}>
          <Txt bold style={{ color: gold, fontSize: 42 }}>
            {owner.lifetime}
          </Txt>{' '}
          {L.rnName}
        </Txt>
        <Txt bold style={{ color: gold }}>
          ★ {rnBadge(owner.lifetime)}
        </Txt>
        <Txt style={{ color: '#fff', fontSize: 13 }}>
          {L.firstRn} · {collection.first}
        </Txt>
        <Txt style={{ color: '#fff', fontSize: 12 }}>
          {L.sumClubs} {collection.progress} · offside-lab.com
        </Txt>
      </View>
      {mine ? (
        <Btn kind="primary" disabled={busy} onPress={() => void share()}>
          {L.rnShare}
        </Btn>
      ) : null}
      {error ? <Txt>{L.shareFailed}</Txt> : null}
      <Txt bold>{L.rnAwards}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {rnAwards().map((a) => {
          const earned = owner.lifetime >= a.n;
          return (
            <View
              key={a.n}
              style={{
                backgroundColor: earned ? '#154634' : c.surface2,
                padding: 8,
                borderRadius: 8,
              }}
            >
              <Txt style={{ color: earned ? gold : c.muted, fontSize: 12 }}>
                {earned ? '★' : '☆'} {a.n} · {a.title}
              </Txt>
            </View>
          );
        })}
      </View>
      <Txt tone="muted">
        {collection.next ? L.rnNext + ' · ' + owner.lifetime + ' / ' + collection.next.n : L.rnDone}
      </Txt>
      <View>
        <RecordsSelect
          testID="rn-owner-league"
          label={L.rnClubs + ' · ' + collection.progress}
          value={league}
          onChange={pick}
          options={[
            { value: '', label: L.rnAll },
            ...collection.leagues.map((g) => ({
              value: g.league,
              label:
                g.league + ' · ' + g.clubs.filter((v) => v.count).length + '/' + g.clubs.length,
            })),
          ]}
        />
      </View>
      {collection.leagues
        .find((g) => g.league === league)
        ?.clubs.map((v) => (
          <Txt key={v.clubId} bold={!!v.count}>
            {v.count ? '★' : '☆'} {rnItemClub(v.clubId)} · {v.count}
          </Txt>
        ))}
      {collection.seasons.map(([s, n]) => (
        <View key={s}>
          <Txt bold style={{ backgroundColor: c.surface2, padding: 8 }}>
            {teamSeasonLabel(s)} · {n}
          </Txt>
          {book.items
            .filter((i) => i.season === s)
            .map((i) => (
              <Press
                key={i.clubId + '-' + i.number}
                disabled={!i.careerId}
                onPress={() => i.careerId && void openPublicLegendById(i.careerId)}
                style={{
                  flexDirection: 'row',
                  gap: 10,
                  alignItems: 'center',
                  paddingVertical: 12,
                  borderBottomWidth: 1,
                  borderColor: c.line,
                }}
              >
                <ClubMark name={rnItemClub(i.clubId)} id={i.clubId} size={28} />
                <View style={{ flex: 1 }}>
                  <Txt bold>{i.name || L.anonymous}</Txt>
                  <Txt tone="muted" style={{ fontSize: 12 }}>
                    {rnItemClub(i.clubId)} · {rnDay(i.grantedAt)}
                  </Txt>
                </View>
                <Txt bold>
                  #{i.number}
                  {i.careerId ? ' ›' : ''}
                </Txt>
              </Press>
            ))}
        </View>
      ))}
    </>
  );
}
