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
const GAP = 64;
const COL_W = (W - MARGIN * 2 - GAP) / 2;

type Theme = {
  sub: string; title: string; note: string;
  paper: string; ink: string; accent: string; tape: string;
  line: string; frame: string; dot: string; noteColor: string;
  number: string; time: string; tilt: number;
};

const THEMES: Record<string, Theme> = {
  a: {
    sub: 'LITTLE MOMENTS / 生活手帐', title: '把日子，慢慢收藏', note: '平凡的一天，也有值得留住的光。',
    paper: '#f5efdf', ink: '#474939', accent: '#7c8a62', tape: '#bcc49b',
    line: 'rgba(71,73,57,.30)', frame: '#fffcf4', dot: 'rgba(137,121,89,.10)', noteColor: '#6b6459',
    number: '#887351', time: '#736d61', tilt: 2.5,
  },
  f: {
    sub: 'AUTUMN NOTES / 秋日手帐', title: '拾起一页秋天', note: '把暖色的片刻，贴进我们的日记。',
    paper: '#f5e9d9', ink: '#594333', accent: '#ad6139', tape: '#c69a61',
    line: 'rgba(89,67,51,.25)', frame: '#fffaf0', dot: 'rgba(120,90,60,.09)', noteColor: '#8a5a38',
    number: '#a06a45', time: '#8a6a4f', tilt: 3,
  },
  g: {
    sub: 'ON THE ROAD / 胶片旅行', title: '沿途都是好时光', note: '下一站，和你一起。',
    paper: '#303a34', ink: '#f8edce', accent: '#dcc17c', tape: '#92a799',
    line: 'rgba(248,237,206,.18)', frame: '#171e1a', dot: 'rgba(255,255,255,.06)', noteColor: '#dcc17c',
    number: '#d2c6aa', time: '#d2c6aa', tilt: 5,
  },
  h: {
    sub: 'SEASON BY SEASON / 四季拼贴', title: '日子自有四季', note: '把每个季节，过成喜欢的样子。',
    paper: '#eef0e5', ink: '#3f514b', accent: '#7b8c91', tape: '#adb9c2',
    line: 'rgba(63,81,75,.22)', frame: '#f9f6ec', dot: 'rgba(63,81,75,.08)', noteColor: '#5d716c',
    number: '#7b8c91', time: '#7b8c91', tilt: 2,
  },
};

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

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

async function loadImageUncached(src: string): Promise<HTMLImageElement | null> {
  // data/blob/同源图片不会污染画布，直接加载最快；只有跨域图片才需要先 fetch 成 blob。
  if (/^(data|blob):/.test(src)) return imageFromUrl(src, 12000);
  let sameOrigin = false;
  try {
    sameOrigin = new URL(src, location.href).origin === location.origin;
  } catch {
    sameOrigin = true;
  }
  if (sameOrigin) return imageFromUrl(src, 12000);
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

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  const cached = imageCache.get(src);
  if (cached) return cached;
  const promise = loadImageUncached(src);
  imageCache.set(src, promise);
  if (imageCache.size > 40) {
    const oldest = imageCache.keys().next().value;
    if (oldest && oldest !== src) imageCache.delete(oldest);
  }
  const image = await promise;
  if (!image) imageCache.delete(src);
  return image;
}

function timeLabel(ts: number) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}


/* ---------- 主题装饰插画（纯 Canvas 绘制） ---------- */
function drawCamera(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, s * .055); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.rect(-s * .5, -s * .28, s, s * .58); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, s * .02, s * .2, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, s * .02, s * .08, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.rect(-s * .18, -s * .4, s * .28, s * .12); ctx.stroke();
  ctx.beginPath(); ctx.arc(s * .34, -s * .2, s * .04, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawFilm(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-.12);
  ctx.fillStyle = color; ctx.fillRect(-s * .5, -s * .3, s, s * .6);
  ctx.fillStyle = 'rgba(250,245,230,.7)';
  for (let i = 0; i < 6; i++) {
    const hx = -s * .44 + i * (s * .88 / 5);
    ctx.fillRect(hx, -s * .26, s * .06, s * .08);
    ctx.fillRect(hx, s * .18, s * .06, s * .08);
  }
  ctx.fillStyle = 'rgba(250,245,230,.35)';
  for (let i = 0; i < 3; i++) ctx.fillRect(-s * .4 + i * s * .28, -s * .14, s * .22, s * .28);
  ctx.restore();
}

function drawMaple(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  const pts = [[0, -.55], [.12, -.2], [.42, -.32], [.25, .02], [.5, .18], [.12, .22], [.07, .55], [-.07, .55], [-.12, .22], [-.5, .18], [-.25, .02], [-.42, -.32], [-.12, -.2]];
  ctx.save(); ctx.translate(x, y); ctx.rotate(.08); ctx.fillStyle = color;
  ctx.beginPath();
  pts.forEach((p, i) => { const px = p[0] * s, py = p[1] * s; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, s * .035);
  ctx.beginPath(); ctx.moveTo(0, s * .5); ctx.lineTo(0, s * .72); ctx.stroke();
  ctx.restore();
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, trunk: string) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = trunk; ctx.fillRect(-s * .045, s * .28, s * .09, s * .26);
  ctx.fillStyle = color;
  for (let i = 0; i < 3; i++) {
    const yy = s * .34 - i * s * .22, w = s * (.38 - i * .075);
    ctx.beginPath(); ctx.moveTo(0, yy - s * .28); ctx.lineTo(w, yy); ctx.lineTo(-w, yy); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawFlower(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, center: string) {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = color;
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    ctx.beginPath(); ctx.ellipse(0, -s * .2, s * .13, s * .2, a, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = center; ctx.beginPath(); ctx.arc(0, 0, s * .1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBird(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(2, s * .06); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.ellipse(0, 0, s * .26, s * .14, -.15, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-s * .1, -.02); ctx.quadraticCurveTo(-s * .34, -s * .3, -s * .5, -s * .1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(s * .16, -.06); ctx.lineTo(s * .32, -.16); ctx.lineTo(s * .18, .06); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(s * .2, -.12, s * .03, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawIceCream(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, cone: string, scoop: string) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(-s * .18, 0); ctx.lineTo(0, s * .58); ctx.lineTo(s * .18, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = scoop;
  ctx.beginPath(); ctx.arc(0, -s * .08, s * .2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(-s * .1, -s * .22, s * .14, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(s * .1, -s * .22, s * .14, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawFan(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, s * .055);
  ctx.beginPath(); ctx.arc(0, 0, s * .32, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, s * .1, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * s * .12, Math.sin(a) * s * .12); ctx.quadraticCurveTo(Math.cos(a + .5) * s * .34, Math.sin(a + .5) * s * .34, Math.cos(a) * s * .32, Math.sin(a) * s * .32); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(0, s * .34); ctx.lineTo(0, s * .58); ctx.stroke();
  ctx.restore();
}

function drawSnowman(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(2, s * .05);
  ctx.beginPath(); ctx.arc(0, s * .18, s * .22, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -s * .14, s * .15, 0, Math.PI * 2); ctx.stroke();
  ctx.fillRect(-s * .14, -s * .38, s * .28, s * .08);
  ctx.beginPath(); ctx.arc(-s * .05, -s * .16, s * .02, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(s * .05, -s * .16, s * .02, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-s * .22, 0); ctx.lineTo(-s * .46, -s * .12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(s * .22, 0); ctx.lineTo(s * .46, -s * .12); ctx.stroke();
  ctx.restore();
}

function drawBook(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.fillStyle = 'rgba(250,245,230,.42)'; ctx.lineWidth = Math.max(2, s * .055); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(0, -s * .28); ctx.quadraticCurveTo(-s * .28, -s * .38, -s * .5, -s * .24); ctx.lineTo(-s * .5, s * .26); ctx.quadraticCurveTo(-s * .28, s * .14, 0, s * .3); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -s * .28); ctx.quadraticCurveTo(s * .28, -s * .38, s * .5, -s * .24); ctx.lineTo(s * .5, s * .26); ctx.quadraticCurveTo(s * .28, s * .14, 0, s * .3); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -s * .26); ctx.lineTo(0, s * .28); ctx.stroke();
  ctx.restore();
}

function drawCoffee(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, s * .055); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-s * .26, -s * .08); ctx.lineTo(-s * .2, s * .34); ctx.quadraticCurveTo(0, s * .42, s * .2, s * .34); ctx.lineTo(s * .26, -s * .08); ctx.closePath(); ctx.stroke();
  ctx.beginPath(); ctx.arc(s * .32, s * .08, s * .14, -Math.PI / 2, Math.PI / 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-s * .4, s * .42); ctx.lineTo(s * .4, s * .42); ctx.stroke();
  ctx.globalAlpha *= .65;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath(); ctx.moveTo(i * s * .18, -s * .28); ctx.bezierCurveTo(i * s * .18 - s * .12, -s * .44, i * s * .18 + s * .12, -s * .54, i * s * .18, -s * .72); ctx.stroke();
  }
  ctx.restore();
}

function drawThemeDecor(ctx: CanvasRenderingContext2D, theme: string, d: Theme) {
  ctx.save();
  ctx.globalAlpha = .78;
  if (theme === 'g') {
    drawCamera(ctx, 980, 92, 86, d.accent);
    drawFilm(ctx, 850, 188, 150, d.tape);
    drawCamera(ctx, 1110, 205, 58, d.tape);
  } else if (theme === 'f') {
    drawTree(ctx, 1080, 96, 96, '#d9a14e', '#8a5a38');
    drawMaple(ctx, 950, 92, 86, '#b5522d');
    drawMaple(ctx, 880, 190, 58, '#d08a45');
    drawTree(ctx, 1140, 210, 64, '#ddb062', '#8a5a38');
  } else if (theme === 'h') {
    drawFlower(ctx, 800, 96, 62, '#d98a9a', '#e7c05c');
    drawBird(ctx, 890, 86, 68, '#7b8c91');
    drawIceCream(ctx, 975, 100, 64, '#d8a45e', '#f2b8c6');
    drawFan(ctx, 1060, 90, 66, '#8aa3b5');
    drawMaple(ctx, 1120, 190, 58, '#b5522d');
    drawSnowman(ctx, 1170, 110, 66, '#9db8c9');
  } else {
    drawBook(ctx, 900, 100, 116, '#7c8a62');
    drawCoffee(ctx, 1060, 100, 88, '#a9774f');
    drawBook(ctx, 1120, 196, 64, '#b7a079');
    drawCoffee(ctx, 820, 188, 56, '#c69a61');
  }
  ctx.restore();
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
    const frameH = 18 + imgH + 70;
    const col = heights[0] <= heights[1] ? 0 : 1;
    const y = cursor + heights[col];
    placed.push({
      photo, img, x: MARGIN + col * (COL_W + GAP), y, w: COL_W, h: frameH, imgH,
      rot: i % 2 === 0 ? -design.tilt : design.tilt,
    });
    heights[col] += frameH + 40;
  });

  const contentBottom = cursor + Math.max(heights[0], heights[1]) - 46;
  const H = Math.max(contentBottom + 190, 900);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布');

  // 纸张 + 细点纹理
  ctx.fillStyle = design.paper;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = design.dot;
  for (let y = 8; y < H; y += 7) {
    for (let x = 8; x < W; x += 7) {
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // 标题区
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = design.accent;
  ctx.font = '700 18px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(design.sub, MARGIN, 66);

  ctx.fillStyle = design.ink;
  ctx.font = '400 22px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(date.replace(/-/g, ' / '), MARGIN, 106);

  ctx.font = '600 58px "STKaiti", "KaiTi", "Songti SC", serif';
  ctx.fillText(design.title, MARGIN, 180);

  ctx.fillStyle = design.noteColor;
  ctx.font = '400 22px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(design.note, MARGIN, 222);

  ctx.strokeStyle = design.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN, 252);
  ctx.lineTo(W - MARGIN, 252);
  ctx.stroke();

  // 主题装饰插画：只画在页面空白区（标题右侧），不遮挡照片与文字
  drawThemeDecor(ctx, theme, design);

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
    ctx.fillStyle = design.frame;
    ctx.fillRect(item.x, item.y, item.w, item.h);
    ctx.shadowColor = 'transparent';

    const innerX = item.x + 9;
    const innerY = item.y + 9;
    const innerW = item.w - 18;
    if (item.img) {
      // 等比完整放入相框，长截图不再溢出压到其它照片
      const iw = item.img.naturalWidth || 1;
      const ih = item.img.naturalHeight || 1;
      const scale = Math.min(innerW / iw, item.imgH / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.fillStyle = design.frame;
      ctx.fillRect(innerX, innerY, innerW, item.imgH);
      ctx.drawImage(item.img, innerX + (innerW - dw) / 2, innerY + (item.imgH - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#ded6c6';
      ctx.fillRect(innerX, innerY, innerW, item.imgH);
    }

    // 胶带
    ctx.save();
    ctx.translate(cx, item.y + 2);
    ctx.rotate(-0.05);
    ctx.fillStyle = design.tape;
    ctx.fillRect(-90, -13, 180, 26);
    ctx.restore();

    // 说明
    const baseY = item.y + 18 + item.imgH + 34;
    ctx.fillStyle = design.number;
    ctx.font = '500 18px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(String(index + 1).padStart(2, '0'), item.x + 10, baseY);

    ctx.fillStyle = design.ink;
    ctx.font = '400 20px "STKaiti", "KaiTi", serif';
    const caption = (item.photo.caption || '留住这一刻').slice(0, 14);
    ctx.fillText(caption, item.x + 48, baseY, item.w - 150);

    ctx.fillStyle = design.time;
    ctx.font = '400 17px "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(timeLabel(item.photo.createdAt), item.x + item.w - 64, baseY);
    ctx.textAlign = 'left';

    ctx.restore();
  });

  // 页脚
  const footY = contentBottom + 80;
  ctx.strokeStyle = design.line;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(MARGIN, footY);
  ctx.lineTo(W - MARGIN, footY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = design.accent;
  ctx.font = '400 20px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText('✳ 生活的碎片，拼成我们的今天。', MARGIN, footY + 44);

  ctx.fillStyle = design.time;
  ctx.font = '400 18px "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(date.replace(/-/g, ' / '), W - MARGIN, footY + 44);
  ctx.fillText(`${photos.length} 个珍藏片刻`, W - MARGIN, footY + 82);
  ctx.textAlign = 'left';

  ctx.fillText('resonance · 共同日记', MARGIN, footY + 82);

  return canvas.toDataURL('image/png');
}
