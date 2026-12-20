import { useState, useSyncExternalStore } from 'react';
import { View, ScrollView } from 'react-native';
import type { GuildMember } from '@offside/contracts';
import { practiceStore, practiceOptions } from '@offside/app-core/guildPractice';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { Btn, Txt } from '../../ui';

export function GuildPractice({ members, mine }: { members: GuildMember[]; mine: string }) {
  const [store] = useState(practiceStore);
  const [opened, setOpen] = useState(false);
  const { info, busy, selected, result, war, shared, error } = useSyncExternalStore(
    store.subscribe,
    store.snapshot,
  );
  const options = info ? practiceOptions(members, mine, info) : [];
  const choice = options.find((m) => m.key === selected) ?? options[0];
  return (
    <View style={{ gap: 10 }}>
      <Btn
        block
        onPress={() => {
          if (!opened && !info) void store.open();
          setOpen(!opened);
        }}
      >
        {'⚽ ' + L.practice + (opened ? ' −' : ' +')}
      </Btn>
      {opened ? (
        <>
          {info ? (
            <>
              <Txt v="sm">{L.practiceHint}</Txt>
              <Txt bold>
                {L.practiceQuota} {info.left} / 10
              </Txt>
              {!info.mine ? (
                <Txt>{L.practiceNoTeam}</Txt>
              ) : !choice ? (
                <Txt>{L.practiceEmpty}</Txt>
              ) : (
                <>
                  <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
                    {options.map((m) => (
                      <Btn key={m.key} disabled={busy} onPress={() => store.select(m.key)}>
                        {(choice.key === m.key ? '✓ ' : '') +
                          m.team?.name +
                          ' · OVR ' +
                          m.team?.ovr}
                      </Btn>
                    ))}
                  </ScrollView>
                  <Btn
                    block
                    kind="primary"
                    disabled={busy || !info.left}
                    onPress={() => void store.send({ action: 'play', key: choice.key })}
                  >
                    {L.practicePlay}
                  </Btn>
                </>
              )}
              {result ? (
                <>
                  <Txt bold>{result.score}</Txt>
                  <Btn
                    block
                    disabled={busy || shared}
                    onPress={() => void store.send({ action: 'share', id: result.id })}
                  >
                    {shared ? L.practiceShared : L.practiceShare}
                  </Btn>
                </>
              ) : null}
              <Btn
                block
                disabled={busy}
                onPress={() => void store.send({ action: 'allow', value: !info.allow })}
              >
                {info.allow ? L.practiceStop : L.practiceAllow}
              </Btn>
              {members.length >= 5 ? (
                <>
                  <Btn block onPress={store.war}>
                    {L.practiceWar + ' ' + info.ready + '/5 · ' + info.active + '/5'}
                  </Btn>
                  {war ? (
                    <>
                      <Txt bold>
                        {L.practiceCounts} · {info.ready}/5 · {info.active}/5
                      </Txt>
                      <Txt v="sm">
                        {L.practiceRules}{' '}
                        {!info.age
                          ? L.practiceAge
                          : info.eligible
                            ? L.practiceEligible
                            : L.practicePending}
                      </Txt>
                    </>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
          {busy ? <Txt>…</Txt> : null}
          {error ? (
            <>
              <Txt accessibilityRole="alert">{L.practiceError}</Txt>
              <Btn onPress={() => void store.open()}>{L.retry}</Btn>
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
