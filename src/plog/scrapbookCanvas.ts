// 手绘版生活手帐：直接画到 Canvas，完全不受浏览器缩放/DPR 影响。
export type ScrapbookPhoto = {
  key: string;
  assetId?: string;
  media?: string;
  caption: string;
  memberName: string;
  createdAt: number;
};

type Urls = Record<string, string>;

const W = 1200;
const MARGIN = 56;
const GAP = 40;
const COL_W = (W - MARGIN * 2 - GAP) / 2;

const THEMES: Record<string, { sub: string; title: string; note: string }> = {
  a: { sub: 'LITTLE MOMENTS / 生活手帐', title: '把日子，慢慢收藏', note: '平凡的一天，也有值得留住的光。' },
  f: { sub: 'AUTUMN NOTES / 秋日手帐', title: '拾起一页秋天', note: '把暖色的片刻，贴进我们的日记。' },
  g: { sub: 'ON THE ROAD / 胶片旅行', title: '沿途都是好时光', note: '下一站，和你一起。' },
  h: { sub: 'SEASON BY SEASON / 四季拼贴', title: '日子自有四季', note: '把每个季节，过成喜欢的样子。' },
};

const INK = '#474939';
const ACCENT = '#7c8a62';
const PAPER = '#f5efdf';
const TAPE = 'rgba(188,196,155,.85)';

function imageFromUrl(src: string, timeoutMs: number): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (value: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.decoding = 'async';
    img.src = src;
  });
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  // 先 fetch 成 blob：同源请求有明确超时和 HTTP 状态，避免 <img> 永久挂起。
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(src, { signal: controller.signal, cache: 'no-store' });
    clearTimeout(timer);
    if (response.ok) {
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const img = await imageFromUrl(objectUrl, 8000);
      URL.revokeObjectURL(objectUrl);
      if (img) return img;
    }
  } catch {
    // 继续走下面的直接加载兜底
  }
  return imageFromUrl(src, 12000);
}

function timeLabel(ts: number) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

export async function renderScrapbookImage(
  photos: ScrapbookPhoto[],
  urls: Urls,
  date: string,
  theme = 'a',
): Promise<string> {
  const design = THEMES[theme] || THEMES.a;
  const images = await Promise.all(photos.map((p) => loadImage((p.assetId && urls[p.assetId]) || p.media || '')));
  if (photos.length && images.every((img) => !img)) {
    throw new Error('照片加载失败，请检查网络后重试');
  }

  const heights = [0, 0];
  const placed: {
    photo: ScrapbookPhoto; img: HTMLImageElement | null;
    x: number; y: number; w: number; h: number; imgH: number; rot: number;
  }[] = [];
  let cursor = 300;

  photos.forEach((photo, i) => {
    const img = images[i];
    const innerW = COL_W - 18;
    const ratio = img && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.75;
    const imgH = Math.min(COL_W * 1.35, Math.max(COL_W * 0.55, innerW * ratio));
    const frameH = 18 + imgH + 62;
    const col = heights[0] <= heights[1] ? 0 : 1;
    const y = cursor + heights[col];
    placed.push({
      photo, img, x: MARGIN + col * (COL_W + GAP), y, w: COL_W, h: frameH, imgH,
      rot: i % 2 === 0 ? -2.5 : 2.5,
    });
    heights[col] += frameH + 46;
  });

  const contentBottom = cursor + Math.max(heights[0], heights[1]) - 46;
  const H = Math.max(contentBottom + 190, 900);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布');

  // 纸张 + 细点纹理
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(137,121,89,.10)';
  for (let y = 8; y < H; y += 7) {
    for (let x = 8; x < W; x += 7) {
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // 标题区
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = ACCENT;
  ctx.font = '700 18px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(design.sub, MARGIN, 66);

  ctx.fillStyle = INK;
  ctx.font = '400 22px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(date.replace(/-/g, ' / '), MARGIN, 106);

  ctx.font = '600 58px "STKaiti", "KaiTi", "Songti SC", serif';
  ctx.fillText(design.title, MARGIN, 180);

  ctx.fillStyle = '#6b6459';
  ctx.font = '400 22px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(design.note, MARGIN, 222);

  ctx.strokeStyle = 'rgba(71,73,57,.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN, 252);
  ctx.lineTo(W - MARGIN, 252);
  ctx.stroke();

  // 照片
  placed.forEach((item, index) => {
    const cx = item.x + item.w / 2;
    const cy = item.y + item.h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((item.rot * Math.PI) / 180);
    ctx.translate(-cx, -cy);

    ctx.shadowColor = 'rgba(35,27,23,.18)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#fffcf4';
    ctx.fillRect(item.x, item.y, item.w, item.h);
    ctx.shadowColor = 'transparent';

    const innerX = item.x + 9;
    const innerY = item.y + 9;
    const innerW = item.w - 18;
    if (item.img) {
      const drawH = innerW * (item.img.naturalHeight / item.img.naturalWidth);
      ctx.drawImage(item.img, innerX, innerY, innerW, drawH);
    } else {
      ctx.fillStyle = '#ded6c6';
      ctx.fillRect(innerX, innerY, innerW, item.imgH);
    }

    // 胶带
    ctx.save();
    ctx.translate(cx, item.y + 2);
    ctx.rotate(-0.05);
    ctx.fillStyle = TAPE;
    ctx.fillRect(-90, -13, 180, 26);
    ctx.restore();

    // 说明
    const baseY = item.y + 18 + item.imgH + 34;
    ctx.fillStyle = '#7a7568';
    ctx.font = '500 18px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(String(index + 1).padStart(2, '0'), item.x + 10, baseY);

    ctx.fillStyle = INK;
    ctx.font = '400 20px "STKaiti", "KaiTi", serif';
    const caption = (item.photo.caption || '留住这一刻').slice(0, 14);
    ctx.fillText(caption, item.x + 48, baseY, item.w - 150);

    ctx.fillStyle = '#8a8477';
    ctx.font = '400 17px "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(timeLabel(item.photo.createdAt), item.x + item.w - 10, baseY);
    ctx.textAlign = 'left';

    ctx.restore();
  });

  // 页脚
  const footY = contentBottom + 80;
  ctx.strokeStyle = 'rgba(71,73,57,.3)';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(MARGIN, footY);
  ctx.lineTo(W - MARGIN, footY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = ACCENT;
  ctx.font = '400 20px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText('✳ 生活的碎片，拼成我们的今天。', MARGIN, footY + 44);

  ctx.fillStyle = '#8a8477';
  ctx.font = '400 18px "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('01 / 01', W - MARGIN, footY + 44);
  ctx.fillText(`${photos.length} 个珍藏片刻`, W - MARGIN, footY + 82);
  ctx.textAlign = 'left';

  ctx.fillText('resonance · 共同日记', MARGIN, footY + 82);

  return canvas.toDataURL('image/png');
}
