// T-11-971 감독 커리어 엔딩 크레딧(웹 ManagerCredits.svelte). 커리어가 끝나는 순간 감독 화면이 열고, 감독 카드에서 다시 본다.
// 선수 은퇴 리포트(LegendReport)의 필름 바탕 · 장면 조각 · 마지막 휘슬 · 커리어 재생을 그대로 쓰고, 이미 받은 감독 결과만
// 그린다(서버 요청 없음).
import { RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { useSnapshot } from 'valtio';
import { NATION_BY_CODE, flagOf } from '@offside/contracts/nations';
import { FORMATION_IDS } from '@offside/contracts/owner-team';
import { bestFormation } from '@offside/app-core/managerCard';
import {
  managerCreditScenes,
  seasonsText,
  spanText,
  type ManagerCredits as Credits,
} from '@offside/app-core/managerCredits';
import { gradeTier } from '@offside/app-core/reveal';
import { legendText as L } from '@offside/app-core/i18n/ko/legend';
import { managerText as M } from '@offside/app-core/i18n/ko/manager';
import { manager3Text as T } from '@offside/app-core/i18n/ko/manager3';
import { managerCreditsText as C } from '@offside/app-core/i18n/ko/managerCredits';
import { avatarWidth, managerAvatarSpec } from '@offside/game/avatar';
import { tn } from '@offside/game/i18n/names';
import { endingDesc, endingName, leagueName, specialName, styleName } from '@offside/game/manager';
import { M3_ATTRS, squadDisplayName } from '@offside/game/manager3';
import { RevealGrade } from '../../components/RevealFx';
import { go, goBack } from '../../game/nav';
import { playSfx } from '../../platform/sfx';
import { appState, prefs } from '../../store';
import { DISPLAY, rem } from '../../theme/type';
import { Btn } from '../../ui';
import { ClubMark } from '../../ui/ClubBadge';
import { PixelAvatar } from '../../ui/PixelAvatar';
import { Topbar } from '../../ui/Topbar';
import { CreditDock } from '../retired/CreditDock';
import { CreditScreen, Pop, Reveal, useRevealed } from '../retired/credit';
import { FilmBackdrop, FilmPill, FText, H2, Kicker, useFilm } from '../retired/film';
import {
  Chapter,
  ChStat,
  EventLine,
  Finale,
  RollLine,
  ScrollCue,
  Stat,
} from '../retired/filmParts';

const leave = () => goBack(() => go('manager'));

export default function ManagerCredits() {
  const c = useSnapshot(appState).managerCredits as Credits | null;
  return (
    <CreditScreen overlay={<CreditDock play={!!c} onBack={leave} />}>
      <Topbar />
      {c ? (
        <>
          <Film c={c} />
          {c.pending ? (
            <Btn block kind="primary" testID="manager-credits-done" onPress={leave}>
              {C.toCard}
            </Btn>
          ) : null}
          {/* 떠 있는 버튼 줄이 마지막 버튼을 가리지 않게 */}
          <View style={{ height: 48 }} />
        </>
      ) : null}
    </CreditScreen>
  );
}

function Film({ c }: { c: Credits }) {
  const f = useFilm();
  const { width, height } = useWindowDimensions();
  const { motionOK: playing } = useSnapshot(prefs);
  const s = useMemo(() => managerCreditScenes(c), [c]);
  const avatar = useMemo(
    () => managerAvatarSpec(c.careerId, c.faceAge, c.look),
    [c.careerId, c.faceAge, c.look],
  );
  useEffect(() => {
    if (c.fresh) playSfx('fulltime');
  }, [c.fresh]);
  const [seen, setSeen] = useState({ highlights: false, scrolled: false });
  const scrolled = () => setSeen((x) => (x.scrolled ? x : { ...x, scrolled: true }));
  const r = c.result;
  const country = c.nation ? NATION_BY_CODE.get(c.nation) : undefined;
  const attrs = r.v3?.attrs;
  const topAttrs = attrs ? [...M3_ATTRS].sort((a, b) => attrs[b] - attrs[a]).slice(0, 2) : [];
  const topFormation = bestFormation(r);
  const youth = r.v3?.youthStars ?? 0;
  const nameSize = Math.min(rem(4.5), Math.max(rem(2.75), width * 0.14));
  const row = {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  } as const;

  return (
    <FilmBackdrop>
      <Reveal now style={{ minHeight: height - 170, justifyContent: 'center', paddingVertical: 8 }}>
        <View
          testID="credit-manager"
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            flexGrow: 1,
            paddingBottom: playing ? 72 : 0,
          }}
        >
          <PixelAvatar spec={avatar} width={avatarWidth(width)} />
          <Kicker>Full Time</Kicker>
          <FText
            accessibilityRole="header"
            center
            style={{
              fontFamily: DISPLAY[700],
              fontSize: nameSize,
              lineHeight: nameSize * 0.95,
              letterSpacing: -nameSize * 0.01,
              marginTop: 4,
            }}
          >
            {country ? (
              <Text style={{ fontSize: nameSize * 0.6 }}>{`${flagOf(country.code)} `}</Text>
            ) : null}
            {c.name}
          </FText>
          <FText tone="muted" size={0.875} center>
            {[
              C.role,
              M.seasons({ n: r.seasons }),
              c.age !== null ? C.endedAge({ age: c.age }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </FText>
          <Pop on={playing} delay={1500} style={row}>
            <FilmPill gold>{endingName(r.ending)}</FilmPill>
            {s.winRate !== null ? <FilmPill>{C.winRate({ pct: s.winRate })}</FilmPill> : null}
            {r.v3 ? <FilmPill>{T.licenseLabel({ license: r.v3.license })}</FilmPill> : null}
          </Pop>
          {s.clubs.length ? (
            <Pop on={playing} delay={1500} style={{ marginTop: 8 }}>
              <View
                accessible
                accessibilityLabel={`${C.journeyTitle}: ${s.clubs.map(tn).join(', ')}`}
                style={{ ...row, rowGap: 10, columnGap: 4 }}
              >
                {s.clubs.map((club, i) => (
                  <View key={club} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    {i ? (
                      <FText tone="muted" size={1} style={{ marginBottom: 16 }}>
                        ›
                      </FText>
                    ) : null}
                    <View style={{ width: 64, alignItems: 'center', gap: 4 }}>
                      <ClubMark name={club} size={34} />
                      <FText tone="muted" size={0.6875} numberOfLines={1}>
                        {tn(club)}
                      </FText>
                    </View>
                  </View>
                ))}
              </View>
            </Pop>
          ) : null}
          <Reveal
            onSeen={() => setSeen((x) => ({ ...x, highlights: true }))}
            testID="credit-highlights"
            style={{ alignSelf: 'stretch', marginTop: 18 }}
          >
            <View
              accessibilityLabel={L.statsLabel}
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                borderTopWidth: 1,
                borderBottomWidth: 1,
                borderColor: f.line,
                paddingVertical: 18,
                rowGap: 18,
              }}
            >
              {s.stats.map(([label, value]) => (
                <Stat
                  key={label}
                  label={label}
                  value={value}
                  run={seen.highlights}
                  playing={playing}
                />
              ))}
            </View>
          </Reveal>
          {!s.chapters.length ? (
            <FText tone="muted" size={0.8125} center>
              {M.seasonLogNone}
            </FText>
          ) : null}
          {playing && !seen.scrolled ? <ScrollCue text={C.scrollCue} /> : null}
        </View>
      </Reveal>

      {s.chapters.length ? (
        <>
          <Reveal onSeen={scrolled} testID="credit-journey" style={{ marginBottom: -20 }}>
            <Head kicker="The Journey" title={C.journeyTitle} />
          </Reveal>
          <View>
            {s.chapters.map((ch, i) => (
              <Reveal key={i} testID={`credit-journey-${i}`}>
                <Chapter last={i === s.chapters.length - 1}>
                  <FText display={600} size={1.125} tone="gold" ls={0.06}>
                    {spanText(ch)}
                  </FText>
                  <View
                    accessibilityRole="header"
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      marginTop: 2,
                      marginBottom: 4,
                    }}
                  >
                    <ClubMark name={ch.club} size={24} />
                    <FText display={700} size={2} lh={1.05} style={{ flexShrink: 1 }}>
                      {tn(ch.club)}
                    </FText>
                  </View>
                  <FText tone="muted" size={0.8125}>
                    {[ch.leagues.map(leagueName).join(' → '), M.seasons({ n: ch.seasons })]
                      .filter(Boolean)
                      .join(' · ')}
                  </FText>
                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      columnGap: 14,
                      rowGap: 4,
                      marginTop: 8,
                    }}
                  >
                    <ChStat n={ch.w} label={M.tallyW} />
                    <ChStat n={ch.d} label={M.tallyD} />
                    <ChStat n={ch.l} label={M.tallyL} />
                  </View>
                  {ch.events.length ? (
                    <View style={{ gap: 8, marginTop: 14 }}>
                      {ch.events.map((e, j) => (
                        <EventLine
                          key={e.text}
                          kind={e.kind}
                          text={e.text}
                          n={e.seasons.length}
                          when={seasonsText(e.seasons)}
                          j={j}
                        />
                      ))}
                    </View>
                  ) : null}
                </Chapter>
              </Reveal>
            ))}
          </View>
        </>
      ) : null}

      {s.best ? (
        <Reveal testID="credit-best">
          <View style={{ alignItems: 'center', gap: 10 }}>
            <Head kicker="Best Season" title={C.bestTitle} />
            <ClubMark name={s.best.club} size={48} />
            <FText display={700} size={2} lh={1.05} center>
              {tn(s.best.club)}
            </FText>
            <FText tone="muted" size={0.875} center>
              {[seasonsText([s.best.n]), s.best.league ? leagueName(s.best.league) : null]
                .filter(Boolean)
                .join(' · ')}
            </FText>
            <FText tone="muted" size={0.875} center>
              {`${C.bestRank({ rank: s.best.rank, teams: s.best.teams })} · ${M.record({ w: s.best.w, d: s.best.d, l: s.best.l })}`}
            </FText>
            {s.best.badges.length ? (
              <View style={row}>
                {s.best.badges.map((t) => (
                  <FilmPill key={t} gold>
                    {t}
                  </FilmPill>
                ))}
              </View>
            ) : null}
          </View>
        </Reveal>
      ) : null}

      {s.honours.length ? (
        <Reveal testID="credit-honours">
          <View style={{ gap: 10 }}>
            <Head kicker="Honours" title={C.honoursTitle} />
            {s.honours.map((h, i) => (
              <RollLine key={h.name} name={h.name} n={h.n} when={h.when} i={i} />
            ))}
          </View>
        </Reveal>
      ) : null}

      <Reveal onSeen={scrolled} testID="credit-tactics">
        <View style={{ alignItems: 'center', gap: 10 }}>
          <Head kicker="The Playbook" title={C.tacticsTitle} />
          <Tiles
            list={FORMATION_IDS.map((k) => ({
              label: k,
              value: M.mastery({ grade: r.mastery[k] }),
              top: k === topFormation,
            }))}
          />
          <FText tone="muted" size={0.875} center>
            {`${M.style} ${styleName(r.style)} · ${M.specials} ${
              r.specials.length ? r.specials.map(specialName).join(' · ') : M.noSpecials
            }`}
          </FText>
          {attrs ? (
            <>
              <Kicker style={{ marginTop: 16 }}>{C.attrsTitle}</Kicker>
              <Tiles
                list={M3_ATTRS.map((k) => ({
                  label: T[`attr_${k}`],
                  value: String(attrs[k]),
                  top: topAttrs.includes(k),
                }))}
              />
            </>
          ) : null}
        </View>
      </Reveal>

      {c.stars.length || youth ? (
        <Reveal testID="credit-players">
          <View style={{ gap: 10 }}>
            <Head kicker="The Squad" title={C.playersTitle} />
            {c.stars.length ? (
              <FText tone="muted" size={0.8125} center>
                {C.playersNote}
              </FText>
            ) : null}
            {c.stars.map((p, i) => (
              <RollLine key={p.name} name={squadDisplayName(p.name)} when={C.starLine(p)} i={i} />
            ))}
            {youth ? (
              <FText tone="muted" size={0.8125} center style={{ marginTop: 8 }}>
                {C.youth({ n: youth })}
              </FText>
            ) : null}
          </View>
        </Reveal>
      ) : null}

      <Reveal testID="credit-grade">
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Kicker>Manager Card</Kicker>
          <FText tone="muted" size={0.9375} center>
            {C.gradeTitle}
          </FText>
          {c.fresh ? (
            <Grade grade={r.grade} />
          ) : (
            <FText tone="gold" display={700} size={4} lh={1}>
              {r.grade}
            </FText>
          )}
          <FText tone="muted" size={0.9375} center>
            {endingDesc(r.ending)}
          </FText>
        </View>
      </Reveal>

      <Reveal id="finale" testID="credit-finale">
        <Finale name={c.name} age={c.age} club={s.lastClub} />
      </Reveal>
    </FilmBackdrop>
  );
}

function Head({ kicker, title }: { kicker: ReactNode; title: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Kicker>{kicker}</Kicker>
      <H2>{title}</H2>
    </View>
  );
}

/** 등급 공개 연출 — 장면이 화면에 올라온 뒤 시작한다. */
function Grade({ grade }: { grade: string }) {
  const f = useFilm();
  const run = useRevealed();
  return (
    <RevealGrade
      grade={grade}
      text={grade}
      tier={gradeTier(grade)}
      run={run}
      testID="manager-credits-grade"
      hotColor={f.gold}
      style={{ color: f.gold, fontFamily: DISPLAY[700], fontSize: rem(4), lineHeight: rem(4) }}
    />
  );
}

/** 세 칸씩 놓는 이름 · 값 칸(웹 .film-attrs.mc-three). top은 금색. */
function Tiles({ list }: { list: { label: string; value: string; top: boolean }[] }) {
  const f = useFilm();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'stretch', margin: -3 }}>
      {list.map((x) => (
        <View key={x.label} style={{ width: '33.333%', padding: 3 }}>
          <View
            style={{
              flexGrow: 1,
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
              paddingVertical: 8,
              paddingHorizontal: 2,
              borderRadius: RADIUS.sm,
              borderWidth: 1,
              borderColor: x.top ? f.gold : f.line,
              backgroundColor: 'rgba(238,244,239,0.05)',
            }}
          >
            <FText tone="muted" size={0.6875} lh={1.35} center>
              {x.label}
            </FText>
            <FText display={700} size={1.375} lh={1.05} center tone={x.top ? 'gold' : 'ink'}>
              {x.value}
            </FText>
          </View>
        </View>
      ))}
    </View>
  );
}
