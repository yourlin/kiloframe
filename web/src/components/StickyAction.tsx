import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Primary page action (e.g. "Save inference config"): rendered in place; when scrolled out of view, a copy floats at the top right (below the top bar).
 */
export function StickyAction({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setHidden(!e.isIntersecting), { rootMargin: '-64px 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <span ref={ref} className="sticky-action-anchor">
        {children}
      </span>
      {hidden && createPortal(<div className="sticky-action-float">{children}</div>, document.body)}
    </>
  );
}
