// T-11-860f 길드 운영(웹 admin/AdminGuilds.svelte): 최근 활동순(이름 앞부분으로 찾으면 이름순) 50개씩 보고 열린 신고 수를 본다. 길드를 열면
// 길드원 · 역할을 보고 해산하거나 길드장을 바꾼다. 이름 · 소개 신고는 이름 신고, 채팅 줄 신고는 채팅 신고(방 길드)에서 처리한다.
import { FONT } from '@offside/app-core/design-tokens';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import * as api from '@offside/app-core/api/admin';
import type { AdminGuildDetail, AdminGuildList } from '@offside/app-core/api/admin';
import { kstDateTime as kst } from '@offside/app-core/boardText';
import { LoadState, type LoadStatus } from '../../../components/LoadState';
import { toast } from '../../../game/host';
import { rem } from '../../../theme/type';
import { useColors } from '../../../theme/useColors';
import { Btn } from '../../../ui/Btn';
import { Pill } from '../../../ui/bits';
import { Press } from '../../../ui';
import { Txt } from '../../../ui/Txt';
import { TextBox, confirmAsync } from '../../board/parts';

const ROLE = { leader: '길드장', officer: '부길드장', member: '길드원' } as const;

export default function AdminGuilds() {
  const c = useColors();
  const small = { fontSize: rem(FONT.caption) };
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  // 지금 목록을 만든 검색어 — 쪽 넘기기 · 새로고침은 입력칸이 아니라 이것으로.
  const [shown, setShown] = useState('');
  const [list, setList] = useState<AdminGuildList>({ items: [], more: false });
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [open, setOpen] = useState<AdminGuildDetail | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(p = 0, query = shown) {
    setStatus('loading');
    const r = await api.fetchAdminGuilds(query, p);
    if (!r.ok) return setStatus('error');
    setList(r.data);
    setPage(p);
    setShown(query);
    setStatus('ready');
  }
  useEffect(() => void load(), []);

  async function show(id: string) {
    setBusy(true);
    const r = await api.fetchAdminGuild(id);
    setBusy(false);
    if (!r.ok) return toast(r.error.message);
    setOpen(r.data);
  }
  async function disband() {
    if (!open) return;
    const g = open.guild;
    if (
      !(await confirmAsync(
        `'${g.name}' 길드를 해산할까요?`,
        `길드원 ${g.members}명이 모두 나가고 되돌릴 수 없어요.`,
        '해산',
      ))
    )
      return;
    setBusy(true);
    const r = await api.disbandGuildAsAdmin(g.id);
    setBusy(false);
    if (!r.ok) return toast(r.error.message);
    toast('해산했어요.');
    setOpen(null);
    void load(page);
  }
  async function leader(profileId: string, name: string) {
    if (!open) return;
    if (
      !(await confirmAsync(
        `${name}님을 길드장으로 바꿀까요?`,
        '지금 길드장은 길드원이 돼요.',
        '바꾸기',
      ))
    )
      return;
    setBusy(true);
    const r = await api.setGuildLeaderAsAdmin(open.guild.id, profileId);
    setBusy(false);
    if (!r.ok) return toast(r.error.message);
    toast('길드장을 바꿨어요.');
    void show(open.guild.id);
  }

  const row = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 } as const;
  const item = {
    gap: 4,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  } as const;
  const g = open?.guild;
  return (
    <View testID="admin-guilds" style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt v="h2" accessibilityRole="header">
          길드
        </Txt>
        <Btn sm onPress={() => void load(page)}>
          새로고침
        </Btn>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <TextBox
            testID="admin-guild-q"
            value={q}
            onChangeText={setQ}
            placeholder="길드 이름 앞부분"
            maxLength={40}
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => void load(0, q)}
          />
        </View>
        <Btn sm disabled={busy} onPress={() => void load(0, q)}>
          찾기
        </Btn>
      </View>

      {open && g ? (
        <View testID={`admin-guild-${g.id}`} style={{ gap: 8 }}>
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <Txt bold>{g.name}</Txt>
            <Btn sm onPress={() => setOpen(null)}>
              닫기
            </Btn>
          </View>
          <View style={row}>
            <Pill>{g.lang}</Pill>
            <Pill>{`${g.members}명`}</Pill>
            <Pill>{`코드 ${g.code}`}</Pill>
            {g.hidden ? <Pill tone="warn">이름 가림</Pill> : null}
            {g.disbandedAt ? <Pill tone="bad">{`해산 ${kst(g.disbandedAt)}`}</Pill> : null}
            {g.chatReports ? <Pill tone="warn">{`채팅 신고 ${g.chatReports}`}</Pill> : null}
            {g.nameReports ? <Pill tone="warn">{`이름 신고 ${g.nameReports}`}</Pill> : null}
          </View>
          {g.intro ? <Txt>{g.intro}</Txt> : null}
          <View>
            {open.members.map((m) => (
              <View key={m.profileId} testID={`admin-guild-member-${m.profileId}`} style={item}>
                <View style={row}>
                  <Txt bold>{m.nickname ?? '(닉네임 없음)'}</Txt>
                  <Pill>{ROLE[m.role]}</Pill>
                </View>
                <Txt tone="muted" style={small}>
                  {`가입 ${kst(m.joinedAt)} · 최근 ${kst(m.seenAt)}`}
                </Txt>
                <Txt tone="muted" style={small} selectable>
                  {m.profileId}
                </Txt>
                {m.role !== 'leader' && !g.disbandedAt ? (
                  <Btn
                    sm
                    style={{ alignSelf: 'flex-start' }}
                    testID="admin-guild-leader"
                    disabled={busy}
                    onPress={() => void leader(m.profileId, m.nickname ?? m.profileId)}
                  >
                    길드장으로
                  </Btn>
                ) : null}
              </View>
            ))}
          </View>
          {!g.disbandedAt ? (
            <Btn
              kind="danger"
              block
              testID="admin-guild-disband"
              disabled={busy}
              onPress={() => void disband()}
            >
              해산
            </Btn>
          ) : null}
        </View>
      ) : null}

      <LoadState
        status={status}
        failText="길드 목록을 불러오지 못했어요."
        retry={() => void load(page)}
      >
        <View>
          {list.items.length ? (
            list.items.map((it) => (
              <Press
                key={it.id}
                testID={`admin-guild-row-${it.id}`}
                disabled={busy}
                onPress={() => void show(it.id)}
                style={item}
              >
                <View style={row}>
                  <Txt bold>{it.name}</Txt>
                  <Pill>{it.lang}</Pill>
                  <Pill>{`${it.members}명`}</Pill>
                  {it.hidden ? <Pill tone="warn">이름 가림</Pill> : null}
                  {it.disbandedAt ? <Pill tone="bad">해산</Pill> : null}
                  {it.chatReports + it.nameReports > 0 ? (
                    <Pill tone="warn">{`신고 ${it.chatReports + it.nameReports}`}</Pill>
                  ) : null}
                </View>
                <Txt tone="muted" style={small}>
                  {`최근 활동 ${kst(it.lastActiveAt)} · 만든 날 ${kst(it.createdAt)}`}
                </Txt>
              </Press>
            ))
          ) : (
            <Txt tone="muted">길드가 없어요.</Txt>
          )}
          <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'flex-end', marginTop: 8 }}>
            {page > 0 ? (
              <Btn sm onPress={() => void load(page - 1)}>
                이전
              </Btn>
            ) : null}
            {list.more ? (
              <Btn sm onPress={() => void load(page + 1)}>
                다음
              </Btn>
            ) : null}
          </View>
        </View>
      </LoadState>
    </View>
  );
}
