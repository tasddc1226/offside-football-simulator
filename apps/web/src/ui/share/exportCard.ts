import { qrRows } from '@offside/app-core/shareArt';
import { shareStep, type ShareCardKind } from '@offside/app-core/shareActions';

export async function exportCard(source: File, kind: ShareCardKind, story: boolean, caption = '') {
  const url = URL.createObjectURL(source);
  const canvas = document.createElement('canvas');
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = 1080,
      h = story ? 1920 : img.naturalHeight;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0b251e';
    ctx.fillRect(0, 0, w, h);
    const scale = Math.min(w / img.naturalWidth, (h - (story ? 390 : 168)) / img.naturalHeight);
    const iw = Math.round(scale * img.naturalWidth),
      ih = Math.round(scale * img.naturalHeight);
    const y = story ? Math.round((h - ih - 214) / 2) : 0;
    ctx.drawImage(img, Math.round((w - iw) / 2), y, iw, ih);
    const cell = story ? 4 : 3,
      size = 49 * cell,
      x = w - size - 42,
      top = y + ih + (story ? 14 : 10);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, top, size, size);
    ctx.fillStyle = '#000';
    qrRows(kind, 'web').forEach((row, j) => {
      for (let i = 0; i < row.length; i++)
        if (row[i] === '1') ctx.fillRect(x + i * cell, top + j * cell, cell, cell);
    });
    ctx.fillStyle = '#ffdc85';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(caption || 'OFFSIDE', 52, top + size / 2 - 6, x - 85);
    ctx.fillStyle = '#ffffff';
    ctx.font = '32px sans-serif';
    ctx.fillText('offside-lab.com', 52, top + size / 2 + 43);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
    if (!blob) throw Error('PNG');
    shareStep(kind, 'made');
    if (story) shareStep(kind, 'story');
    return new File([blob], source.name, { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = 0;
  }
}
export function download(kind: ShareCardKind, url: string, name: string, fallback = false) {
  if (!fallback) shareStep(kind, 'click');
  try {
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    shareStep(kind, 'save');
  } catch {
    shareStep(kind, 'fail');
    throw Error('download');
  }
}
