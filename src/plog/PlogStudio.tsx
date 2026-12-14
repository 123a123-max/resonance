import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PlogSpec, PlogTheme, POSTER_W, POSTER_H, PLOG_LAYOUTS,
  buildSpec, groupByMember, slotUrl, layoutRects,
} from './types';
import { suggestTitles } from './inspiration';
import { renderScrapbookImage } from './scrapbookCanvas';

export type PlogMoment = {
  id: string; serverId?: number; assetId?: string; media?: string;
  memberId: string; kind: 'image' | 'video'; caption: string;
  createdAt: number; duration?: number | null; trimStart?: number;
};
export type PlogMember = { id: string; serverId?: number; nickname: string };

type Urls = Record<string, string>;
const MEMBER_COLORS = ['#ff4d3d', '#ffd23f', '#2f6bff', '#28a06a', '#8b5cf6'];

function useAspects(slots: PlogSpec['slots'], urls: Urls) {
  const [aspects, setAspects] = useState<Record<string, number>>({});
  const key = slots.map((s) => s.key).join('|');
  useEffect(() => {
    let alive = true;
    const jobs = slots.map((s) => new Promise<[string, number]>((resolve) => {
      const src = slotUrl(s, urls);
      if (!src) { resolve([s.key, 1]); return; }
      const img = new Image();
      img.onload = () => resolve([s.key, img.naturalWidth / Math.max(1, img.naturalHeight)]);
      img.onerror = () => resolve([s.key, 1]);
      img.src = src;
    }));
    Promise.all(jobs).then((pairs) => { if (alive) setAspects(Object.fromEntries(pairs)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, urls]);
  return aspects;
}

/* 旧归档的拼贴渲染（保持历史记录可看） */
function Poster({ spec, urls }: { spec: PlogSpec; urls: Urls }) {
  const slots = useMemo(() => spec.slots.filter((s) => s.kind !== 'video'), [spec.slots]);
  const aspects = useAspects(slots, urls);
  const ratios = slots.map((s) => aspects[s.key] ?? 1);
  const rects = layoutRects(ratios, spec.layoutId);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const style = PLOG_LAYOUTS.find((l) => l.id === spec.layoutId)?.style || 'plain';

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => {
      const s = Math.min(el.clientWidth / POSTER_W, el.clientHeight / POSTER_H);
      setScale(s > 0 ? s : 0.4);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="plog-poster-fit" ref={wrapRef}>
      <div className="plog-poster-scaler" style={{ width: POSTER_W * scale, height: POSTER_H * scale }}>
        <div
          className={`plog-page plog-theme-${spec.theme} style-${style}`}
          style={{ width: POSTER_W, height: POSTER_H, transform: `scale(${scale})` }}
        >
          <header className="plog-head">
            {style === 'journal' && <span className="plog-sub">LITTLE MOMENTS / 生活手帐</span>}
            <h2>{spec.title}</h2>
            <time>{spec.date.replace(/-/g, ' / ')}</time>
          </header>

          {slots.map((slot, i) => {
            const r = rects[i];
            if (!r) return null;
            const src = slotUrl(slot, urls);
            return (
              <figure
                key={slot.key}
                className={`plog-slot ${r.h < 150 ? 'plog-slot-sm' : ''}`}
                style={{ left: r.x, top: r.y, width: r.w, height: r.h, transform: `rotate(${r.rot}deg)` }}
              >
                {style === 'polaroid' || style === 'journal' ? <span className="plog-tape" aria-hidden="true" /> : null}
                {src ? <img src={src} alt={slot.caption || '照片'} /> : <span className="plog-missing">照片未载入</span>}
                <figcaption>{slot.caption || slot.memberName}</figcaption>
              </figure>
            );
          })}

          {!!spec.copy && <p className="plog-copy">{spec.copy}</p>}
          {!slots.length && <p className="plog-empty">今天还没有照片</p>}
        </div>
      </div>
    </div>
  );
}

function VideoWall({ spec, urls }: { spec: PlogSpec; urls: Urls }) {
  const groups = groupByMember(spec.slots);
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setRound((r) => r + 1), 5000);
    return () => window.clearInterval(timer);
  }, [playing]);

  if (!groups.length) return <div className="plog-empty-stage">今天还没有素材</div>;
  const active = round % groups.length;

  return (
    <div className="plog-reel-wrap">
      <div className="plog-video-head">
        <b>{spec.title}</b>
        <span>{groups.length} 人 · 每段 5 秒</span>
      </div>
      <div className={`plog-reel reel-${Math.min(groups.length, 5)}`}>
        {groups.map((group, gi) => {
          const slot = group.slots[round % group.slots.length];
          const src = slotUrl(slot, urls);
          const isActive = gi === active;
          const start = slot.trimStart || 0;
          return (
            <article className={`plog-cell ${isActive ? 'is-active' : ''}`} key={group.key}>
              <header>
                <span className="plog-dot" style={{ background: MEMBER_COLORS[gi % MEMBER_COLORS.length] }} />
                {group.name}
              </header>
              <div className="plog-cell-media">
                {slot.kind === 'video' ? (
                  <video
                    key={slot.key}
                    src={src}
                    muted
                    playsInline
                    autoPlay={isActive && playing}
                    preload="metadata"
                    onLoadedMetadata={(e) => { e.currentTarget.currentTime = start; }}
                    onTimeUpdate={(e) => {
                      if (e.currentTarget.currentTime >= start + 5) e.currentTarget.pause();
                    }}
                  />
                ) : src ? (
                  <img key={slot.key} src={src} alt={slot.caption || '照片'} loading="lazy" />
                ) : (
                  <span className="plog-missing">素材未载入</span>
                )}
              </div>
              <footer>{slot.caption || (slot.kind === 'video' ? `视频 ${start.toFixed(1)}s–${(start + 5).toFixed(1)}s` : '照片')}</footer>
            </article>
          );
        })}
      </div>
      <div className="plog-reel-bar">
        <button className="plog-btn tiny" onClick={() => setPlaying((p) => !p)}>{playing ? '暂停' : '播放'}</button>
        <span className="plog-muted">每一格 5 秒轮换 · 视频从选定片段开始播放</span>
      </div>
    </div>
  );
}

export function PlogView({ spec, urls }: { spec: PlogSpec; urls: Urls }) {
  return (
    <div className="plog-view">
      {spec.kind === 'video' ? <VideoWall spec={spec} urls={urls} /> : <Poster spec={spec} urls={urls} />}
    </div>
  );
}

function IdeaRow({ ideas, onPick }: { ideas: string[]; onPick: (v: string) => void }) {
  if (!ideas.length) return null;
  return (
    <div className="plog-ideas">
      {ideas.map((idea, i) => (
        <button key={i} className="plog-idea" onClick={() => onPick(idea)}>{idea}</button>
      ))}
    </div>
  );
}

type PlogStudioProps = {
  moments: PlogMoment[];
  members?: PlogMember[];
  urls: Urls;
  date: string;
  template?: string;
  onClose: () => void;
  onSave?: (spec: PlogSpec, template: string) => void;
};

/** 生成 Plog = 首页生活手帐（仅照片）的同款 Canvas 图，直接下载 PNG。 */
export function PlogStudio({ moments, members, urls, date, template, onClose, onSave }: PlogStudioProps) {
  const photos = useMemo(() => moments.filter((m) => m.kind === 'image'), [moments]);
  const theme = template === 'f' || template === 'g' || template === 'h' ? template : 'a';
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const recordedRef = useRef('');
  const photoSig = photos.map((p) => `${p.id}:${p.assetId || ''}:${p.media || ''}:${p.caption}`).join('|');
  const urlSig = Object.keys(urls).sort().map((k) => `${k}=${urls[k]}`).join('|');

  useEffect(() => {
    let alive = true;
    setPreview('');
    setError('');
    renderScrapbookImage(
      photos.map((p) => ({
        key: p.id,
        assetId: p.assetId,
        media: p.media,
        caption: p.caption,
        memberName: '',
        createdAt: p.createdAt,
      })),
      urls,
      date,
      theme,
    )
      .then((url) => {
        if (!alive) return;
        setPreview(url);
        const recordKey = `${photoSig}|${date}|${theme}`;
        if (recordedRef.current !== recordKey) {
          recordedRef.current = recordKey;
          try {
            const themeId: PlogTheme = theme === 'f' ? 'autumn' : (theme === 'g' || theme === 'h') ? 'night' : 'paper';
            const spec = buildSpec(moments as any, (members || []) as any, date, 'plog', PLOG_LAYOUTS[0]?.id || 'mosaic', themeId, '', '');
            onSave?.(spec, theme);
          } catch {
            // 记录失败不影响预览
          }
        }
      })
      .catch((err) => { if (alive) { setPreview(''); setError(err instanceof Error ? err.message : String(err)); } });
    return () => { alive = false; };
  }, [photoSig, urlSig, date, theme]);

  const onExport = () => {
    if (!preview) return;
    setBusy(true);
    try {
      const a = document.createElement('a');
      a.href = preview;
      a.download = `resonance-${date}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      window.setTimeout(() => setBusy(false), 600);
    }
  };

  return (
    <div className="plog-studio" role="dialog" aria-modal="true" aria-label="生成 Plog">
      <div className="plog-panel">
        <header className="plog-panel-head">
          <div>
            <b>生成 Plog</b>
            <span>{date} · {photos.length} 张照片 · 已排除视频</span>
          </div>
          <button className="plog-btn" onClick={onClose}>关闭</button>
        </header>

        <div className="plog-scrapbook-stage">
          {preview ? (
            <img className="plog-scrapbook-img" src={preview} alt="生活手帐导出预览" />
          ) : (
            <div className="plog-scrapbook-loading">{error ? `生成失败：${error}` : '正在生成手帐…'}</div>
          )}
        </div>

        <footer className="plog-panel-foot">
          <span className="plog-muted">与首页生活手帐一致 · 视频不参与</span>
          <div className="plog-foot-actions">
            <button className="plog-btn primary" onClick={onExport} disabled={!preview || busy}>
              {busy ? '导出中…' : '导出 PNG'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

type VideoProps = {
  moments: PlogMoment[];
  members: PlogMember[];
  urls: Urls;
  date: string;
  onClose: () => void;
  onSave: (spec: PlogSpec) => void;
};

export function VideoStudio({ moments, members, urls, date, onClose, onSave }: VideoProps) {
  const [title, setTitle] = useState(`共同日记 · ${date}`);
  const [titleIdeas, setTitleIdeas] = useState<string[]>([]);
  const spec = useMemo(
    () => buildSpec(moments, members, date, 'video', 'members', 'paper', title, ''),
    [moments, members, date, title],
  );

  return (
    <div className="plog-studio" role="dialog" aria-modal="true" aria-label="生成视频">
      <div className="plog-panel">
        <header className="plog-panel-head">
          <div>
            <b>生成视频</b>
            <span>{date} · {moments.length} 条素材 · {spec.memberCount} 位成员</span>
          </div>
          <button className="plog-btn" onClick={onClose}>关闭</button>
        </header>

        <div className="plog-meta">
          <label className="plog-field">
            <span>标题</span>
            <input value={title} maxLength={24} onChange={(e) => setTitle(e.target.value)} placeholder="给这段视频起个标题" />
            <button className="plog-btn tiny" onClick={() => setTitleIdeas(suggestTitles(members, date, true))}>灵感</button>
          </label>
          <IdeaRow ideas={titleIdeas} onPick={(v) => { setTitle(v); setTitleIdeas([]); }} />
        </div>

        <div className="plog-stage-wrap">
          <div className="plog-stage stage-reel"><VideoWall spec={spec} urls={urls} /></div>
        </div>

        <footer className="plog-panel-foot">
          <span className="plog-muted">按人数分格 · 照片停 5 秒 · 视频播放选定片段</span>
          <div className="plog-foot-actions">
            <button className="plog-btn primary" onClick={() => onSave(spec)}>保存</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
