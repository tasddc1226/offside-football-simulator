// T-11-1004 완주 도장의 공개 가이드 스위치. 공개 페이지(가이드 · FAQ · 확률과 공정성)는 빌드할 때 만들어져 밸런스 키를 따라 바뀌지 않는다.
// 절반에게만 연 동안에는 false로 둔다. 모두에게 여는 날 true로 바꿔 배포하면 네 언어가 한 번에 바뀐다(docs/operations/completion-stamps.md).
// 숫자는 contracts completion-stamp.ts · 밸런스와 같아야 하고 completionStamp.test.ts가 맞춰 본다.
export const STAMP_GUIDE = false;

export const STAMP_NUMBERS = { age: 35, season: 3, need: 5, week: 1, s: 90, pity: 92 };
