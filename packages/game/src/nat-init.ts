// 대표팀 · 병역 기록 칸 채우기. 세이브를 읽을 때(save.ts) 늘 쓰므로 대표팀 모듈(national.ts)과 떼어 둔다 — 한데 두면 웹 첫 화면이
// 대표팀 · 병역 규칙 전체를 함께 받는다(T-11-1018).
import type { GameState } from './types.js';

export function natInit(s: GameState) {
  s.nat = Object.assign(
    {
      caps: 0,
      goals: 0,
      assists: 0,
      tours: [],
      qual: { 2026: true },
      captain: false,
      debutYear: null,
    },
    s.nat || {},
  );
  s.mil = s.mil || {
    exempt: null,
    served: false,
    serving: false,
    left: 0,
    type: null,
    prevClub: null,
  };
}
