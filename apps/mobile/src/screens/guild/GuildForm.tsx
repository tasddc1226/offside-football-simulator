// T-11-860 길드 정보 입력(만들기 · 관리 공용, 웹 GuildForm.svelte). 엠블럼은 업로드 없이 구단 로고 프리셋(모양 · 색 · 무늬 ·
// 글자)을 조합한다. 새로 만들 때만 엠블럼 글자가 이름 앞 두 글자를 따라간다.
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
import {
  TEAM_LOGO_COLORS,
  TEAM_LOGO_PATTERNS,
  TEAM_LOGO_SHAPES,
} from '@offside/contracts/team-logo';
import { guildDefaultEmblem, guildModeLabel } from '@offside/app-core/guildView';
import { guildText as L } from '@offside/app-core/i18n/ko/guild';
import { teamHomeText as T } from '@offside/app-core/i18n/ko/teamHome';
import { TeamLogo } from '../../components/TeamLogo';
import { Btn, Press, Row, Txt } from '../../ui';
import { Opt } from '../../ui/bits';
import { useColors } from '../../theme/useColors';
import { Field, TextBox } from '../board/parts';

export type GuildFormValue = {
  name: string;
  intro: string;
  lang: GuildLang;
  joinMode: GuildJoinMode;
  welcomeNew: boolean;
  emblem: GuildEmblem;
};

const SHAPE = { s: T.shapeS, p: T.shapeP, r: T.shapeR, b: T.shapeB } as const;
const PATTERN = { plain: T.patPlain, v: T.patV, sash: T.patSash, half: T.patHalf } as const;

export function GuildForm({
  value,
  submit,
  nameLocked = null,
  create = false,
  onsubmit,
}: {
  value: GuildFormValue;
  submit: string;
  /** 이름을 아직 못 바꾸면 그 안내 문장. */
  nameLocked?: string | null;
  create?: boolean;
  onsubmit: (v: GuildFormValue) => Promise<unknown>;
}) {
  const c = useColors();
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
        <TeamLogo logo={draft.emblem} name={title} size={64} />
        <Txt bold style={{ flex: 1 }}>
          {title}
        </Txt>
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
            <Opt
              key={l}
              selected={draft.lang === l}
              onPress={() => set({ lang: l })}
              style={{ minHeight: 36, paddingVertical: 6 }}
            >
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
              style={{ minHeight: 36, paddingVertical: 6 }}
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

      <Field label={L.emblemLabel}>
        <Row gap={6}>
          {TEAM_LOGO_SHAPES.map((shape) => (
            <Opt
              key={shape}
              selected={draft.emblem.shape === shape}
              onPress={() => setEmblem({ shape })}
              accessibilityLabel={SHAPE[shape]}
              style={{ minHeight: 0, padding: 4 }}
            >
              <TeamLogo logo={{ ...draft.emblem, shape }} name={title} size={36} decorative />
            </Opt>
          ))}
        </Row>
        <Row gap={6}>
          {TEAM_LOGO_COLORS.map((col) => {
            const on = draft.emblem.bg === col.bg && draft.emblem.fg === col.fg;
            return (
              <Press
                key={col.bg}
                accessibilityLabel={col.name}
                accessibilityState={{ selected: on }}
                onPress={() => setEmblem({ bg: col.bg, fg: col.fg })}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  borderWidth: 2,
                  borderColor: on ? c.pitch : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    backgroundColor: col.bg,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Txt v="xs" bold style={{ color: col.fg }}>
                    GD
                  </Txt>
                </View>
              </Press>
            );
          })}
        </Row>
        <Row gap={6}>
          {TEAM_LOGO_PATTERNS.map((p) => (
            <Opt
              key={p}
              selected={draft.emblem.pattern === p}
              onPress={() => setEmblem({ pattern: p })}
              style={{ minHeight: 36, paddingVertical: 6 }}
            >
              <Txt v="sm">{PATTERN[p]}</Txt>
            </Opt>
          ))}
        </Row>
      </Field>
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
      <Btn
        kind="primary"
        block
        testID="guild-submit"
        disabled={busy || (!nameLocked && draft.name.trim().length < 2)}
        onPress={() => void send()}
      >
        {submit}
      </Btn>
    </View>
  );
}
