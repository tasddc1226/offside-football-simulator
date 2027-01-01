// 결산 이야기 화면과 공유 카드가 같이 쓰는 조각: 선수 그림 · 열 칸 · 100석 · 스쿼드 자리.
import { useEffect, useMemo } from 'react';
import { Text, View } from 'react-native';
import { avatarImagePlan } from '@offside/game/avatar-image';
import { cardAvatarSpec } from '@offside/game/avatar';
import type { SquadSpot } from '@offside/app-core/seasonStory';
import { useComposedAvatar } from '../../../ui/avatarCompose';
import { PixelAvatar } from '../../../ui/PixelAvatar';
import { LED_FONT } from './Led';

export const INK = {
  fg: '#eef3f9',
  dim: '#9db0c6',
  soft: '#d5dee8',
  led: '#ffc04a',
  onLed: '#1b1200',
  rule: '#ffffff24',
  chip: '#ffffff1c',
};
type Player = { careerId: string; look?: string | null | undefined };

/** 키(px)에 맞춘 선수 그림. onready는 그림이 준비됐거나 못 그렸을 때 한 번 부른다. */
export function Figure({
  player,
  height,
  width,
  portrait = false,
  onready,
}: {
  player: Player;
  height?: number;
  width?: number;
  portrait?: boolean;
  onready?: (() => void) | undefined;
}) {
  const { careerId, look } = player;
  const spec = useMemo(() => cardAvatarSpec({ careerId, look }), [careerId, look]);
  const plan = useMemo(() => avatarImagePlan(spec, portrait, undefined), [spec, portrait]);
  const { uri, failed } = useComposedAvatar(plan);
  const done = !!uri || failed;
  useEffect(() => {
    if (done) onready?.();
  }, [done, onready]);
  const w = width ?? ((height ?? 0) * plan.width) / plan.height;
  return <PixelAvatar spec={spec} width={w} portrait={portrait} />;
}

/** 한 명 또는 가운데가 큰 세 명. */
export function Trio({
  players,
  height,
  gap,
  onready,
}: {
  players: readonly Player[];
  height: number;
  /** 선수 사이 가운데 거리. */
  gap: number;
  onready?: (() => void) | undefined;
}) {
  const n = players.length;
  return (
    <View style={{ height, alignItems: 'center' }}>
      {players.map((p, i) => {
        const big = n < 3 || i === 1;
        return (
          <View
            key={p.careerId}
            style={{
              position: 'absolute',
              bottom: 0,
              zIndex: big ? 1 : 0,
              transform: [{ translateX: (i - (n - 1) / 2) * gap }],
            }}
          >
            <Figure player={p} height={big ? height : height * 0.86} onready={onready} />
          </View>
        );
      })}
    </View>
  );
}

export function Tenths({ on, height }: { on: number; height: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 5 }}>
      {Array.from({ length: 10 }, (_, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height,
            borderRadius: 1,
            backgroundColor: i < on ? INK.led : '#ffffff33',
          }}
        />
      ))}
    </View>
  );
}

export function Seats({ on, height }: { on: number; height: number }) {
  return (
    <View style={{ gap: Math.max(3, height * 0.35) }}>
      {[0, 1, 2, 3, 4].map((row) => (
        <View key={row} style={{ flexDirection: 'row', gap: 4 }}>
          {Array.from({ length: 20 }, (_, i) => (
            <View
              key={i}
              style={{
                flex: 1,
                height,
                borderTopLeftRadius: 4,
                borderTopRightRadius: 4,
                backgroundColor: row * 20 + i < on ? INK.led : '#3b4958',
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

/** 자리 하나. 숫자판 가운데가 (left, top)이고 얼굴은 그 위, 이름은 아래에 놓인다. */
export function Spot({
  s,
  left,
  top,
  face,
  label,
  onready,
}: {
  s: SquadSpot;
  left: number;
  top: number;
  /** 얼굴 동그라미 지름. */
  face: number;
  label: string;
  onready?: (() => void) | undefined;
}) {
  const own = s.who === 'raised';
  const youth = s.who === 'youth';
  return (
    <View
      style={{
        position: 'absolute',
        left: left - 37,
        top: top - 11,
        width: 74,
        alignItems: 'center',
      }}
    >
      {s.face ? (
        <View
          style={{
            position: 'absolute',
            top: 6 - face,
            width: face,
            height: face,
            borderRadius: face / 2,
            borderWidth: 2,
            borderColor: INK.led,
            backgroundColor: '#7c1a30',
            overflow: 'hidden',
          }}
        >
          <Figure player={s.face} width={face - 4} portrait onready={onready} />
        </View>
      ) : null}
      <View
        style={{
          minWidth: 34,
          height: 22,
          paddingHorizontal: 6,
          borderRadius: 3,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: youth ? '#07090c80' : '#07090c',
        }}
      >
        <Text
          allowFontScaling={false}
          style={{
            fontFamily: LED_FONT,
            fontSize: 18,
            lineHeight: 22,
            includeFontPadding: false,
            color: own ? INK.led : youth ? '#b9c6d4' : '#fff',
          }}
        >
          {Math.round(s.rating)}
        </Text>
      </View>
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={{ color: '#fff', fontSize: 11.5, lineHeight: 15, fontWeight: '700' }}
      >
        {label}
      </Text>
    </View>
  );
}
