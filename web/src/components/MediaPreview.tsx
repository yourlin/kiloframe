import { useEffect, useRef, useState } from 'react';
import { Button, Image, Typography } from 'antd';
import { PauseCircleFilled, PlayCircleFilled, FileTextOutlined } from '@ant-design/icons';
import WaveSurfer from 'wavesurfer.js';
import { fileUrl, thumbUrl, type Asset } from '../lib/api';
import { useAssetText } from '../lib/hooks';
import { PALETTE, paletteFor } from '../theme';
import { useAppearance } from '../lib/AppearanceProvider';

/** Audio waveform player (wavesurfer.js) */
export function AudioWave({ src, height = 56, color = PALETTE.music }: { src: string; height?: number; color?: string }) {
  const { appearance } = useAppearance();
  const ref = useRef<HTMLDivElement>(null);
  const ws = useRef<WaveSurfer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState('0:00');
  useEffect(() => {
    if (!ref.current) return;
    const w = WaveSurfer.create({
      container: ref.current,
      url: src,
      height,
      waveColor: 'rgba(245,240,231,0.28)',
      progressColor: '#BF3E24',
      cursorColor: '#26231E',
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      normalize: true,
    });
    const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    w.on('play', () => setPlaying(true));
    w.on('pause', () => setPlaying(false));
    w.on('finish', () => setPlaying(false));
    w.on('timeupdate', (t) => setTime(fmt(t)));
    w.on('ready', (d) => setTime(fmt(d)));
    ws.current = w;
    return () => {
      w.destroy();
      ws.current = null;
    };
  }, [src, height]);
  useEffect(() => {
    const palette = paletteFor(appearance);
    const cssVar = color.match(/^var\((--[a-z0-9-]+)\)$/i);
    const progressColor = cssVar ? getComputedStyle(document.documentElement).getPropertyValue(cssVar[1]).trim() || palette.music : color;
    ws.current?.setOptions({
      waveColor: appearance === 'paper' ? 'rgba(38,35,30,0.24)' : 'rgba(245,240,231,0.28)',
      progressColor,
      cursorColor: palette.ink,
    });
  }, [appearance, color, src, height]);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <Button
        type="text"
        shape="circle"
        size="large"
        aria-label={playing ? 'pause' : 'play'}
        icon={playing ? <PauseCircleFilled style={{ fontSize: 34, color }} /> : <PlayCircleFilled style={{ fontSize: 34, color }} />}
        onClick={() => ws.current?.playPause()}
      />
      <div ref={ref} style={{ flex: 1, minWidth: 0 }} />
      <span className="mono" style={{ color: PALETTE.ink3, minWidth: 36 }}>
        {time}
      </span>
    </div>
  );
}

/** Render a preview by work type: image / video / audio / text */
export function MediaPreview({ asset, compact = false }: { asset: Asset; compact?: boolean }) {
  if (asset.kind === 'image' && asset.url)
    return (
      <div
        className="media-thumb"
        style={
          compact
            ? undefined
            : { aspectRatio: asset.meta?.width && asset.meta?.height ? `${asset.meta.width} / ${asset.meta.height}` : '1 / 1' }
        }
      >
        <Image src={fileUrl(asset)} alt={asset.name} style={{ objectFit: 'cover' }} width="100%" height="100%" />
      </div>
    );
  if (asset.kind === 'video' && asset.url)
    return (
      <div
        className="media-thumb"
        style={{ aspectRatio: asset.meta?.width && asset.meta?.height ? `${asset.meta.width} / ${asset.meta.height}` : '16 / 9' }}
      >
        <video src={fileUrl(asset)} poster={thumbUrl(asset)} controls preload="metadata" playsInline />
      </div>
    );
  if (asset.kind === 'audio' && asset.url) return <AudioWave src={fileUrl(asset)} height={compact ? 40 : 56} />;
  return (
    <div style={{ background: 'var(--paper-2)', borderRadius: 8, padding: 12, maxHeight: compact ? 120 : 320, overflow: 'auto' }}>
      <Typography.Text type="secondary">
        <FileTextOutlined /> {asset.kind}
      </Typography.Text>
      <pre className="mono" style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0' }}>
        <AssetText asset={asset} />
      </pre>
    </div>
  );
}

/** A text asset's whole text (long ones load from their media URL) */
export function AssetText({ asset }: { asset: Pick<Asset, 'text' | 'textUrl'> }) {
  return <>{useAssetText(asset)}</>;
}
