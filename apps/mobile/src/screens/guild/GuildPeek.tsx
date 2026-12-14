// T-11-944 길드 공개 화면(웹 ui/guild/GuildPeek.svelte). 구단주 프로필의 소속 길드를 누르면 시트로 연다. 공개 길드 페이지
// (/v1/guilds/:id, 엣지 캐시 60초 · 메모 1분)를 열 때만 한 번 받는다. 길드원을 누르면 그 구단주 프로필로 간다.
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  fetchGuildPage,
  type GuildMember,
  type GuildPageResponse,
} from '@offside/app-core/api/guild';
import {
  guildLevelTag,
  guildModeLabel,
  guildName,
  guildRoleLabel,
} from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import type { OwnerGuildBrief } from '@offside/contracts';
import { LOCALE_NAMES } from '@offside/contracts/i18n';
import { lastClosedSeason } from '@offside/contracts/service-seasons';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { TeamLogo } from '../../components/TeamLogo';
import { TierBadge } from '../../components/TierBadge';
import { useColors } from '../../theme/useColors';
import { Pill, Press, Row, Txt } from '../../ui';
import { PopSheet } from '../../ui/PopSheet';

const ORDER = { leader: 0, officer: 1, member: 2 } as const;

export function GuildPeek({
  guild,
  onClose,
  onMember,
}: {
  guild: OwnerGuildBrief;
  onClose: () => void;
  onMember: (teamId: string) => void;
}) {
  const c = useColors();
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [page, setPage] = useState<GuildPageResponse | null>(null);
  const tierSeason = lastClosedSeason(new Date().toISOString()) ?? 0;
  const load = useCallback(async () => {
    setStatus('loading');
    const r = await fetchGuildPage(guild.id);
    if (!r.ok) return setStatus('error');
    setPage(r.data);
    setStatus('ready');
  }, [guild.id]);
  useEffect(() => void load(), [load]);
  const members = page ? [...page.members].sort((a, b) => ORDER[a.role] - ORDER[b.role]) : [];
  const nameOf = (m: GuildMember) => m.name ?? L.ownerFallback;
  const lv = page ? guildLevelTag(page.guild) : null;

  return (
    <PopSheet
      label={guild.name}
      onClose={onClose}
      testID="guild-peek"
      closeTestID="guild-peek-close"
    >
      <View style={{ gap: 12 }}>
        <Row gap={12} wrap={false}>
          <TeamLogo
            logo={page?.guild.emblem ?? guild.emblem}
            name={guild.name}
            size={52}
            decorative
          />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Row gap={6}>
              <Txt v="h3" accessibilityRole="header">
                {page ? guildName(page.guild) : guild.name}
              </Txt>
              {lv ? <Pill>{lv}</Pill> : null}
            </Row>
            {page ? (
              <Txt v="xs" tone="muted">
                {`${L.members({ n: page.guild.members, max: page.guild.max })} · ${LOCALE_NAMES[page.guild.lang]} · ${guildModeLabel(page.guild.joinMode)}`}
              </Txt>
            ) : null}
          </View>
        </Row>
        <LoadState status={status} failText={L.loadFail} retry={() => void load()}>
          {page ? (
            <View style={{ gap: 8 }}>
              {page.guild.intro ? <Txt>{page.guild.intro}</Txt> : null}
              <Txt bold>{L.peekMembers({ n: members.length })}</Txt>
              <View>
                {members.map((m, i) => (
                  <Press
                    key={m.key}
                    testID="guild-peek-member"
                    accessibilityRole="button"
                    disabled={!m.profileTeamId}
                    onPress={() => m.profileTeamId && onMember(m.profileTeamId)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      minHeight: 48,
                      paddingVertical: 8,
                      ...(i ? { borderTopWidth: 1, borderTopColor: c.line } : null),
                    }}
                  >
                    <TeamLogo
                      logo={m.team?.logo}
                      name={m.team?.name ?? nameOf(m)}
                      size={32}
                      decorative
                    />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Row gap={4}>
                        <Txt bold>{nameOf(m)}</Txt>
                        {m.tier ? <TierBadge tag={{ tier: m.tier, season: tierSeason }} /> : null}
                        {m.role !== 'member' ? (
                          <Pill tone="good">{guildRoleLabel(m.role)}</Pill>
                        ) : null}
                      </Row>
                      <Txt v="xs" tone="muted">
                        {m.team ? `${m.team.name} · OVR ${m.team.ovr}` : L.noTeam}
                      </Txt>
                    </View>
                  </Press>
                ))}
              </View>
            </View>
          ) : null}
        </LoadState>
      </View>
    </PopSheet>
  );
}
