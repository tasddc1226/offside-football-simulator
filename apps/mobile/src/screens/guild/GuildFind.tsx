// T-11-860 길드 찾기 · 만들기(웹 GuildFind.svelte · GuildCreate.svelte). 목록은 이 탭을 열 때와 필터를 바꿀 때만 부른다(같은
// 조건은 메모 1분, 첫 페이지는 서버 엣지 캐시). 필터를 빨리 바꾸면 늦게 온 옛 응답은 버린다.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  cancelGuildApplication,
  createGuild,
  fetchGuilds,
  joinGuild,
  joinGuildByCode,
  reportGuild,
  type GuildCard,
  type GuildMeResponse,
} from '@offside/app-core/api/guild';
import {
  guildCreateBlockText,
  guildDateTime,
  guildDefaultEmblem,
  guildLevelTag,
  guildModeLabel,
  guildName,
} from '@offside/app-core/guildView';
import { takeGuildWelcomeNext } from '@offside/app-core/guildPromo';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import {
  GUILD_LANGS,
  GUILD_MAX_MEMBERS,
  GUILD_QUERY_MAX,
  type GuildLang,
} from '@offside/contracts/guild';
import { LOCALE_NAMES, getLocale } from '@offside/contracts/i18n';
import { trackFunnel } from '../../analytics';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { TeamLogo } from '../../components/TeamLogo';
import { toast } from '../../game/host';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Pill, Row, Txt } from '../../ui';
import { Opt } from '../../ui/bits';
import { PopSheet } from '../../ui/PopSheet';
import { TextBox, confirmAsync } from '../board/parts';
import { GuildForm, type GuildFormValue } from './GuildForm';
import { MoreButton } from './GuildTabs';

type Done<T> = { ok: true; data: T } | { ok: false; error: { message: string } };
const locale = getLocale();
const startLang = (GUILD_LANGS as readonly string[]).includes(locale)
  ? (locale as GuildLang)
  : null;

export function GuildFind({
  me,
  onchange,
  oncreate,
}: {
  me: GuildMeResponse;
  onchange: () => void;
  oncreate: () => void;
}) {
  const c = useColors();
  const [lang, setLang] = useState<GuildLang | ''>(startLang ?? '');
  const [q, setQ] = useState('');
  // T-11-950 홈 신규 환영 추천 카드로 들어오면 '신규 환영만'을 켠 채 시작한다.
  const [welcome, setWelcome] = useState(() => takeGuildWelcomeNext());
  const [items, setItems] = useState<GuildCard[]>([]);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [menu, setMenu] = useState<GuildCard | null>(null);
  const [langOpen, setLangOpen] = useState(false);
  const seq = useRef(0);
  const itemsRef = useRef<GuildCard[]>([]);

  async function load(next = 0, f = { lang, q, welcome }) {
    if (next > 0 && loadingMore) return;
    const mine = next === 0 ? ++seq.current : seq.current;
    if (next === 0) setStatus('loading');
    else setLoadingMore(true);
    const r = await fetchGuilds({
      lang: f.lang || undefined,
      q: f.q,
      welcome: f.welcome,
      page: next,
    });
    if (next > 0) setLoadingMore(false);
    if (mine !== seq.current) return;
    if (!r.ok) {
      if (next === 0) setStatus('error');
      else toast(r.error.message);
      return;
    }
    const seen = new Set(next === 0 ? [] : itemsRef.current.map((g) => g.id));
    const merged = [
      ...(next === 0 ? [] : itemsRef.current),
      ...r.data.items.filter((g) => !seen.has(g.id)),
    ];
    itemsRef.current = merged;
    setItems(merged);
    setMore(r.data.more);
    setPage(next);
    setStatus('ready');
  }
  useEffect(() => {
    void load();
    // 처음 열 때 한 번. 필터는 바꿀 때 직접 부른다.
  }, []);

  // T-11-891 이미 길드에 있으면(내 길드 정보 탭의 '다른 길드 보기') 목록 · 검색 · 필터만 보여 준다. 한 사람 한 길드라 가입 · 신청 ·
  // 초대 코드 · 만들기는 그리지 않는다(서버도 GUILD_JOINED로 막는다).
  const inGuild = !!me.guild;
  // T-11-892 로그인하지 않은 구단주도 목록 · 검색 · 필터는 본다(가이드 '길드 목록은 누구나 볼 수 있다'). 가입할 수 없는 상태(이미 길드에
  // 있거나 로그인하지 않음)에서는 가입 · 신청 · 초대 코드 · 만들기를 그리지 않는다. 로그인 안내는 Guild.tsx가 위에 둔다.
  const locked = inGuild || !me.owner;
  // 신청한 뒤 길드가 바로 가입으로 바뀌었으면 '신청함' 대신 가입 버튼을 보인다(T-11-972).
  const applied = (g: GuildCard) =>
    g.joinMode !== 'open' && me.applications.some((a) => a.guildId === g.id);
  function joined() {
    trackFunnel({ kind: 'guild', action: 'join' });
    return L.joined;
  }

  async function act<T>(p: Promise<Done<T>>, done: string | ((d: T) => string)) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    if (!r.ok) return toast(r.error.message);
    toast(typeof done === 'function' ? done(r.data) : done);
    onchange();
  }
  async function report(g: GuildCard) {
    if (!(await confirmAsync(L.reportConfirm))) return;
    setBusy(true);
    const r = await reportGuild(g.id);
    setBusy(false);
    setMenu(null);
    toast(r.ok ? L.reported : r.error.message);
  }
  const pickLang = (l: GuildLang | '') => {
    setLang(l);
    setLangOpen(false);
    void load(0, { lang: l, q, welcome });
  };
  const showAll = () => {
    setLang('');
    setWelcome(false);
    setQ('');
    void load(0, { lang: '', q: '', welcome: false });
  };

  return (
    <>
      {inGuild ? (
        <Txt v="sm" tone="muted" style={{ paddingHorizontal: 4 }} testID="guild-browse-note">
          {L.browseNote}
        </Txt>
      ) : (
        <Txt v="sm" tone="muted" style={{ paddingHorizontal: 4 }} testID="guild-intro-line">
          {`${L.findIntro({ max: GUILD_MAX_MEMBERS })} ${L.leagueSoon}`}
        </Txt>
      )}
      {!locked && me.cooldownUntil ? (
        <Txt v="sm" tone="muted" testID="guild-cooldown">
          {L.cooldown({ at: guildDateTime(me.cooldownUntil) })}
        </Txt>
      ) : null}
      {!locked && me.applications.length ? (
        <Card testID="guild-apps">
          <Txt v="h3">{L.myApps}</Txt>
          {me.applications.map((a) => (
            <Row key={a.guildId} gap={8} wrap={false}>
              <TeamLogo logo={a.emblem} name={a.name ?? L.hiddenName} size={32} decorative />
              <Txt style={{ flex: 1 }} numberOfLines={1}>
                {a.name ?? L.hiddenName}
              </Txt>
              <Btn
                sm
                testID="guild-cancel-app"
                disabled={busy}
                onPress={() => void act(cancelGuildApplication(a.guildId), L.canceled)}
              >
                {L.cancelApp}
              </Btn>
            </Row>
          ))}
        </Card>
      ) : null}

      <Card testID="guild-find">
        <Row gap={8} wrap={false}>
          <TextBox
            style={{ flex: 1 }}
            placeholder={L.searchPh}
            accessibilityLabel={L.searchAria}
            maxLength={GUILD_QUERY_MAX}
            value={q}
            onChangeText={setQ}
            returnKeyType="search"
            onSubmitEditing={() => void load()}
            testID="guild-q"
          />
          <Btn testID="guild-search" onPress={() => void load()}>
            {L.search}
          </Btn>
        </Row>
        <Row gap={8}>
          <Btn
            sm
            testID="guild-lang"
            accessibilityLabel={`${L.langLabel}: ${lang ? LOCALE_NAMES[lang] : L.langAll}`}
            onPress={() => setLangOpen(true)}
          >
            <Txt v="sm" bold>{`${L.langLabel} · ${lang ? LOCALE_NAMES[lang] : L.langAll}`}</Txt>
            <Svg width={14} height={14} viewBox="0 0 24 24" accessible={false}>
              <Path
                d="m6 9 6 6 6-6"
                stroke={c.ink}
                strokeWidth={2}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Btn>
          <Opt
            selected={welcome}
            onPress={() => {
              setWelcome(!welcome);
              void load(0, { lang, q, welcome: !welcome });
            }}
            testID="guild-welcome"
          >
            <Txt v="sm">{L.welcomeOnly}</Txt>
          </Opt>
        </Row>
        <LoadState status={status} failText={L.loadFail} retry={() => void load()} rows={4}>
          {!items.length ? (
            <View testID="guild-empty" style={{ gap: 10, alignItems: 'flex-start' }}>
              <Txt v="sm" tone="muted">
                {L.empty}
              </Txt>
              <Row gap={8}>
                {lang || welcome || q ? (
                  <Btn testID="guild-all-langs" onPress={showAll}>
                    {L.emptyAllLangs}
                  </Btn>
                ) : null}
                {locked ? null : (
                  <Btn kind="primary" testID="guild-empty-create" onPress={oncreate}>
                    {L.createTitle}
                  </Btn>
                )}
              </Row>
            </View>
          ) : (
            <View testID="guild-list" style={{ gap: 12 }}>
              {items.map((g) => (
                <View key={g.id} testID={`guild-card-${g.id}`} style={{ gap: 6 }}>
                  <Row gap={10} wrap={false}>
                    <TeamLogo logo={g.emblem} name={guildName(g)} size={44} decorative />
                    <View style={{ flex: 1, gap: 2 }}>
                      {/* T-11-929 레벨은 서버가 실을 때만(밸런스 guildLevel). */}
                      <Row gap={6}>
                        <Txt bold>{guildName(g)}</Txt>
                        {g.level !== undefined ? <Pill>{guildLevelTag(g)}</Pill> : null}
                      </Row>
                      <Txt v="xs" tone="muted">
                        {`${L.members({ n: g.members, max: g.max })} · ${L.active({ n: g.active })} · ${LOCALE_NAMES[g.lang]}`}
                      </Txt>
                    </View>
                    {/* 내 길드는 목록에서 신고하지 않는다(메뉴가 신고뿐이다). 신고는 로그인한 구단주만 한다(T-11-892). */}
                    {g.id === me.guild?.id || !me.owner ? null : (
                      <MoreButton
                        label={L.cardMenu({ name: guildName(g) })}
                        testID="guild-card-menu"
                        onPress={() => setMenu(g)}
                      />
                    )}
                  </Row>
                  {g.intro ? <Txt v="sm">{g.intro}</Txt> : null}
                  <Row gap={8} wrap={false}>
                    <Txt v="xs" tone="muted" style={{ flex: 1 }}>
                      {guildModeLabel(g.joinMode)}
                      {g.welcomeNew ? (
                        <Txt v="xs" tone="good" bold>
                          {` · ${L.welcomeTag}`}
                        </Txt>
                      ) : null}
                    </Txt>
                    {locked ? (
                      // 가입한 상태에서는 가입 · 신청 버튼이 없다. 내 길드만 표시한다.
                      g.id === me.guild?.id ? (
                        <Pill tone="good">{L.myGuildTag}</Pill>
                      ) : null
                    ) : applied(g) ? (
                      <Pill>{L.applied}</Pill>
                    ) : g.joinMode !== 'invite' ? (
                      <Btn
                        sm
                        kind="primary"
                        testID="guild-join"
                        disabled={busy || g.members >= g.max || !!me.cooldownUntil}
                        onPress={() =>
                          void act(joinGuild(g.id), (d) =>
                            d.state === 'joined' ? joined() : L.appliedToast,
                          )
                        }
                      >
                        {g.members >= g.max ? L.full : g.joinMode === 'open' ? L.join : L.apply}
                      </Btn>
                    ) : null}
                  </Row>
                </View>
              ))}
              {more ? (
                <Btn
                  block
                  testID="guild-more"
                  disabled={loadingMore}
                  onPress={() => void load(page + 1)}
                >
                  {L.more}
                </Btn>
              ) : null}
            </View>
          )}
        </LoadState>
      </Card>

      {locked ? null : (
        <Card testID="guild-code">
          <Txt v="h3">{L.codeTitle}</Txt>
          <Row gap={8} wrap={false}>
            <TextBox
              style={{ flex: 1 }}
              placeholder={L.codePh}
              accessibilityLabel={L.codeTitle}
              maxLength={12}
              autoCapitalize="characters"
              autoCorrect={false}
              value={code}
              onChangeText={setCode}
              returnKeyType="go"
              onSubmitEditing={() => {
                // T-11-861 엔터도 가입 버튼과 같은 길로(guild_join 계측 · 진행 중 다시 누르기 막기).
                if (!busy && code.trim() && !me.cooldownUntil)
                  void act(joinGuildByCode(code.trim()), joined);
              }}
              testID="guild-code-input"
            />
            <Btn
              testID="guild-code-join"
              disabled={busy || !code.trim() || !!me.cooldownUntil}
              onPress={() => void act(joinGuildByCode(code.trim()), joined)}
            >
              {L.codeJoin}
            </Btn>
          </Row>
        </Card>
      )}

      {menu ? (
        <PopSheet
          label={L.cardMenu({ name: guildName(menu) })}
          onClose={() => setMenu(null)}
          testID="guild-card-sheet"
        >
          <View style={{ gap: 8 }}>
            <Txt bold>{guildName(menu)}</Txt>
            <Btn
              kind="danger"
              testID="guild-report"
              disabled={busy}
              onPress={() => void report(menu)}
            >
              {L.reportGuild}
            </Btn>
            <Btn onPress={() => setMenu(null)}>{L.cancel}</Btn>
          </View>
        </PopSheet>
      ) : null}
      {langOpen ? (
        <PopSheet
          label={L.langSheetTitle}
          onClose={() => setLangOpen(false)}
          testID="guild-lang-sheet"
        >
          <View style={{ gap: 6 }}>
            <Txt bold>{L.langSheetTitle}</Txt>
            {(['', ...GUILD_LANGS] as const).map((l) => (
              <Opt
                key={l || 'all'}
                selected={lang === l}
                onPress={() => pickLang(l)}
                testID={`guild-lang-${l || 'all'}`}
              >
                <Txt>{l ? LOCALE_NAMES[l] : L.langAll}</Txt>
              </Opt>
            ))}
          </View>
        </PopSheet>
      ) : null}
    </>
  );
}

export function GuildCreate({ me, onchange }: { me: GuildMeResponse; onchange: () => void }) {
  const block = guildCreateBlockText(me.createBlock, me.cooldownUntil);
  const start: GuildFormValue = {
    name: '',
    intro: '',
    lang: startLang ?? 'ko',
    joinMode: 'open',
    welcomeNew: true,
    emblem: guildDefaultEmblem(''),
  };
  async function create(v: GuildFormValue) {
    const r = await createGuild(v);
    if (!r.ok) return toast(r.error.message);
    trackFunnel({ kind: 'guild', action: 'create' });
    toast(L.created);
    onchange();
  }
  return (
    <Card testID="guild-create">
      <Txt v="h3">{L.createTitle}</Txt>
      {block ? (
        <Txt v="sm" tone="muted" testID="guild-create-block">
          {block}
        </Txt>
      ) : (
        <GuildForm value={start} submit={L.create} create onsubmit={create} />
      )}
    </Card>
  );
}
