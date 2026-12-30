// T-11-1001 미리 그린 그림(assets/forge). 바탕 · 받침 · 망치는 장면이, 카드 정지 그림은 저사양 화면이 쓴다.
/* eslint-disable @typescript-eslint/no-require-imports */
export const BG = {
  lamp: require('../../../assets/forge/bg-lamp.webp') as number,
  zone: require('../../../assets/forge/bg-zone.webp') as number,
};
export const PLATE = {
  lamp: require('../../../assets/forge/plate-lamp.webp') as number,
  zone: require('../../../assets/forge/plate-zone.webp') as number,
};
export const TOOLS: number[] = [
  require('../../../assets/forge/tool-00.webp'),
  require('../../../assets/forge/tool-01.webp'),
  require('../../../assets/forge/tool-02.webp'),
  require('../../../assets/forge/tool-03.webp'),
  require('../../../assets/forge/tool-04.webp'),
  require('../../../assets/forge/tool-05.webp'),
  require('../../../assets/forge/tool-06.webp'),
  require('../../../assets/forge/tool-07.webp'),
  require('../../../assets/forge/tool-08.webp'),
  require('../../../assets/forge/tool-09.webp'),
  require('../../../assets/forge/tool-10.webp'),
  require('../../../assets/forge/tool-11.webp'),
  require('../../../assets/forge/tool-12.webp'),
  require('../../../assets/forge/tool-13.webp'),
  require('../../../assets/forge/tool-14.webp'),
];
/** 이름 · 선수 · 숫자가 없는 카드(+0 ~ +10). */
export const BLANKS: number[] = [
  require('../../../assets/forge/card-00.webp'),
  require('../../../assets/forge/card-01.webp'),
  require('../../../assets/forge/card-02.webp'),
  require('../../../assets/forge/card-03.webp'),
  require('../../../assets/forge/card-04.webp'),
  require('../../../assets/forge/card-05.webp'),
  require('../../../assets/forge/card-06.webp'),
  require('../../../assets/forge/card-07.webp'),
  require('../../../assets/forge/card-08.webp'),
  require('../../../assets/forge/card-09.webp'),
  require('../../../assets/forge/card-10.webp'),
];
