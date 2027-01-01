import { RADIUS } from '@offside/app-core/design-tokens';
import { ShareFrame, FormatButtons, captureSize } from '../../components/ShareFrame';
import { shareStep } from '@offside/app-core/shareActions';
import { rankCaption, rankRecord } from '@offside/app-core/shareArt';
import { accountCache } from '../../store';
import { useEffect, useState, useRef } from 'react';
import Svg, { Path } from 'react-native-svg';
import { alpha } from '../../theme/colors';
import { View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import type { RnBoard, RnBook } from '@offside/contracts';
import { getRnBoard, getRnBook } from '@offside/app-core/api/client';
import {
  rnMedal,
  rnTrophy,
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
          <Txt tone="muted" style={{ fontSize: 13 }}>
            {L.rnLead}
          </Txt>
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
          {board.rows.map((row, i) => {
            const medal = rnMedal(row.rank);
            return (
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
                  paddingVertical: 10,
                  paddingHorizontal: 8,
                  borderBottomWidth: 1,
                  borderColor: c.line,
                  ...(medal
                    ? {
                        backgroundColor: alpha(medal, 0.09),
                        borderColor: alpha(medal, 0.48),
                        borderWidth: 1,
                        borderRadius: RADIUS.sm,
                        marginBottom: 7,
                      }
                    : {}),
                }}
              >
                <View
                  style={{
                    minWidth: 32,
                    minHeight: 32,
                    alignItems: 'center',
                    justifyContent: 'center',
                    ...(medal
                      ? {
                          backgroundColor: medal,
                          borderRadius: RADIUS.lg,
                          borderWidth: 2,
                          borderColor: alpha('#ffffff', 0.45),
                        }
                      : {}),
                  }}
                >
                  <Txt bold style={medal ? { color: '#312315' } : {}}>
                    {row.rank}
                  </Txt>
                </View>
                <View style={{ flex: 1 }}>
                  <Txt bold>{row.nickname || L.guest}</Txt>
                  <Txt tone="muted" style={{ fontSize: 12 }}>
                    ★ {rnBadge(row.lifetime)}
                  </Txt>
                </View>
                <View style={{ alignItems: 'flex-end', maxWidth: '32%' }}>
                  <Txt bold style={{ fontSize: 21 }}>
                    {row.count}
                  </Txt>
                  <Txt tone="muted" style={{ fontSize: 11 }}>
                    {L.sumRetired}
                  </Txt>
                </View>
                {row.anchor ? <Txt tone="muted">›</Txt> : null}
              </Press>
            );
          })}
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
          <View style={{ alignItems: 'center' }}>
            <Cup />
          </View>
          <Txt>{L.noBook}</Txt>
          <Awards total={0} />
        </>
      ) : (
        <Txt>{book === null ? (mine ? L.noBook : L.noRows) : L.loading}</Txt>
      )}
    </View>
  );
}

const split = {
  flexDirection: 'row',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 8,
} as const;
function Cup() {
  return (
    <Svg width={84} height={84} viewBox="0 0 40 40" accessible={false}>
      {rnTrophy.map(([fill, d]) => (
        <Path key={d} fill={fill} d={d} />
      ))}
    </Svg>
  );
}
function Awards({ total }: { total: number }) {
  const c = useColors(),
    all = rnAwards(),
    next = all.find((a) => a.n > total);
  return (
    <View style={{ gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line }}>
      <View style={split}>
        <Txt bold style={{ flex: 1 }}>
          {L.rnAwards}
        </Txt>
        <Txt bold>
          {all.filter((a) => a.n <= total).length} / {all.length}
        </Txt>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {all.map((a) => {
          const earned = total >= a.n;
          return (
            <View
              key={a.n}
              style={{
                backgroundColor: earned ? '#154634' : c.surface2,
                padding: 8,
                borderRadius: RADIUS.sm,
                maxWidth: '100%',
                ...(a.n === next?.n ? { borderWidth: 1, borderColor: '#b5893b' } : {}),
              }}
            >
              <Txt style={{ fontSize: 12, ...(earned ? { color: '#ffdf91' } : {}) }}>
                {earned ? '★' : '☆'} {a.n} · {a.title}
              </Txt>
            </View>
          );
        })}
      </View>
      {next ? (
        <>
          <View style={split}>
            <Txt style={{ flex: 1, fontSize: 13 }}>
              {L.rnNext} · {next.title}
            </Txt>
            <Txt bold style={{ fontSize: 13 }}>
              {total} / {next.n}
            </Txt>
          </View>
          <View style={{ height: 7, borderRadius: 5, backgroundColor: c.line }}>
            <View
              style={{
                height: 7,
                borderRadius: 5,
                backgroundColor: '#efb746',
                width: `${(100 * total) / next.n}%`,
              }}
            />
          </View>
        </>
      ) : (
        <Txt bold>{L.rnDone}</Txt>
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
  const [story, setStory] = useState(false),
    [improved, setImproved] = useState(false);
  useEffect(() => {
    if (mine && rankRecord(accountCache.value, owner.rank)) setImproved(true);
  }, [mine, owner.rank]);
  const caption = rankCaption(owner.lifetime, improved);
  async function share() {
    shareStep('numbers', 'click');
    setBusy(true);
    fail(false);
    let uri: string | undefined;
    try {
      if (!(await Sharing.isAvailableAsync())) {
        shareStep('numbers', 'fail');
        fail(true);
        setBusy(false);
        return;
      }
      uri = await captureRef(card, {
        format: 'png',
        result: 'tmpfile',
        ...captureSize(1080, story ? 1920 : 1080),
      });
      shareStep('numbers', 'made');
      if (story) shareStep('numbers', 'story');
      shareStep('numbers', 'sheet');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png' });
      shareStep('numbers', 'returned');
    } catch {
      shareStep('numbers', uri ? 'fail' : 'make_fail');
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
        collapsable={false}
        style={{
          backgroundColor: '#0c352b',
          padding: 16,
          borderRadius: RADIUS.md,
          borderColor: '#bd994e',
          borderWidth: 1,
          gap: 14,
          overflow: 'hidden',
        }}
      >
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            right: -40,
            top: -60,
            bottom: -60,
            flexDirection: 'row',
            gap: 20,
            transform: [{ rotate: '25deg' }],
          }}
        >
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <View key={i} style={{ width: 18, backgroundColor: '#ffffff06' }} />
          ))}
        </View>
        <View style={split}>
          <Txt bold style={{ color: gold, fontSize: 13, letterSpacing: 2, fontStyle: 'italic' }}>
            OFFSIDE
          </Txt>
          <Txt bold style={{ color: gold, fontSize: 13, flexShrink: 1 }}>
            {L.lifetime} #{owner.rank}
          </Txt>
        </View>
        <View style={split}>
          <View style={{ flex: 1, gap: 4 }}>
            <Txt bold style={{ fontSize: 18, color: '#fff' }}>
              {owner.nickname || L.guest}
            </Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Txt bold style={{ color: gold, fontSize: 42 }}>
                {owner.lifetime}
              </Txt>
              <Txt bold style={{ color: '#fff', fontSize: 13, flexShrink: 1 }}>
                {L.rnName}
              </Txt>
            </View>
            <Txt bold style={{ color: gold, fontSize: 13 }}>
              ★ {rnBadge(owner.lifetime)}
            </Txt>
          </View>
          <Cup />
        </View>
        <View style={{ ...split, borderTopWidth: 1, borderColor: '#ffffff38', paddingTop: 11 }}>
          <Txt style={{ color: '#fff', fontSize: 12, flex: 1 }}>{L.firstRn}</Txt>
          <Txt bold style={{ color: '#fff', fontSize: 12 }}>
            {collection.first}
          </Txt>
        </View>
        <Txt style={{ color: '#bee2d3', fontSize: 12 }}>
          {L.sumClubs} {collection.progress} · offside-lab.com
        </Txt>
      </View>
      {mine ? (
        <>
          <Txt bold>★ {caption}</Txt>
          <FormatButtons story={story} busy={busy} change={setStory} />
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ position: 'absolute', left: -10000, top: 0 }}
          >
            <View collapsable={false} ref={card}>
              <ShareFrame kind="numbers" story={story} caption={caption}>
                <View
                  style={{
                    backgroundColor: '#0c352b',
                    height: 540,
                    padding: 32,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 16,
                  }}
                >
                  <Txt bold style={{ fontSize: 21, lineHeight: 26, color: gold }}>
                    OFFSIDE · {L.rnName}
                  </Txt>
                  <Cup />
                  <Txt
                    bold
                    numberOfLines={2}
                    adjustsFontSizeToFit
                    style={{ fontSize: 30, lineHeight: 37, color: '#fff' }}
                  >
                    {owner.nickname || L.guest}
                  </Txt>
                  <Txt bold style={{ fontSize: 82, lineHeight: 102, color: gold }}>
                    {owner.lifetime}
                  </Txt>
                  <Txt bold style={{ fontSize: 24, lineHeight: 30, color: gold }}>
                    ★ {rnBadge(owner.lifetime)}
                  </Txt>
                  <Txt style={{ fontSize: 19, lineHeight: 24, color: '#fff' }}>
                    {L.lifetime} #{owner.rank} · {L.sumClubs} {collection.progress}
                  </Txt>
                  <Txt style={{ fontSize: 16, lineHeight: 20, color: '#fff' }}>
                    {L.firstRn} · {collection.first}
                  </Txt>
                </View>
              </ShareFrame>
            </View>
          </View>
          <Btn kind="primary" disabled={busy} onPress={() => void share()}>
            {L.rnShare}
          </Btn>
        </>
      ) : null}
      {error ? <Txt>{L.shareFailed}</Txt> : null}
      <Awards total={owner.lifetime} />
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
          <View
            key={v.clubId}
            style={{
              ...split,
              backgroundColor: v.count ? '#154634' : c.surface2,
              borderRadius: RADIUS.sm,
              padding: 9,
            }}
          >
            <ClubMark name={rnItemClub(v.clubId)} id={v.clubId} size={22} />
            <Txt style={{ flex: 1, ...(v.count ? { color: '#ffdf91' } : {}) }}>
              {rnItemClub(v.clubId)}
            </Txt>
            <Txt bold style={v.count ? { color: '#ffdf91' } : {}}>
              {v.count}
            </Txt>
          </View>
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
