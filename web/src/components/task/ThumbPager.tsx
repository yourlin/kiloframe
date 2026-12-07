import { Children, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { DownOutlined, LeftOutlined, RightOutlined, UpOutlined } from '@ant-design/icons';

/**
 * A strip of thumbnails that pages instead of scrolling: as many as fit, with previous / next buttons when there are
 * more. Opens on the page holding `current`.
 */
export function ThumbPager({
  children,
  vertical,
  current = 0,
  className = '',
  label,
}: {
  children: ReactNode;
  vertical?: boolean;
  /** Index of the item to show first (the version on screen) */
  current?: number;
  className?: string;
  label?: string;
}) {
  const items = Children.toArray(children);
  const box = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const [per, setPer] = useState(items.length);
  const [start, setStart] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    const one = probe.current?.firstElementChild as HTMLElement | null;
    if (!el || !one) return;
    const measure = () => {
      const gap = parseFloat(getComputedStyle(el).rowGap || getComputedStyle(el).gap || '8') || 8;
      const size = vertical ? one.offsetHeight : one.offsetWidth;
      const room = vertical ? el.clientHeight : el.clientWidth;
      if (!size || !room) return;
      const all = Math.floor((room + gap) / (size + gap));
      // Room for the two page buttons when not everything fits
      const n = all >= items.length ? items.length : Math.max(1, Math.floor((room - 2 * 28 + gap) / (size + gap)));
      setPer(n);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [items.length, vertical]);
  // Keep the current item on screen when the page size or the current item changes (adjusted while rendering, not in an effect)
  const seen = `${per}:${current}:${items.length}`;
  const [lastSeen, setLastSeen] = useState(seen);
  if (seen !== lastSeen) {
    setLastSeen(seen);
    const top = Math.max(0, items.length - per);
    setStart(current >= start && current < start + per ? Math.min(start, top) : Math.min(top, Math.max(0, current - Math.floor(per / 2))));
  }
  const paged = per < items.length;
  const max = Math.max(0, items.length - per);
  const Prev = vertical ? UpOutlined : LeftOutlined;
  const Next = vertical ? DownOutlined : RightOutlined;
  return (
    <div ref={box} className={`kf-pager${vertical ? ' is-vertical' : ''} ${className}`} aria-label={label}>
      {/* An invisible copy of one item, to know its size */}
      <div ref={probe} className="kf-pager-probe" aria-hidden inert>
        {items[0]}
      </div>
      {paged && (
        <button
          type="button"
          className="kf-pager-btn"
          aria-label="previous"
          disabled={start === 0}
          onClick={() => setStart((s) => Math.max(0, s - per))}
        >
          <Prev />
        </button>
      )}
      {items.slice(start, start + per)}
      {paged && (
        <button
          type="button"
          className="kf-pager-btn"
          aria-label="next"
          disabled={start >= max}
          onClick={() => setStart((s) => Math.min(max, s + per))}
        >
          <Next />
        </button>
      )}
    </div>
  );
}
