// T-11-860 내 길드(웹 GuildHome.svelte): 머리 카드 + 채팅 · 길드원 · 관리 탭. 길드원 카드(공개 길드 페이지, 메모 1분)는 길드원 탭을
// 열 때만, 채팅 소켓은 채팅 탭이 열려 있는 동안만 쓴다.
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { clearApiCache } from '@offside/app-core/api/client';
import {
  fetchGuildPage,
  kickGuildMember,
  leaveGuild,
  patchGuild,
  reviewGuildApplication,
  setGuildRole,
  type GuildMember,
  type GuildMeResponse,
  type GuildPageResponse,
} from '@offside/app-core/api/guild';
import { kstDateTime } from '@offside/app-core/boardText';
import {
  GUILD_SORTS,
  guildModeLabel,
  guildName,
  guildRanked,
  guildRoleLabel,
  guildSortLabel,
  type GuildSort,
} from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { hofStart } from '@offside/app-core/state';
import { guildCan, type GuildRole } from '@offside/contracts/guild';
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
import { Btn, Card, Pill, Row, Txt } from '../../ui';
import { PopSheet } from '../../ui/PopSheet';
import { TabOpt, confirmAsync } from '../board/parts';
import { GuildMission } from './GuildMission';
import { GuildChat } from './GuildChat';
import { GuildForm, type GuildFormValue } from './GuildForm';

type Done = { ok: true } | { ok: false; error: { message: string } };
const tierSeason = lastClosedSeason(new Date().toISOString()) ?? 0;

export function GuildHome({ me, onchange }: { me: GuildMeResponse; onchange: () => void }) {
  const c = useColors();
  const g = me.guild!;
  const role = g.role;
  const [tab, setTab] = useState<'chat' | 'members' | 'manage'>('chat');
  const [page, setPage] = useState<GuildPageResponse | null>(null);
  const [pageStatus, setPageStatus] = useState<LoadStatus>('loading');
  const [sort, setSort] = useState<GuildSort>('ovr');
  const [picked, setPicked] = useState<GuildMember | null>(null);
  const [busy, setBusy] = useState(false);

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

  async function run(p: Promise<Done>, done: string) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    if (!r.ok) return toast(r.error.message);
    toast(done);
    setPicked(null);
    setPage(null);
    onchange();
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

  return (
    <>
      <Card testID={`guild-home-${g.id}`}>
        <Row gap={12} wrap={false}>
          <TeamLogo logo={g.emblem} name={guildName(g)} size={56} decorative />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt v="h3">{guildName(g)}</Txt>
            {g.intro ? <Txt v="sm">{g.intro}</Txt> : null}
            <Txt v="xs" tone="muted">
              {`${guildRoleLabel(role)} · ${L.members({ n: g.members, max: g.max })} · ${L.active({ n: g.active })} · ${LOCALE_NAMES[g.lang]}`}
            </Txt>
          </View>
        </Row>
      </Card>

      <GuildMission me={me} onchange={onchange} />

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(
          [
            ['chat', L.tabChat],
            ['members', L.tabMembers],
            ['manage', me.pending.length ? `${L.tabManage} · ${me.pending.length}` : L.tabManage],
          ] as const
        ).map(([key, label]) => (
          <View key={key} style={{ flex: 1 }}>
            <TabOpt
              title={label}
              selected={tab === key}
              onPress={() => setTab(key)}
              testID={`guild-tab-${key}`}
              tight
            />
          </View>
        ))}
      </View>

      {tab === 'chat' ? (
        <GuildChat
          role={role}
          onclosed={() => {
            // 추방은 남의 화면에서 일어나 내 메모가 남아 있다. 비우고 다시 불러 찾기 화면으로 간다.
            clearApiCache();
            onchange();
          }}
        />
      ) : tab === 'members' ? (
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
          <LoadState
            status={pageStatus}
            failText={L.loadFail}
            retry={() => void loadPage()}
            rows={5}
          >
            <View style={{ gap: 4 }}>
              {ranked.map(({ member: m, rank }) => {
                const isMe = m.key === g.key;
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
                        {m.tier ? <TierBadge tag={{ tier: m.tier, season: tierSeason }} /> : null}
                        {m.role !== 'member' ? (
                          <Pill tone="good">{guildRoleLabel(m.role)}</Pill>
                        ) : null}
                      </Row>
                      <Txt v="xs" tone="muted">
                        {(m.team
                          ? `${m.team.name} · OVR ${m.team.ovr} · ${m.team.rating}`
                          : L.noTeam) + (m.active ? '' : ` · ${L.inactive}`)}
                      </Txt>
                    </View>
                    {menu ? (
                      <Btn
                        sm
                        kind="ghost"
                        accessibilityLabel={L.memberMenu({ name: nameOf(m) })}
                        testID="guild-member-menu"
                        onPress={() => setPicked(m)}
                      >
                        ⋯
                      </Btn>
                    ) : null}
                  </Row>
                );
              })}
            </View>
          </LoadState>
        </Card>
      ) : (
        <>
          {guildCan.review(role) ? (
            <Card testID="guild-pending">
              <Txt bold>{L.pendingTitle({ n: me.pending.length })}</Txt>
              {me.pending.length ? (
                me.pending.map((p) => (
                  <Row key={p.key} gap={8} wrap={false}>
                    <View style={{ flex: 1 }}>
                      <Txt>{nameOf(p)}</Txt>
                      <Txt v="xs" tone="muted">
                        {kstDateTime(p.at)}
                      </Txt>
                    </View>
                    <Btn
                      sm
                      kind="primary"
                      testID="guild-accept"
                      disabled={busy}
                      onPress={() => void run(reviewGuildApplication(g.id, p.key, true), L.done)}
                    >
                      {L.accept}
                    </Btn>
                    <Btn
                      sm
                      testID="guild-reject"
                      disabled={busy}
                      onPress={() => void run(reviewGuildApplication(g.id, p.key, false), L.done)}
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
          <Card testID="guild-invite">
            <Txt bold>{L.inviteCode}</Txt>
            <Row gap={8} wrap={false}>
              <Txt v="h3" num style={{ flex: 1, letterSpacing: 2 }} testID="guild-code-value">
                {g.code}
              </Txt>
              <Btn sm testID="guild-copy-code" onPress={() => void copyCode()}>
                {L.copy}
              </Btn>
            </Row>
            <Txt v="xs" tone="muted">
              {guildModeLabel(g.joinMode)}
            </Txt>
          </Card>
          {guildCan.edit(role) ? (
            <Card testID="guild-edit">
              <Txt bold>{L.editTitle}</Txt>
              <GuildForm
                key={formKey}
                value={editValue}
                submit={L.save}
                nameLocked={g.renameAt ? L.renameAt({ at: kstDateTime(g.renameAt) }) : null}
                onsubmit={save}
              />
            </Card>
          ) : null}
          <Btn block testID="guild-leave" disabled={busy} onPress={() => void leave()}>
            {L.leave}
          </Btn>
        </>
      )}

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
    </>
  );
}
