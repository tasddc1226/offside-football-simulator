import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';
import { useSnapshot } from 'valtio';
import { prefs } from '../store';
import { DARK, LIGHT, type Colors } from './colors';

/** 테마와 상관없이 늘 어두운 연출 장면(집중 훈련)을 감싼다. 안의 공용 부품이 다크 값으로 그려진다(웹 .night). */
export const Night = createContext(false);

/** 설정에서 고른 테마(prefs.theme), 고르지 않았으면 시스템 설정. */
export function useIsDark(): boolean {
  const night = useContext(Night);
  const { theme } = useSnapshot(prefs);
  const sys = useColorScheme();
  return night || (theme ? theme === 'dark' : sys === 'dark');
}

export function useColors(): Colors {
  return useIsDark() ? DARK : LIGHT;
}
