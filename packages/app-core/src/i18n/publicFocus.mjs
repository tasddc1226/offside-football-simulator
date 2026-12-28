// T-11-1001 집중 훈련(시즌 3 카드 강화의 새 방식)의 공개 가이드 스위치와 숫자. 공개 페이지는 빌드할 때 만들어져 밸런스 키를 따라 바뀌지
// 않는다. 새 방식을 켜는 날 FOCUS_GUIDE를 true로 바꿔 배포하면 네 언어의 가이드 · FAQ · 확률과 공정성이 한 번에 바뀐다.
// 숫자는 contracts focus-training.ts · card-enhance.ts와 같아야 하고 fairness.test.ts가 맞춰 본다.
export const FOCUS_GUIDE = false;

export const FOCUS_NUMBERS = {
  steady: {
    great: [2, 2, 1, 1, 1, 1, 0, 0, 0, 0],
    up: [88, 71, 54, 37, 23, 16, 11, 8, 5, 5],
    down: [0, 2, 3, 4, 5, 5, 5, 5, 5, 5],
  },
  comeback: {
    great: [2, 2, 1, 1, 1, 1, 0, 0, 0, 0],
    up: [84, 69, 50, 31, 17, 11, 9, 5, 3, 3],
    down: [0, 2, 3, 5, 6, 6, 6, 6, 6, 6],
  },
  burst: {
    great: [8, 7, 5, 4, 3, 2, 2, 1, 0, 0],
    up: [74, 54, 42, 30, 19, 13, 8, 6, 5, 4],
    down: [0, 3, 4, 6, 8, 8, 8, 8, 8, 8],
  },
  /** 시도 비용 · 코치비(억). */
  cost: [10, 20, 40, 70, 100, 150, 200, 300, 500, 1000],
  fee: [0, 2, 4, 10, 40, 90, 250, 300, 400, 800],
};

/** 단계 순서대로 이은 숫자. */
export const focusList = (values, unit = '', sep = ' · ') =>
  values.map((v) => `${v.toLocaleString('en-US')}${unit}`).join(sep);
