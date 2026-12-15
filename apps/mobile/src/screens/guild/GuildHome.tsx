// T-11-860 내 길드(웹 GuildHome.svelte): 탭(채팅 · 길드원 · 미션 · 정보)이 맨 위. 모든 탭이 채팅과 같은 화면 전체 틀(위 머리 줄
// GuildTop, 그 아래 탭, 아래 바 없음)이라 탭을 바꿔도 탭 줄 자리가 그대로다(T-11-860h). 채팅 아닌 탭은 본문만 스크롤한다.
// 지난주 미션 보상은 미션 탭 맨 위에만 띠로 두고 다른 탭에서는 미션 탭 배지로 알린다(미션 탭이 없으면 채팅 아닌 탭 위에 띠). 길드원 카드(공개 길드 페이지, 메모 1분)는
// 길드원 탭을 열 때만, 채팅 소켓은 채팅 탭이 열려 있는 동안만 쓴다. 탭 상태는 Guild.tsx가 갖는다(채팅 전체 화면 전환).
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clearApiCache } from '@offside/app-core/api/client';
import { guildChatSeen, unreadBadge } from '@offside/app-core/api/friendPending';
import { useSnapshot } from 'valtio';
import {
  fetchGuildPage,
  kickGuildMember,
  leaveGuild,
  patchGuild,
  reviewGuildApplication,
  setGuildRole,
  tidyGuildMembers,
  type GuildMember,
  type GuildMeResponse,
  type GuildPageResponse,
} from '@offside/app-core/api/guild';
import {
  GUILD_SORTS,
  guildSeenText,
  guildDateTime,
  guildLastRankText,
  guildLevelTag,
  guildLevelView,
  guildModeLabel,
  guildName,
  guildRanked,
  guildRoleLabel,
  guildSortLabel,
  guildTidyDoneText,
  guildTidyTargets,
  type GuildSort,
} from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { hofStart } from '@offside/app-core/state';
import { GUILD_IDLE_DAYS, guildCan, type GuildRole } from '@offside/contracts/guild';
import { LOCALE_NAMES } from '@offside/contracts/i18n';
import { lastClosedSeason } from '@offside/contracts/service-seasons';
import { trackFunnel } from '../../analytics';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { TeamLogo } from '../../components/TeamLogo';
import { TierBadge } from '../../components/TierBadge';
import { toast } from '../../game/host';
import { go } from '../../game/nav';
import { appState } from '../../store';
import { alpha } from '../../theme/colors';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Pill, Press, Row, Txt } from '../../ui';
import { PopSheet } from '../../ui/PopSheet';
import { TabOpt, confirmAsync } from '../board/parts';
import { GuildChat } from './GuildChat';
import { GuildMission } from './GuildMission';
import { GuildRank } from './GuildRank';
import { GuildForm, type GuildFormValue } from './GuildForm';
import { GuildTabs, MoreButton } from './GuildTabs';
import { GuildTop } from './GuildTop';

export type GuildHomeTab = 'chat' | 'members' | 'mission' | 'manage' | 'rank';

type Done<D = unknown> = { ok: true; data: D } | { ok: false; error: { message: string } };
const tierSeason = lastClosedSeason(new Date().toISOString()) ?? 0;

export function GuildHome({
  me,
  tab,
  onTab,
  onchange,
  onBrowse,
}: {
  me: GuildMeResponse;
  tab: GuildHomeTab;
  onTab: (t: GuildHomeTab) => void;
  onchange: () => void;
  onBrowse: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const g = me.guild!;
  const role = g.role;
  const [inviteOpen, setInviteOpen] = useState(false);
  const [page, setPage] = useState<GuildPageResponse | null>(null);
  const [pageStatus, setPageStatus] = useState<LoadStatus>('loading');
  const [sort, setSort] = useState<GuildSort>('ovr');
  const [picked, setPicked] = useState<GuildMember | null>(null);
  const [busy, setBusy] = useState(false);
  // T-11-929 순위 탭을 보던 중 다시 받은 상태에 rankOpen이 없으면 채팅으로 돌린다. 레벨 · 경험치 · 지난주 순위는 서버가 실을 때만.
  const shown: GuildHomeTab = tab === 'rank' && !me.rankOpen ? 'chat' : tab;
  const { guildChat } = useSnapshot(appState);
  // T-11-944 채팅 탭을 열면 읽은 것으로 본다(서버는 소켓을 열 때 · 닫을 때 적는다). 다음 확인은 메모 대신 새 수를 받는다.
  useEffect(() => {
    if (shown !== 'chat') return;
    if (appState.guildChat) appState.guildChat = 0;
    return () => guildChatSeen();
  }, [shown]);
  const lvTag = guildLevelTag(g);
  const lvView = guildLevelView(g);
  const lastRank = guildLastRankText(g, me.rankOpen);

  async function loadPage() {
    setPageStatus('loading');
    const r = await fetchGuildPage(g.id);
    if (r.ok) {
      setPage(r.data);
      setPageStatus('ready');
    } else setPageStatus('error');
  }
  useEffect(() => {
    if (tab === 'members' && !page) void loadPage();
    // 길드원 탭을 열 때만 부른다.
  }, [tab, page]);
  const ranked = useMemo(() => (page ? guildRanked(page.members, sort) : []), [page, sort]);
  const nameOf = (m: { name: string | null }) => m.name ?? L.ownerFallback;

  async function run<D>(p: Promise<Done<D>>, done: string | ((data: D) => string)) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    if (!r.ok) return (toast(r.error.message), false);
    toast(typeof done === 'string' ? done : done(r.data));
    setPicked(null);
    setPage(null);
    onchange();
    return true;
  }
  // T-11-927 자리 정리: 서버가 오래 접속하지 않았다고 표시한 길드원 중 내 역할로 내보낼 수 있는 사람(길드원 탭 띠 → 시트).
  const tidyTargets = useMemo(
    () => (page ? guildTidyTargets(page.members, g.key, role) : []),
    [page, g.key, role],
  );
  const [tidyOpen, setTidyOpen] = useState(false);
  const [tidyKeys, setTidyKeys] = useState<string[]>([]);
  function openTidy() {
    setTidyKeys(tidyTargets.map((m) => m.key));
    setTidyOpen(true);
  }
  const toggleTidy = (key: string) =>
    setTidyKeys((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));
  async function tidy() {
    const keys = tidyKeys;
    if (keys.length === 0) return;
    if (await run(tidyGuildMembers(g.id, keys), (d) => guildTidyDoneText(keys.length, d.removed)))
      setTidyOpen(false);
  }
  async function kick(m: GuildMember) {
    if (await confirmAsync(L.kickConfirm({ name: nameOf(m) })))
      void run(kickGuildMember(g.id, m.key), L.done);
  }
  async function changeRole(m: GuildMember, to: GuildRole) {
    if (to === 'leader' && !(await confirmAsync(L.transferConfirm({ name: nameOf(m) })))) return;
    void run(setGuildRole(g.id, m.key, to), L.done);
  }
  function openClub(m: GuildMember) {
    if (!m.profileTeamId) return;
    setPicked(null);
    appState.hof = {
      ...hofStart(),
      tab: 'teams',
      team: m.profileTeamId,
      owner: true,
      squad: false,
    };
    go('hof');
  }
  async function copyCode() {
    try {
      await Clipboard.setStringAsync(g.code);
      toast(L.copied);
    } catch {
      toast(g.code);
    }
  }
  async function leave() {
    if (role === 'leader' && g.members > 1) return toast(L.leaderLeaveHint);
    if (!(await confirmAsync(role === 'leader' ? L.disbandConfirm : L.leaveConfirm))) return;
    void run(
      leaveGuild().then((r) => (r.ok && trackFunnel({ kind: 'guild', action: 'leave' }), r)),
      L.left,
    );
  }
  const editValue: GuildFormValue = {
    name: g.name ?? '',
    intro: g.intro,
    lang: g.lang,
    joinMode: g.joinMode,
    welcomeNew: g.welcomeNew,
    emblem: g.emblem,
  };
  // 다른 동작으로 me가 다시 와도 길드 정보가 그대로면 입력 중인 폼을 다시 만들지 않는다.
  const formKey = JSON.stringify([editValue, g.renameAt]);
  async function save(v: GuildFormValue) {
    const body: Partial<GuildFormValue> = { ...v };
    if (g.renameAt || v.name === g.name) delete body.name;
    await run(patchGuild(g.id, body), L.saved);
  }

  const tabBar = (
    <>
      <GuildTabs
        tabs={[
          // T-11-944 다른 탭을 보는 중 안 읽은 채팅이 있으면 채팅 탭에 수(앱을 열 때 · 돌아올 때 받은 수, 99에서 멈춘다).
          {
            key: 'chat',
            label: L.tabChat,
            badge: shown === 'chat' ? 0 : guildChat,
            badgeLabel: L.chatUnread({ n: unreadBadge(guildChat) ?? '0' }),
          },
          { key: 'members', label: L.tabMembers },
          // 미션이 꺼져 있으면(/v1/guilds/me에 mission이 없으면) 탭도 없다.
          ...(me.mission
            ? [
                {
                  key: 'mission' as const,
                  label: L.tabMission,
                  badge: me.reward ? 1 : 0,
                  badgeLabel: L.rewardTitle,
                },
              ]
            : []),
          {
            key: 'manage',
            // 길드원에게는 관리할 게 없어 '정보'(초대 코드 · 나가기). 신청을 보거나 정보를 바꿀 수 있으면 '관리'.
            label: guildCan.review(role) || guildCan.edit(role) ? L.tabManage : L.tabInfo,
            badge: guildCan.review(role) ? me.pending.length : 0,
            badgeLabel: L.pendingTitle({ n: me.pending.length }),
          },
          // T-11-929 순위 탭은 서버가 rankOpen을 실을 때만(밸런스 guildLevel · guildRank).
          ...(me.rankOpen ? [{ key: 'rank' as const, label: L.tabRank }] : []),
        ]}
        value={shown}
        label={L.title}
        onPick={onTab}
      />
    </>
  );
  const invite = (sheet: boolean) => (
    <>
      <Row gap={8} wrap={false}>
        <Txt v="h3" num style={{ flex: 1, letterSpacing: 2 }} testID="guild-code-value">
          {g.code}
        </Txt>
        <Btn sm testID="guild-copy-code" onPress={() => void copyCode()}>
          {L.copy}
        </Btn>
      </Row>
      {/* 정보 탭에는 가입 방식이 길드 정보 카드에 이미 있어 시트에서만 보인다. */}
      {sheet ? (
        <Txt v="xs" tone="muted">
          {guildModeLabel(g.joinMode)}
        </Txt>
      ) : null}
    </>
  );

  if (shown === 'chat')
    return (
      <GuildChat
        role={role}
        name={guildName(g)}
        emblem={g.emblem}
        top={tabBar}
        onclosed={() => {
          // 추방은 남의 화면에서 일어나 내 메모가 남아 있다. 비우고 다시 불러 찾기 화면으로 간다.
          clearApiCache();
          onchange();
        }}
      />
    );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: c.bg }}
    >
      <View testID={`guild-home-${g.id}`} style={{ flex: 1, minHeight: 0, paddingTop: insets.top }}>
        <GuildTop
          name={guildName(g)}
          emblem={g.emblem}
          sub={
            <Txt v="xs" tone="muted" numberOfLines={2}>
              {`${lvTag ? `${lvTag} · ` : ''}${guildRoleLabel(role)} · ${L.members({ n: g.members, max: g.max })} · ${L.active({ n: g.active })}`}
            </Txt>
          }
          action={
            <Btn sm testID="guild-invite" onPress={() => setInviteOpen(true)}>
              {L.invite}
            </Btn>
          }
        />

        {tabBar}

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 + insets.bottom }}
          keyboardShouldPersistTaps="handled"
        >
          {me.reward && (shown === 'mission' || !me.mission) ? (
            <GuildMission me={me} part="reward" onchange={onchange} />
          ) : null}
          {shown === 'mission' ? (
            <GuildMission me={me} part="mission" onchange={onchange} />
          ) : shown === 'rank' ? (
            <GuildRank mine={g.id} />
          ) : shown === 'members' ? (
            <Card testID="guild-members">
              <Row gap={6}>
                {GUILD_SORTS.map((s) => (
                  <TabOpt
                    key={s}
                    title={guildSortLabel(s)}
                    selected={sort === s}
                    onPress={() => setSort(s)}
                    testID={`guild-sort-${s}`}
                    tight
                  />
                ))}
              </Row>
              {tidyTargets.length > 0 ? (
                <View
                  testID="guild-tidy-banner"
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    padding: 10,
                    borderRadius: 8,
                    backgroundColor: alpha(c.line, 0.4),
                  }}
                >
                  <Txt v="sm" style={{ flex: 1 }}>
                    {L.tidyBanner({ days: GUILD_IDLE_DAYS, n: tidyTargets.length })}
                  </Txt>
                  <Btn sm testID="guild-tidy-open" onPress={openTidy}>
                    {L.tidyOpen}
                  </Btn>
                </View>
              ) : null}
              <LoadState
                status={pageStatus}
                failText={L.loadFail}
                retry={() => void loadPage()}
                rows={5}
              >
                <View style={{ gap: 4 }}>
                  {ranked.map(({ member: m, rank }) => {
                    const isMe = m.key === g.key;
                    const seen = guildSeenText(m);
                    const menu =
                      !isMe &&
                      (!!m.profileTeamId || guildCan.kick(role, m.role) || guildCan.appoint(role));
                    return (
                      <Row
                        key={m.key}
                        gap={10}
                        wrap={false}
                        style={{
                          paddingVertical: 8,
                          paddingHorizontal: 4,
                          borderRadius: 8,
                          backgroundColor: isMe ? alpha(c.pitch, 0.08) : 'transparent',
                        }}
                      >
                        <Txt
                          num
                          bold
                          center
                          style={{ width: 22 }}
                          accessibilityLabel={rank ? L.rankNo({ n: rank }) : undefined}
                        >
                          {rank ?? '–'}
                        </Txt>
                        <TeamLogo
                          logo={m.team?.logo}
                          name={m.team?.name ?? nameOf(m)}
                          size={36}
                          decorative
                        />
                        <View style={{ flex: 1, gap: 2 }}>
                          <Row gap={4}>
                            <Txt bold>{nameOf(m)}</Txt>
                            {m.tier ? (
                              <TierBadge tag={{ tier: m.tier, season: tierSeason }} />
                            ) : null}
                            {m.role !== 'member' ? (
                              <Pill tone="good">{guildRoleLabel(m.role)}</Pill>
                            ) : null}
                          </Row>
                          <Txt v="xs" tone="muted">
                            {(m.team
                              ? `${m.team.name} · OVR ${m.team.ovr} · ${m.team.rating}`
                              : L.noTeam) + (seen ? ` · ${seen}` : '')}
                          </Txt>
                        </View>
                        {menu ? (
                          <MoreButton
                            label={L.memberMenu({ name: nameOf(m) })}
                            testID="guild-member-menu"
                            onPress={() => setPicked(m)}
                          />
                        ) : null}
                      </Row>
                    );
                  })}
                </View>
              </LoadState>
            </Card>
          ) : (
            <>
              {lvView ? (
                <Card testID="guild-level-card">
                  <Row gap={8} wrap={false}>
                    <Txt v="h3" style={{ flex: 1 }}>
                      {L.levelTitle}
                    </Txt>
                    <Txt num bold testID="guild-level">
                      {lvView.tag}
                    </Txt>
                  </Row>
                  <View
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel={L.levelTitle}
                    accessibilityValue={{
                      min: 0,
                      max: 100,
                      now: Math.round(lvView.ratio * 100),
                      text: lvView.text,
                    }}
                    style={{
                      height: 8,
                      borderRadius: 999,
                      overflow: 'hidden',
                      backgroundColor: alpha(c.line, 0.7),
                    }}
                  >
                    <View
                      style={{
                        width: `${Math.round(lvView.ratio * 100)}%`,
                        height: '100%',
                        borderRadius: 999,
                        backgroundColor: c.pitch,
                      }}
                    />
                  </View>
                  <Txt v="xs" tone="muted">
                    {lvView.text}
                  </Txt>
                  {lastRank ? (
                    <Txt v="sm" testID="guild-last-rank">
                      {lastRank}
                    </Txt>
                  ) : null}
                  <Txt v="xs" tone="muted">
                    {L.levelHow}
                  </Txt>
                </Card>
              ) : null}
              {!guildCan.edit(role) ? (
                <Card testID="guild-about">
                  <Txt v="h3">{L.editTitle}</Txt>
                  {g.intro ? <Txt v="sm">{g.intro}</Txt> : null}
                  <Txt v="xs" tone="muted">
                    {`${guildModeLabel(g.joinMode)} · ${LOCALE_NAMES[g.lang]}`}
                  </Txt>
                </Card>
              ) : null}
              {guildCan.review(role) ? (
                <Card testID="guild-pending">
                  <Txt v="h3">{L.pendingTitle({ n: me.pending.length })}</Txt>
                  {me.pending.length ? (
                    me.pending.map((p) => (
                      <Row key={p.key} gap={8} wrap={false}>
                        <View style={{ flex: 1 }}>
                          <Txt bold>{nameOf(p)}</Txt>
                          <Txt v="xs" tone="muted">
                            {guildDateTime(p.at)}
                          </Txt>
                        </View>
                        <Btn
                          sm
                          kind="primary"
                          testID="guild-accept"
                          disabled={busy}
                          onPress={() =>
                            void run(reviewGuildApplication(g.id, p.key, true), L.done)
                          }
                        >
                          {L.accept}
                        </Btn>
                        <Btn
                          sm
                          testID="guild-reject"
                          disabled={busy}
                          onPress={() =>
                            void run(reviewGuildApplication(g.id, p.key, false), L.done)
                          }
                        >
                          {L.reject}
                        </Btn>
                      </Row>
                    ))
                  ) : (
                    <Txt v="sm" tone="muted">
                      {L.noPending}
                    </Txt>
                  )}
                </Card>
              ) : null}
              <Card testID="guild-browse">
                <Btn block testID="guild-browse-open" onPress={onBrowse}>
                  {L.browseOthers}
                </Btn>
              </Card>
              <Card testID="guild-invite">
                <Txt v="h3">{L.inviteCode}</Txt>
                {invite(false)}
              </Card>
              {guildCan.edit(role) ? (
                <Card testID="guild-edit">
                  <Txt v="h3">{L.editTitle}</Txt>
                  <GuildForm
                    key={formKey}
                    value={editValue}
                    submit={L.save}
                    nameLocked={g.renameAt ? L.renameAt({ at: guildDateTime(g.renameAt) }) : null}
                    onsubmit={save}
                  />
                </Card>
              ) : null}
              <View
                style={{
                  alignItems: 'center',
                  marginTop: 8,
                  paddingTop: 8,
                  borderTopWidth: 1,
                  borderTopColor: c.line,
                }}
              >
                <Btn kind="ghost" testID="guild-leave" disabled={busy} onPress={() => void leave()}>
                  <Txt style={{ color: c.bad }}>{L.leave}</Txt>
                </Btn>
              </View>
            </>
          )}
        </ScrollView>
      </View>

      {inviteOpen ? (
        <PopSheet
          label={L.inviteCode}
          onClose={() => setInviteOpen(false)}
          testID="guild-invite-sheet"
        >
          <View style={{ gap: 10 }}>
            <Txt bold>{L.inviteCode}</Txt>
            {invite(true)}
            <Btn onPress={() => setInviteOpen(false)}>{L.cancel}</Btn>
          </View>
        </PopSheet>
      ) : null}
      {tidyOpen ? (
        <PopSheet label={L.tidyTitle} onClose={() => setTidyOpen(false)} testID="guild-tidy-sheet">
          <View style={{ gap: 8 }}>
            <Txt bold>{L.tidyTitle}</Txt>
            <Txt v="xs" tone="muted">
              {L.tidyLead}
            </Txt>
            <ScrollView style={{ maxHeight: 360 }}>
              {tidyTargets.map((m) => {
                const on = tidyKeys.includes(m.key);
                const seen = guildSeenText(m);
                return (
                  <Press
                    key={m.key}
                    testID={`guild-tidy-row-${m.key}`}
                    accessibilityRole="checkbox"
                    accessibilityLabel={L.tidyPick({ name: nameOf(m) })}
                    accessibilityState={{ checked: on }}
                    onPress={() => toggleTidy(m.key)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      minHeight: 48,
                      borderTopWidth: 1,
                      borderTopColor: c.line,
                    }}
                  >
                    <View
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 4,
                        borderWidth: 2,
                        borderColor: on ? c.bad : c.muted,
                        backgroundColor: on ? c.bad : 'transparent',
                      }}
                    />
                    <View style={{ flex: 1 }}>
                      <Txt bold>{nameOf(m)}</Txt>
                      {seen ? (
                        <Txt v="xs" tone="muted">
                          {seen}
                        </Txt>
                      ) : null}
                    </View>
                  </Press>
                );
              })}
            </ScrollView>
            <Btn
              testID="guild-tidy-submit"
              kind="danger"
              disabled={busy || tidyKeys.length === 0}
              onPress={() => void tidy()}
            >
              {L.tidySubmit({ n: tidyKeys.length })}
            </Btn>
            <Btn onPress={() => setTidyOpen(false)}>{L.cancel}</Btn>
          </View>
        </PopSheet>
      ) : null}
      {picked ? (
        <PopSheet
          label={L.memberMenu({ name: nameOf(picked) })}
          onClose={() => setPicked(null)}
          testID="guild-member-sheet"
        >
          <View style={{ gap: 8 }}>
            <Txt bold>{nameOf(picked)}</Txt>
            {picked.profileTeamId ? (
              <Btn testID="guild-member-club" onPress={() => openClub(picked)}>
                {L.profile}
              </Btn>
            ) : null}
            {guildCan.appoint(role) ? (
              <>
                {picked.role === 'member' ? (
                  <Btn
                    testID="guild-appoint"
                    disabled={busy}
                    onPress={() => void changeRole(picked, 'officer')}
                  >
                    {L.appoint}
                  </Btn>
                ) : null}
                {picked.role === 'officer' ? (
                  <Btn
                    testID="guild-dismiss"
                    disabled={busy}
                    onPress={() => void changeRole(picked, 'member')}
                  >
                    {L.dismissOfficer}
                  </Btn>
                ) : null}
                <Btn
                  testID="guild-transfer"
                  kind="danger"
                  disabled={busy}
                  onPress={() => void changeRole(picked, 'leader')}
                >
                  {L.transfer}
                </Btn>
              </>
            ) : null}
            {guildCan.kick(role, picked.role) ? (
              <Btn
                testID="guild-kick"
                kind="danger"
                disabled={busy}
                onPress={() => void kick(picked)}
              >
                {L.kick}
              </Btn>
            ) : null}
            <Btn onPress={() => setPicked(null)}>{L.cancel}</Btn>
          </View>
        </PopSheet>
      ) : null}
    </KeyboardAvoidingView>
  );
}
