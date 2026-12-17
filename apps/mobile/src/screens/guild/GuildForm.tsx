// T-11-860 길드 정보 입력(만들기 · 관리 공용, 웹 GuildForm.svelte). 엠블럼은 업로드 없이 구단 로고 프리셋(모양 · 색 · 무늬 ·
// 글자)을 '엠블럼 바꾸기' 시트에서 조합한다(구단 로고 편집과 같은 LogoPresetPicker). 새로 만들 때만 엠블럼 글자가 이름 앞 두 글자를 따라간다.
import { useState } from 'react';
import { View } from 'react-native';
import {
  GUILD_INTRO_MAX,
  GUILD_JOIN_MODES,
  GUILD_LANGS,
  GUILD_NAME_MAX,
  type GuildEmblem,
  type GuildJoinMode,
  type GuildLang,
} from '@offside/contracts/guild';
import { LOCALE_NAMES } from '@offside/contracts/i18n';
import { guildDefaultEmblem, guildModeLabel } from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { TeamLogo } from '../../components/TeamLogo';
import { Btn, Row, Txt } from '../../ui';
import { Opt } from '../../ui/bits';
import { PopSheet } from '../../ui/PopSheet';
import { Field, TextBox } from '../board/parts';
import { LogoPresetPicker } from '../owner/LogoPresetPicker';

export type GuildFormValue = {
  name: string;
  intro: string;
  lang: GuildLang;
  joinMode: GuildJoinMode;
  welcomeNew: boolean;
  emblem: GuildEmblem;
};

export function GuildForm({
  value,
  submit,
  nameLocked = null,
  create = false,
  onsubmit,
}: {
  value: GuildFormValue;
  submit: string;
  /** 이름 · 엠블럼을 아직 못 바꾸면 그 안내 문장(소개 · 언어 · 가입 방식은 그대로 바꾼다). */
  nameLocked?: string | null;
  create?: boolean;
  onsubmit: (v: GuildFormValue) => Promise<unknown>;
}) {
  const [emblemOpen, setEmblemOpen] = useState(false);
  const [draft, setDraft] = useState<GuildFormValue>(() => ({
    ...value,
    emblem: { ...value.emblem },
  }));
  const [emblemTouched, setEmblemTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<GuildFormValue>) => setDraft((d) => ({ ...d, ...patch }));
  const setEmblem = (patch: Partial<GuildEmblem>) =>
    setDraft((d) => ({ ...d, emblem: { ...d.emblem, ...patch } }));
  const title = draft.name || L.title;

  async function send() {
    setBusy(true);
    await onsubmit({
      ...draft,
      name: draft.name.trim(),
      intro: draft.intro.trim(),
      emblem: { ...draft.emblem, text: draft.emblem.text.trim() || 'GD' },
    });
    setBusy(false);
  }

  return (
    <View style={{ gap: 12 }} testID="guild-form">
      <Row gap={12} wrap={false}>
        <TeamLogo logo={draft.emblem} name={title} size={56} />
        <View style={{ flex: 1, gap: 6, alignItems: 'flex-start' }}>
          <Txt bold>{title}</Txt>
          <Btn
            sm
            testID="guild-emblem-open"
            disabled={!!nameLocked}
            onPress={() => setEmblemOpen(true)}
          >
            {L.emblemChange}
          </Btn>
        </View>
      </Row>
      <Field label={L.nameLabel}>
        <TextBox
          placeholder={L.namePh}
          maxLength={GUILD_NAME_MAX}
          value={draft.name}
          editable={!nameLocked}
          onChangeText={(name) =>
            setDraft((d) => ({
              ...d,
              name,
              emblem:
                create && !emblemTouched
                  ? { ...d.emblem, text: guildDefaultEmblem(name).text }
                  : d.emblem,
            }))
          }
          testID="guild-name"
        />
      </Field>
      {nameLocked ? (
        <Txt v="xs" tone="muted">
          {nameLocked}
        </Txt>
      ) : null}
      <Field label={L.introLabel}>
        <TextBox
          placeholder={L.introPh}
          maxLength={GUILD_INTRO_MAX}
          value={draft.intro}
          onChangeText={(intro) => set({ intro })}
          testID="guild-intro"
        />
      </Field>
      <Field label={L.langMain}>
        <Row gap={6}>
          {GUILD_LANGS.map((l) => (
            <Opt key={l} selected={draft.lang === l} onPress={() => set({ lang: l })}>
              <Txt v="sm">{LOCALE_NAMES[l]}</Txt>
            </Opt>
          ))}
        </Row>
      </Field>
      <Field label={L.modeLabel}>
        <Row gap={6}>
          {GUILD_JOIN_MODES.map((m) => (
            <Opt
              key={m}
              selected={draft.joinMode === m}
              onPress={() => set({ joinMode: m })}
              testID={`guild-mode-${m}`}
            >
              <Txt v="sm">{guildModeLabel(m)}</Txt>
            </Opt>
          ))}
        </Row>
      </Field>
      <Opt
        selected={draft.welcomeNew}
        onPress={() => set({ welcomeNew: !draft.welcomeNew })}
        testID="guild-form-welcome"
      >
        <Txt v="sm">{L.welcomeLabel}</Txt>
      </Opt>

      <Btn
        kind="primary"
        block
        testID="guild-submit"
        disabled={busy || (!nameLocked && draft.name.trim().length < 2)}
        onPress={() => void send()}
      >
        {submit}
      </Btn>
      {emblemOpen ? (
        <PopSheet
          label={L.emblemLabel}
          onClose={() => setEmblemOpen(false)}
          testID="guild-emblem-sheet"
        >
          <View style={{ gap: 12 }}>
            <Row gap={12} wrap={false}>
              <TeamLogo logo={draft.emblem} name={title} size={64} />
              <Txt bold style={{ flex: 1 }}>
                {title}
              </Txt>
            </Row>
            <LogoPresetPicker
              value={draft.emblem}
              onPick={setEmblem}
              prefix="guild"
              colorLabel={L.colorLabel}
            />
            <Field label={L.emblemText}>
              <TextBox
                maxLength={3}
                value={draft.emblem.text}
                onChangeText={(text) => {
                  setEmblemTouched(true);
                  setEmblem({ text });
                }}
                testID="guild-emblem-text"
              />
            </Field>
            <Btn kind="primary" testID="guild-emblem-done" onPress={() => setEmblemOpen(false)}>
              {L.emblemDone}
            </Btn>
          </View>
        </PopSheet>
      ) : null}
    </View>
  );
}
