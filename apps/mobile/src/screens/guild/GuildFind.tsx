// T-11-860 길드 찾기 · 만들기(웹 GuildFind.svelte · GuildCreate.svelte). 목록은 이 탭을 열 때와 필터를 바꿀 때만 부른다(같은
// 조건은 메모 1분, 첫 페이지는 서버 엣지 캐시). 필터를 빨리 바꾸면 늦게 온 옛 응답은 버린다.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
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
import { kstDateTime } from '@offside/app-core/boardText';
import {
  guildCreateBlockText,
  guildDefaultEmblem,
  guildModeLabel,
  guildName,
} from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { GUILD_LANGS, GUILD_QUERY_MAX, type GuildLang } from '@offside/contracts/guild';
import { LOCALE_NAMES, getLocale } from '@offside/contracts/i18n';
import { trackFunnel } from '../../analytics';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { TeamLogo } from '../../components/TeamLogo';
import { toast } from '../../game/host';
import { Btn, Card, Pill, Row, Txt } from '../../ui';
import { Opt } from '../../ui/bits';
import { TextBox, confirmAsync } from '../board/parts';
import { GuildForm, type GuildFormValue } from './GuildForm';

type Done<T> = { ok: true; data: T } | { ok: false; error: { message: string } };
const locale = getLocale();
const startLang = (GUILD_LANGS as readonly string[]).includes(locale)
  ? (locale as GuildLang)
  : null;

export function GuildFind({ me, onchange }: { me: GuildMeResponse; onchange: () => void }) {
  const [lang, setLang] = useState<GuildLang | ''>(startLang ?? '');
  const [q, setQ] = useState('');
  const [welcome, setWelcome] = useState(false);
  const [items, setItems] = useState<GuildCard[]>([]);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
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

  const applied = (id: string) => me.applications.some((a) => a.guildId === id);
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
    toast(r.ok ? L.reported : r.error.message);
  }
  const pickLang = (l: GuildLang | '') => {
    setLang(l);
    void load(0, { lang: l, q, welcome });
  };

  return (
    <>
      {me.cooldownUntil ? (
        <Txt v="sm" tone="muted" testID="guild-cooldown">
          {L.cooldown({ at: kstDateTime(me.cooldownUntil) })}
        </Txt>
      ) : null}
      {me.applications.length ? (
        <Card testID="guild-apps">
          <Txt bold>{L.myApps}</Txt>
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
        <Row gap={6}>
          {(['', ...GUILD_LANGS] as const).map((l) => (
            <Opt
              key={l || 'all'}
              selected={lang === l}
              onPress={() => pickLang(l)}
              testID={`guild-lang-${l || 'all'}`}
              style={{ minHeight: 36, paddingVertical: 6 }}
            >
              <Txt v="sm">{l ? LOCALE_NAMES[l] : L.langAll}</Txt>
            </Opt>
          ))}
          <Opt
            selected={welcome}
            onPress={() => {
              setWelcome(!welcome);
              void load(0, { lang, q, welcome: !welcome });
            }}
            testID="guild-welcome"
            style={{ minHeight: 36, paddingVertical: 6 }}
          >
            <Txt v="sm">{L.welcomeOnly}</Txt>
          </Opt>
        </Row>
        <LoadState status={status} failText={L.loadFail} retry={() => void load()} rows={4}>
          {!items.length ? (
            <Txt v="sm" tone="muted" testID="guild-empty">
              {L.empty}
            </Txt>
          ) : (
            <View testID="guild-list" style={{ gap: 12 }}>
              {items.map((g) => (
                <View
                  key={g.id}
                  testID={`guild-card-${g.id}`}
                  style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}
                >
                  <TeamLogo logo={g.emblem} name={guildName(g)} size={44} decorative />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Row gap={6}>
                      <Txt bold>{guildName(g)}</Txt>
                      {g.welcomeNew ? <Pill tone="good">{L.welcomeTag}</Pill> : null}
                    </Row>
                    {g.intro ? <Txt v="sm">{g.intro}</Txt> : null}
                    <Txt v="xs" tone="muted">
                      {`${L.members({ n: g.members, max: g.max })} · ${L.active({ n: g.active })} · ${guildModeLabel(g.joinMode)} · ${LOCALE_NAMES[g.lang]}`}
                    </Txt>
                  </View>
                  <View style={{ gap: 4, alignItems: 'flex-end' }}>
                    {applied(g.id) ? (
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
                    <Btn
                      sm
                      kind="ghost"
                      testID="guild-report"
                      disabled={busy}
                      onPress={() => void report(g)}
                    >
                      {L.report}
                    </Btn>
                  </View>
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

      <Card testID="guild-code">
        <Txt bold>{L.codeTitle}</Txt>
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
    </>
  );
}

export function GuildCreate({ me, onchange }: { me: GuildMeResponse; onchange: () => void }) {
  const block = guildCreateBlockText(me.createBlock);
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
      <Txt bold>{L.createTitle}</Txt>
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
