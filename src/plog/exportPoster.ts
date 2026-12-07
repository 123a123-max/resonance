import { PlogSpec, POSTER_W, POSTER_H, layoutRects, slotUrl, PLOG_LAYOUTS } from './types';

type Urls = Record<string, string>;

const PALETTE: Record<PlogSpec['theme'], { bg: string; ink: string; sub: string }> = {
  paper: { bg: '#f4efe3', ink: '#161513', sub: '#6b6459' },
  autumn: { bg: '#efd9b8', ink: '#2a1c10', sub: '#7a5a35' },
  night: { bg: '#1e2534', ink: '#f3efe6', sub: '#aab3c5' },
};

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    // 同源与 blob 图片都不需要 CORS；设置 crossOrigin 反而可能被某些静态服务拒绝。
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, start: number, family: string) {
  let size = start;
  do {
    ctx.font = `900 ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  } while (size > 16);
  return size;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxWidth) {
      lines.push(line);
      line = ch;
      if (lines.length === maxLines - 1) break;
    } else {
      line += ch;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

export async function exportPosterPng(spec: PlogSpec, urls: Urls): Promise<Blob> {
  const family = '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
  const slots = spec.slots.filter((s) => s.kind !== 'video');
  const images = await Promise.all(slots.map((s) => loadImage(slotUrl(s, urls))));
  const aspects = images.map((img) => (img && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1));
  const rects = layoutRects(aspects, spec.layoutId);
  const style = PLOG_LAYOUTS.find((l) => l.id === spec.layoutId)?.style || 'plain';

  const canvas = document.createElement('canvas');
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布');

  const p = PALETTE[spec.theme] || PALETTE.paper;
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = p.ink;
  for (let i = -POSTER_H; i < POSTER_W; i += 18) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + POSTER_H, POSTER_H);
    ctx.stroke();
  }
  ctx.restore();

  const title = spec.title || `共同日记 · ${spec.date}`;
  if (style === 'journal') {
    ctx.fillStyle = p.sub;
    ctx.font = `700 16px ${family}`;
    ctx.fillText('LITTLE MOMENTS / 生活手帐', 40, 30);
  }
  const size = fitFont(ctx, title, POSTER_W - 80, 46, family);
  ctx.fillStyle = p.ink;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `900 ${size}px ${family}`;
  ctx.fillText(title, 40, 40 + size);

  ctx.fillStyle = p.sub;
  ctx.font = `600 20px ${family}`;
  ctx.fillText(spec.date.replace(/-/g, ' / '), 40, 124);

  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(40, 152);
  ctx.lineTo(POSTER_W - 40, 152);
  ctx.stroke();

  slots.forEach((slot, i) => {
    const r = rects[i];
    if (!r) return;
    const img = images[i];
    ctx.save();
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    ctx.translate(cx, cy);
    ctx.rotate((r.rot * Math.PI) / 180);
    ctx.translate(-cx, -cy);

    // 卡片底（拍立得留白 / 胶片深色边）
    if (style === 'film') {
      ctx.fillStyle = '#141414';
      ctx.fillRect(r.x - 12, r.y - 12, r.w + 24, r.h + 24);
      ctx.fillStyle = '#f4efe3';
      for (let x = r.x - 4; x < r.x + r.w; x += 26) {
        ctx.fillRect(x, r.y - 8, 10, 6);
        ctx.fillRect(x, r.y + r.h + 2, 10, 6);
      }
    } else {
      ctx.fillStyle = '#fffdf6';
      ctx.fillRect(r.x - 8, r.y - 8, r.w + 16, r.h + 16);
    }

    ctx.fillStyle = '#e9e1d2';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    if (img) ctx.drawImage(img, r.x, r.y, r.w, r.h);

    if (style === 'polaroid' || style === 'journal') {
      ctx.save();
      ctx.translate(r.x + r.w / 2, r.y);
      ctx.rotate(-0.05);
      ctx.fillStyle = 'rgba(226,205,160,.85)';
      ctx.fillRect(-r.w * 0.18, -12, r.w * 0.36, 24);
      ctx.restore();
    }

    const caption = (slot.caption || slot.memberName || '').slice(0, 16);
    if (caption) {
      const barH = r.h < 150 ? 22 : 34;
      ctx.fillStyle = 'rgba(17,17,17,.58)';
      ctx.fillRect(r.x, r.y + r.h - barH, r.w, barH);
      ctx.fillStyle = '#fff';
      ctx.font = `600 ${r.h < 150 ? 12 : 18}px ${family}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(caption, r.x + 10, r.y + r.h - barH / 2, r.w - 20);
    }
    ctx.restore();
  });

  if (spec.copy) {
    ctx.fillStyle = p.sub;
    ctx.font = `600 22px ${family}`;
    ctx.textBaseline = 'alphabetic';
    const lines = wrap(ctx, spec.copy, POSTER_W - 80, 2);
    lines.forEach((line, i) => ctx.fillText(line, 40, 1336 + i * 32));
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('导出失败'))), 'image/png');
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
