import { useEffect, useMemo, useState } from 'react';
import { renderScrapbookImage } from './plog/scrapbookCanvas';

type DiaryMoment = {
  id: string;
  kind: 'image' | 'video';
  assetId?: string;
  media?: string;
  caption: string;
  createdAt: number;
};

type Props = {
  theme: string;
  moments: DiaryMoment[];
  urls: Record<string, string>;
  date: string;
};

/** 与「制作 Plog」共用同一个 Canvas 渲染器，保证页面预览和成品完全一致。 */
export function DiaryCanvasPreview({ theme, moments, urls, date }: Props) {
  const [src, setSrc] = useState('');
  const photos = useMemo(() => moments.filter((m) => m.kind === 'image'), [moments]);
  const photoKey = photos.map((m) => `${m.id}:${m.assetId || ''}:${m.media || ''}:${m.caption}`).join('|');
  const urlKey = Object.keys(urls).sort().map((k) => `${k}=${urls[k]}`).join('|');

  useEffect(() => {
    let alive = true;
    setSrc('');
    renderScrapbookImage(
      photos.map((m) => ({
        key: m.id,
        assetId: m.assetId,
        media: m.media,
        caption: m.caption,
        memberName: '',
        createdAt: m.createdAt,
      })),
      urls,
      date,
      theme,
    )
      .then((url) => { if (alive) setSrc(url); })
      .catch(() => { if (alive) setSrc(''); });
    return () => { alive = false; };
  }, [photoKey, urlKey, date, theme]);

  if (!src) return <div className="diary-canvas-loading">正在生成模板预览…</div>;
  return <img className="diary-canvas-preview" src={src} alt="共同日记模板预览" />;
}
