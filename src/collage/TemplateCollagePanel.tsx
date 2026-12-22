/**
 * 生活拼贴 —— 内联设置条组件。
 *
 * 挂在「共同日记」卡片的 tabs 下方，点击「生活拼贴」标签后展开。
 * 交互严格按约定：
 *   · 不弹选择窗、不在右上角加按钮、不重复上传；
 *   · 左侧选风格，右侧小框实时预览该风格模板；
 *   · 照片直接取「今天的 moments」里的图片，按上传顺序自动使用；
 *   · 点「立即生成」输出一张带照片的拼贴图，可下载、可「再来一张」。
 */
import { useEffect, useState } from 'react';
import { TEMPLATE_STYLES, type TemplateStyle } from './templateStyles';
import { renderStyleCollage, downloadCollage, loadImage, toSafeDataURL } from './templateRenderer';

const MAX_PHOTOS = 4;

interface PhotoItem {
  id: string;
  url: string;
  memberId: string;
  name: string;
}

interface MomentLike {
  id: string;
  kind: 'image' | 'video';
  memberId?: string;
  assetId?: string;
  media?: string;
}

interface Props {
  /** 今日已上传的照片（由 App 传入，来自 store.moments） */
  moments: MomentLike[];
  /** 已解析好的图片 URL：assetId -> blob URL */
  mediaUrls: Record<string, string>;
  members?: { id: string; serverId?: number; nickname: string }[];
}

export default function TemplateCollagePanel({ moments, mediaUrls, members }: Props) {
  // 默认选中第一套风格
  const [styleId, setStyleId] = useState<string>(TEMPLATE_STYLES[0].id);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string>('');
  const [error, setError] = useState('');
  // 当前成品用的随机种子；「再来一张」会换一个新种子重新排布
  const [seed, setSeed] = useState<number>(0);

  const style: TemplateStyle = TEMPLATE_STYLES.find((s) => s.id === styleId) || TEMPLATE_STYLES[0];

  // 生成结果是 blob URL，替换或关闭时释放旧的
  useEffect(() => () => { if (result.startsWith('blob:')) URL.revokeObjectURL(result); }, [result]);

  /** 今日照片：只取图片，跳过视频；超过 4 张时按成员平均预选，允许手动调整 */
  const photos: PhotoItem[] = moments
    .filter((m) => m.kind === 'image')
    .map((m) => {
      const url = (m.assetId && mediaUrls[m.assetId]) || m.media || '';
      const memberId = m.memberId || 'me';
      const owner = members?.find((x) => String(x.serverId) === memberId || x.id === memberId);
      return { id: m.id, url, memberId, name: owner?.nickname || '成员' };
    })
    .filter((p) => !!p.url);

  const pickBalanced = (): string[] => {
    const groups = new Map<string, PhotoItem[]>();
    for (const p of photos) {
      const arr = groups.get(p.memberId) || [];
      arr.push(p);
      groups.set(p.memberId, arr);
    }
    const picked: PhotoItem[] = [];
    let round = 0;
    while (picked.length < MAX_PHOTOS) {
      let added = false;
      for (const list of groups.values()) {
        const item = list[round];
        if (item && picked.length < MAX_PHOTOS) { picked.push(item); added = true; }
      }
      if (!added) break;
      round++;
    }
    return picked.map((p) => p.id);
  };

  const [selected, setSelected] = useState<string[]>([]);
  const photosKey = photos.map((p) => p.id).join('|');
  useEffect(() => {
    setSelected(pickBalanced());
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photosKey]);

  const toggle = (id: string) => {
    setError('');
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_PHOTOS) { setError(`最多选择 ${MAX_PHOTOS} 张照片`); return prev; }
      return [...prev, id];
    });
  };

  const chosen = photos.filter((p) => selected.includes(p.id));
  const chosenKey = chosen.map((p) => p.url).join('|');

  // 预加载已选照片和模板，点击「立即生成」时直接复用已解码的图片
  useEffect(() => {
    chosen.forEach((p) => { void toSafeDataURL(p.url).then((src) => loadImage(src)).catch(() => {}); });
  }, [chosenKey]);
  useEffect(() => {
    void toSafeDataURL(style.image).then((src) => loadImage(src)).catch(() => {});
  }, [style.image]);

  // 切换风格时清掉旧结果与错误（模板预览会立刻跟着变）
  useEffect(() => { setResult(''); setError(''); }, [styleId]);

  /** 生成：只使用已选照片；不传 seed 时每次都用新随机种子 */
  const generate = async (seedOverride?: number) => {
    if (!chosen.length) {
      setError('请先选择要放入拼贴的照片');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const out = await renderStyleCollage(style, chosen.map((p) => p.url), seedOverride);
      setResult(out.dataURL);
      setSeed(out.seed);
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const todayLabel = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
  const shown = chosen.length;

  return (
    <>
      <div className="collage-settings">
        <div className="collage-settings-main">
          <b>生活拼贴设置</b>

          {/* 风格选择：点一下右侧小框立刻换模板预览 */}
          <div className="collage-style-label muted">选择风格（共 {TEMPLATE_STYLES.length} 种）</div>
          <div className="collage-style-grid">
            {TEMPLATE_STYLES.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`collage-style-btn ${styleId === s.id ? 'active' : ''}`}
                title={s.desc}
                onClick={() => setStyleId(s.id)}
              >
                {s.name}
              </button>
            ))}
          </div>
          <div className="collage-style-desc muted">{style.desc}</div>

          {/* 今日照片：最多 4 张，超过时手动选择 */}
          <div className="collage-photo-info muted">
            今日照片 <b>{photos.length}</b> 张，已选 <b>{chosen.length}</b> / {MAX_PHOTOS} 张
            {photos.length > MAX_PHOTOS && <span className="collage-hint">（已按成员平均预选，可手动调整）</span>}
          </div>
          {photos.length > MAX_PHOTOS && (
            <div className="collage-picker">
              <div className="collage-picker-head">
                <span>手动选择（最多 {MAX_PHOTOS} 张）</span>
                <button type="button" className="btn small secondary" onClick={() => { setSelected(pickBalanced()); setError(''); }}>
                  平均选择
                </button>
              </div>
              <div className="collage-picker-grid">
                {photos.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`collage-pick ${selected.includes(p.id) ? 'active' : ''}`}
                    title={p.name}
                    onClick={() => toggle(p.id)}
                  >
                    <img src={p.url} alt={p.name} />
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="collage-hint muted">
            成品最多放入 4 张照片，按成员平均分配；照片保持正向、不裁剪。每次生成都会换一种排布。
          </div>

          {/* 生成按钮 */}
          <button type="button" className="btn collage-generate" disabled={busy} onClick={() => generate()}>
            {busy ? '生成中…' : '立即生成'}
          </button>
          {error && <div className="collage-error">{error}</div>}
        </div>

        {/* 右侧模板小框预览：跟着选中的风格实时切换 */}
        <div className="collage-preview-box">
          <div className="muted collage-preview-title">模板预览 · {style.name}</div>
          <img src={style.image} alt={`${style.name}模板预览`} />
          <div className="muted collage-preview-foot">9:16 竖版 · 照片位自动适配</div>
        </div>
      </div>

      {/* 生成结果大图预览 */}
      {result && (
        <div className="sheet open" onClick={() => setResult('')}>
          <div className="panel center collage-result-panel" onClick={(e) => e.stopPropagation()}>
            <div className="head">
              <b>拼贴已生成</b>
              <button className="btn small secondary" onClick={() => setResult('')}>关闭</button>
            </div>
            <p className="notice">已使用今日 {shown} 张照片 · {style.name} · 排布编号 {String(seed).slice(-6)}</p>
            <img className="collage-result-img" src={result} alt="生成的拼贴图" />
            <div className="collage-result-actions">
              <button
                className="btn secondary"
                disabled={busy}
                onClick={() => generate((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0)}
              >
                {busy ? '生成中…' : '再来一张'}
              </button>
              <button
                className="btn"
                onClick={() => downloadCollage(result, `resonance-生活拼贴-${style.name}-${todayLabel}.jpg`)}
              >
                下载图片
              </button>
            </div>
            <div className="muted collage-result-foot">「再来一张」会保留同一风格与今日照片，只换排布和点缀。</div>
          </div>
        </div>
      )}
    </>
  );
}
