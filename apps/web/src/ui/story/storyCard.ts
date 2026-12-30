// T-11-1005 결산 이야기 공유 이미지. 스토리 1080×1920, 피드 1080×1350. 좌표는 너비 390 기준이고 아래에서 1080으로 키운다.
import { avatarImagePlan } from '@offside/game/avatar-image';
import { cardAvatarSpec } from '@offside/game/avatar';
import { cardTitle, STORY_SITE, type StoryCard } from '@offside/app-core/seasonStory';
import { seasonStoryText as L } from '@offside/app-core/i18n/ko/seasonStory';
import { teamSeasonLabel } from '@offside/app-core/seasonName';
import { composeAvatar } from '../avatarComposite';
import { adStrip, drawAds, drawGrass, drawLed, drawStand, LED_FONT, loadLed } from './led.js';

export type StoryShape = 'story' | 'feed';
const W = 390;
const K = 1080 / W;
const PAD = 22;
const BODY = "'Pretendard Variable','Apple SD Gothic Neo',system-ui,sans-serif";
type Player = { careerId: string; look?: string | null | undefined };
/** 선수 그림(face면 얼굴만). 못 그리면 빼고 그린다. */
const figure = (p: Player, face = false) =>
  composeAvatar(avatarImagePlan(cardAvatarSpec(p), face)).catch(() => null);

/** 캔버스에 카드 한 장을 그린다. 그리는 동안 다른 카드를 고르면(alive가 false) 그만둔다. */
export async function drawStoryCard(
  cv: HTMLCanvasElement,
  c: StoryCard,
  season: number,
  shape: StoryShape,
  names: boolean,
  alive: () => boolean,
): Promise<boolean> {
  const title = cardTitle(c, names);
  const recap = L.recapName({ season: teamSeasonLabel(season) });
  const words = [c.small, title, c.line, c.ask, recap, ...(c.squad ?? []).map((s) => s.name)].join(
    '',
  );
  const [figures, faces] = await Promise.all([
    Promise.all(c.figures.map((f) => figure(f))),
    Promise.all(
      (c.squad ?? []).map((s) => (s.face ? figure(s.face, true) : Promise.resolve(null))),
    ),
    loadLed(),
    document.fonts.load(`700 16px ${BODY}`, words).catch(() => []),
  ]);
  if (!alive()) return false;

  const story = shape === 'story';
  const H = story ? (W * 16) / 9 : (W * 5) / 4;
  const T = story ? 92 : 26;
  const B = story ? H - 134 : H - 20;
  cv.width = 1080;
  cv.height = Math.round(H * K);
  const x = cv.getContext('2d')!;
  x.scale(K, K);
  x.imageSmoothingQuality = 'high';
  const text = (
    s: string,
    X: number,
    Y: number,
    size: number,
    color: string,
    o: { align?: CanvasTextAlign; max?: number; font?: string; weight?: number } = {},
  ) => {
    let z = size;
    const set = () => (x.font = `${o.weight ?? 700} ${z}px ${o.font ?? BODY}`);
    set();
    while (z > 8 && x.measureText(s).width > (o.max ?? W - PAD * 2)) {
      z -= 0.5;
      set();
    }
    x.textAlign = o.align ?? 'left';
    x.fillStyle = color;
    x.shadowColor = '#000c';
    x.shadowBlur = 8 * K;
    x.fillText(s, X, Y);
    x.shadowBlur = 0;
  };
  const board = (Y: number, h: number, cell: number) => {
    x.fillStyle = '#232930';
    x.fillRect(0, Y - 5, W, h + 10);
    x.fillStyle = '#3b434d';
    x.fillRect(0, Y - 5, W, 1);
    x.fillRect(0, Y + h + 4, W, 1);
    drawLed(x, c.led, [0, Y, W, h], cell);
  };

  const feet = B - 48;
  /** 관중석과 잔디가 만나는 높이. */
  const edge = c.squad ? T + 146 : feet - (story ? 84 : 62);
  x.fillStyle = '#05070b';
  x.fillRect(0, 0, W, H);
  x.save();
  x.beginPath();
  x.rect(0, 0, W, edge);
  x.clip();
  x.translate(0, edge - H * 1.1);
  drawStand(x, W, H * 1.1);
  x.restore();
  if (!c.squad) {
    x.save();
    x.translate(0, edge);
    drawGrass(x, W, H - edge, feet - edge - 4);
    x.restore();
    drawAds(x, adStrip(`OFFSIDE   ${recap}`), W, edge - 27, 1.8);
  }
  const shade = x.createLinearGradient(0, 0, 0, edge);
  shade.addColorStop(0, '#05070be6');
  shade.addColorStop(0.5, '#05070b99');
  shade.addColorStop(1, '#05070b1a');
  x.fillStyle = shade;
  x.fillRect(0, 0, W, edge - (c.squad ? 0 : 27));

  text('OFFSIDE', PAD, T + 8, 19, '#fff', { weight: 900 });
  text(recap, W - PAD, T + 7, 13.5, '#c3d0de', { align: 'right' });
  text(c.small, PAD, T + 42, 15.5, '#c3d0de');
  text(title, PAD, T + 74, 27, '#fff', { weight: 800 });

  if (c.squad) {
    const led = story ? 62 : 50;
    board(T + 92, led, 1.95);
    const y0 = T + 97 + led;
    // 글 한 줄은 골키퍼 양옆 빈 곳에 놓는다.
    const foot = story ? B + 30 : B + 2;
    const ph = H - y0;
    for (let i = 0; i < 9; i++) {
      x.fillStyle = i % 2 ? '#1a5f38' : '#1f6b40';
      x.fillRect(0, y0 + (ph * i) / 9, W, ph / 9 + 1);
    }
    const g = x.createRadialGradient(W / 2, y0 + ph * 0.4, 20, W / 2, y0 + ph * 0.4, W * 0.95);
    g.addColorStop(0, '#0000001f');
    g.addColorStop(1, '#000000a8');
    x.fillStyle = g;
    x.fillRect(0, y0, W, ph);
    const top = y0 + 42;
    const area = foot - 34 - top;
    const half = y0 + (foot - y0) * 0.55;
    x.strokeStyle = '#ffffff80';
    x.lineWidth = 1.6;
    x.strokeRect(14, y0 + 10, W - 28, H);
    x.beginPath();
    x.moveTo(14, half);
    x.lineTo(W - 14, half);
    x.stroke();
    x.beginPath();
    x.arc(W / 2, half, 42, 0, 7);
    x.stroke();
    c.squad.forEach((s, i) => {
      const X = W * (0.07 + s.x * 0.0086);
      const own = s.who === 'raised';
      const youth = s.who === 'youth';
      let Y = top + (area * (s.y - 16)) / 75;
      const img = faces[i];
      if (own && img) {
        const r = story ? 21 : 18;
        const circle = () => {
          x.beginPath();
          x.arc(X, Y - 10, r, 0, 7);
        };
        x.save();
        x.shadowColor = '#ffae2e99';
        x.shadowBlur = 10 * K;
        circle();
        x.fillStyle = '#7c1a30';
        x.fill();
        x.restore();
        x.save();
        circle();
        x.clip();
        x.drawImage(img, X - r, Y - 10 - r, r * 2, (r * 2 * img.height) / img.width);
        x.restore();
        circle();
        x.strokeStyle = '#ffc958';
        x.lineWidth = 2;
        x.stroke();
        Y += 7;
      }
      x.fillStyle = youth ? '#07090c80' : '#07090c';
      x.beginPath();
      x.roundRect(X - 17, Y - 4, 34, 22, 3);
      x.fill();
      const color = own ? '#ffc958' : youth ? '#b9c6d4' : '#fff';
      text(String(Math.round(s.rating)), X, Y + 14, 19, color, { align: 'center', font: LED_FONT });
      text(youth || names ? s.name : s.slot, X, Y + 30, 11.5, '#fff', { align: 'center', max: 70 });
    });
    text(c.line, PAD, foot, 14.5, '#fff', { max: 130 });
    text(STORY_SITE, W - PAD, foot, 13.5, '#dbe6df', { align: 'right' });
    return true;
  }

  board(T + 94, 96, 3);
  let y = T + 222;
  text(c.line, PAD, y, 16.5, '#fff');
  y += 14;
  if (c.tenths !== undefined) {
    for (let i = 0; i < 10; i++) {
      x.fillStyle = i < c.tenths ? '#ffc958' : '#ffffff40';
      x.fillRect(PAD + i * 34.8, y, 31, 9);
    }
    y += 16;
  }
  if (c.seats !== undefined) {
    for (let i = 0; i < 100; i++) {
      const on = i < c.seats;
      x.fillStyle = on ? '#ffc958' : '#4a596b';
      x.shadowColor = '#ffae2e';
      x.shadowBlur = on ? 10 * K : 0;
      x.beginPath();
      x.roundRect(PAD + (i % 20) * 17.4, y + ((i / 20) | 0) * 11, 13.6, 8, [3, 3, 1, 1]);
      x.fill();
    }
    x.shadowBlur = 0;
    y += 54;
  }
  const imgs = figures.filter((f) => f !== null);
  const n = imgs.length;
  const tall = Math.min(feet - y + 6, n > 1 ? 205 : 250);
  // 가운데 선수를 마지막에 크게 그린다.
  const spots = n === 3 ? [0, 2, 1] : imgs.map((_, i) => i);
  for (const i of spots) {
    const img = imgs[i]!;
    const h = n < 3 || i === 1 ? tall : tall * 0.86;
    const w = (h * img.width) / img.height;
    const X = W / 2 + (i - (n - 1) / 2) * 112;
    const s = x.createRadialGradient(0, 0, 2, 0, 0, w * 0.4);
    s.addColorStop(0, '#000c');
    s.addColorStop(1, '#0000');
    x.save();
    x.translate(X, feet - 3);
    x.scale(1, 0.18);
    x.fillStyle = s;
    x.fillRect(-w, -w, w * 2, w * 2);
    x.restore();
    x.drawImage(img, X - w / 2, feet - h, w, h);
  }
  text(c.ask, W / 2, B - 15, 18, '#ffd98a', { align: 'center' });
  text(STORY_SITE, W / 2, B + 6, 13.5, '#eaf2ec', { align: 'center' });
  return true;
}

export const cardBlob = (cv: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) =>
    cv.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/jpeg', 0.93),
  );
