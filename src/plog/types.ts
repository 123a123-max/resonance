// Plog（图片拼贴）与 Video（分栏回放）的数据模型与排版计算。
export type PlogKind = 'plog' | 'video';
export type PlogTheme = 'paper' | 'autumn' | 'night';

export type PlogSlot = {
  key: string;
  serverId?: number;
  assetId?: string;
  media?: string;
  memberId: string;
  memberName: string;
  kind: 'image' | 'video';
  caption: string;
  createdAt: number;
  duration?: number | null;
  trimStart?: number;
};

export type PlogSpec = {
  schema: 3;
  kind: PlogKind;
  date: string;
  title: string;
  copy: string;
  layoutId: string;
  theme: PlogTheme;
  memberCount: number;
  slots: PlogSlot[];
};

export const POSTER_W = 1080;
export const POSTER_H = 1440;
// 标题区：0–152px 只放标题与日期；图片一律从 180px 开始。
export const POSTER_CONTENT = { x: 40, y: 180, w: 1000, h: 1120 };

export type PlogRect = { x: number; y: number; w: number; h: number; rot: number };

export type LayoutMeta = {
  id: string;
  name: string;
  style: 'plain' | 'polaroid' | 'film' | 'journal';
  cols?: number;
};

export const PLOG_LAYOUTS: LayoutMeta[] = [
  { id: 'journal', name: '生活手帐', style: 'journal', cols: 2 },
  { id: 'auto', name: '自由拼贴', style: 'plain' },
  { id: 'polaroid', name: '拍立得', style: 'polaroid', cols: 2 },
  { id: 'film', name: '胶片', style: 'film', cols: 3 },
  { id: 'grid4', name: '双列', style: 'plain', cols: 2 },
  { id: 'grid9', name: '三列', style: 'plain', cols: 3 },
];

export const THEMES: { id: PlogTheme; name: string; swatch: string }[] = [
  { id: 'paper', name: '米白纸张', swatch: '#f4efe3' },
  { id: 'autumn', name: '秋日暖棕', swatch: '#d98b4a' },
  { id: 'night', name: '夜蓝胶片', swatch: '#1f2a44' },
];

/** 固定列数的瀑布排版：格子宽高比 = 图片宽高比，只缩放不裁切。 */
export function computeRects(aspects: number[], cols: number): PlogRect[] {
  const n = aspects.length;
  if (!n) return [];
  const gap = 14;
  const c = Math.max(1, Math.min(cols, n));
  const colW = (POSTER_CONTENT.w - gap * (c - 1)) / c;
  const heights = new Array(c).fill(0);
  const raw: PlogRect[] = [];

  aspects.forEach((aspect, i) => {
    const col = i % c;
    const ratio = Math.max(0.2, Math.min(5, aspect || 1));
    const h = colW / ratio;
    raw.push({ x: col * (colW + gap), y: heights[col], w: colW, h, rot: 0 });
    heights[col] += h + gap;
  });

  const contentH = Math.max(...heights) - gap;
  const scale = Math.min(1, POSTER_CONTENT.h / contentH);
  const totalW = colW * c * scale + gap * (c - 1) * scale;
  const offsetX = POSTER_CONTENT.x + (POSTER_CONTENT.w - totalW) / 2;
  const offsetY = POSTER_CONTENT.y + (POSTER_CONTENT.h - contentH * scale) / 2;

  return raw.map((r) => ({
    x: offsetX + r.x * scale,
    y: offsetY + r.y * scale,
    w: r.w * scale,
    h: r.h * scale,
    rot: 0,
  }));
}

function bestCols(aspects: number[]): number {
  const n = aspects.length;
  if (!n) return 1;
  let best = 1;
  let bestScore = -1;
  for (let cols = 1; cols <= Math.min(4, Math.max(1, n)); cols++) {
    const rects = computeRects(aspects, cols);
    if (!rects.length) continue;
    const score = rects[0].w;
    if (score > bestScore + 0.5) { bestScore = score; best = cols; }
  }
  return best;
}

export function layoutRects(aspects: number[], layoutId: string): PlogRect[] {
  const meta = PLOG_LAYOUTS.find((l) => l.id === layoutId) || PLOG_LAYOUTS[0];
  let cols = meta.cols || bestCols(aspects);
  if (meta.style === 'polaroid' || meta.style === 'film' || meta.style === 'journal') {
    cols = Math.max(cols, bestCols(aspects));
  }
  const rects = computeRects(aspects, cols);
  if (meta.style === 'polaroid' || meta.style === 'journal') {
    return rects.map((r, i) => {
      const pad = 10;
      return {
        x: r.x + pad, y: r.y + pad, w: Math.max(40, r.w - pad * 2), h: Math.max(40, r.h - pad * 2),
        rot: i % 2 === 0 ? -4.5 : 4.5,
      };
    });
  }
  return rects;
}

type MemberLike = { id: string; serverId?: number; nickname: string };
type MomentLike = {
  id: string; serverId?: number; assetId?: string; media?: string;
  memberId: string; kind: 'image' | 'video'; caption: string;
  createdAt: number; duration?: number | null; trimStart?: number;
};

export function buildSlots(moments: MomentLike[], members: MemberLike[]): PlogSlot[] {
  return [...moments]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((m) => {
      const owner = members.find((x) => String(x.serverId) === m.memberId || x.id === m.memberId);
      return {
        key: m.id,
        serverId: m.serverId,
        assetId: m.assetId,
        media: m.media,
        memberId: m.memberId,
        memberName: owner?.nickname || '成员',
        kind: m.kind,
        caption: m.caption,
        createdAt: m.createdAt,
        duration: m.duration ?? null,
        trimStart: m.trimStart || 0,
      };
    });
}

export function slotUrl(slot: PlogSlot, urls: Record<string, string>): string {
  return (slot.assetId && urls[slot.assetId]) || slot.media || '';
}

export function groupByMember(slots: PlogSlot[]): { key: string; name: string; slots: PlogSlot[] }[] {
  const map = new Map<string, { key: string; name: string; slots: PlogSlot[] }>();
  for (const s of slots) {
    const key = s.memberId || s.memberName;
    if (!map.has(key)) map.set(key, { key, name: s.memberName, slots: [] });
    map.get(key)!.slots.push(s);
  }
  return [...map.values()];
}

export function buildSpec(
  moments: MomentLike[], members: MemberLike[], date: string,
  kind: PlogKind, layoutId: string, theme: PlogTheme, title: string, copy: string,
): PlogSpec {
  const all = buildSlots(moments, members);
  const slots = kind === 'plog' ? all.filter((s) => s.kind === 'image') : all;
  return {
    schema: 3,
    kind,
    date,
    title: title.trim() || `共同日记 · ${date}`,
    copy: copy.trim(),
    layoutId,
    theme,
    memberCount: new Set(slots.map((s) => s.memberId)).size,
    slots,
  };
}
