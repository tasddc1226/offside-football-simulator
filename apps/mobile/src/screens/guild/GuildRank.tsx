// T-11-929 지난주 길드 순위 탭(웹 guild/GuildRank.svelte). /v1/guilds/me의 rankOpen이 참일 때만 탭이 있다. 이 탭을 열 때만
// 순위 API를 부르고(메모 5분), 다시 열어도 메모에서 온다. 순위 보상은 없고 순위 표시만 한다. 내 길드 줄은 강조한다.
import { RADIUS } from '@offside/app-core/design-tokens';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { fetchGuildRanking, type GuildRankingResponse } from '@offside/app-core/api/guild';
import {
  guildLevelTag,
  guildName,
  guildRankEmptyText,
  guildRankMeta,
  guildRankTitle,
} from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import { TeamLogo } from '../../components/TeamLogo';
import { alpha } from '../../theme/colors';
import { useColors } from '../../theme/useColors';
import { Card, Pill, Row, Txt } from '../../ui';

export function GuildRank({ mine }: { mine: string | null }) {
  const c = useColors();
  const [data, setData] = useState<GuildRankingResponse | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const alive = useRef(true);
  const load = useCallback(async () => {
    setStatus('loading');
    const r = await fetchGuildRanking();
    if (!alive.current) return;
    if (r.ok) {
      setData(r.data);
      setStatus('ready');
    } else setStatus('error');
  }, []);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  return (
    <Card testID="guild-rank">
      <Txt v="h3" testID="guild-rank-title">
        {guildRankTitle(data?.week)}
      </Txt>
      <Txt v="sm" tone="muted">
        {L.rankDesc}
      </Txt>
      <LoadState status={status} failText={L.loadFail} retry={() => void load()} rows={5}>
        {!data?.open ? (
          <Txt v="sm" tone="muted" testID="guild-rank-closed">
            {L.rankClosed}
          </Txt>
        ) : !data.week || !data.items.length ? (
          <Txt v="sm" tone="muted" testID="guild-rank-empty">
            {guildRankEmptyText()}
          </Txt>
        ) : (
          <View style={{ gap: 4 }}>
            {data.items.map((r) => {
              const isMine = r.guild.id === mine;
              const lv = guildLevelTag(r.guild);
              return (
                <View
                  key={r.guild.id}
                  testID={`guild-rank-row-${r.guild.id}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    paddingVertical: 8,
                    paddingHorizontal: 4,
                    borderRadius: RADIUS.sm,
                    backgroundColor: isMine ? alpha(c.pitch, 0.08) : 'transparent',
                  }}
                >
                  <Txt
                    num
                    bold
                    center
                    style={{ width: 24 }}
                    accessibilityLabel={L.rankNo({ n: r.rank })}
                  >
                    {r.rank}
                  </Txt>
                  <TeamLogo logo={r.guild.emblem} name={guildName(r.guild)} size={32} decorative />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Row gap={6}>
                      <Txt bold>{guildName(r.guild)}</Txt>
                      {lv ? <Pill>{lv}</Pill> : null}
                    </Row>
                    <Txt v="xs" tone="muted">
                      {guildRankMeta(r)}
                    </Txt>
                  </View>
                  <Txt num bold>
                    {L.rankScore({ n: r.score })}
                  </Txt>
                </View>
              );
            })}
          </View>
        )}
      </LoadState>
    </Card>
  );
}
