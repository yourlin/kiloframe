import { useRef, useState } from 'react';
import { fileUrl, thumbUrl, type Asset } from '../lib/api';

/**
 * Video in a work card: shows only the poster (first frame or custom poster); on hover it loads and loops muted, and pauses back to the poster on leave.
 * Avoids loading dozens of videos on one page at once.
 */
export function HoverVideo({ asset, className }: { asset: Pick<Asset, 'id' | 'meta' | 'name'>; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [playing, setPlaying] = useState(false);
  return (
    <div
      className={`hover-video${playing ? ' is-playing' : ''} ${className ?? ''}`}
      onMouseEnter={() => {
        setActive(true);
        requestAnimationFrame(() => ref.current?.play().catch(() => {}));
      }}
      onMouseLeave={() => {
        const v = ref.current;
        if (v) {
          v.pause();
          v.currentTime = 0;
        }
        setPlaying(false);
      }}
    >
      <img src={thumbUrl(asset)} alt={asset.name} loading="lazy" />
      {active && <video ref={ref} src={fileUrl(asset)} muted loop playsInline preload="auto" onPlaying={() => setPlaying(true)} />}
    </div>
  );
}
