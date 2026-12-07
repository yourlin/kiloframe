import type { CSSProperties, ReactNode } from 'react';
import { fileUrl } from '../lib/api';
import { PALETTE } from '../theme';

/** Project cover: shows the cover image (with a cover-color gradient at the bottom) if any, otherwise the cover color + staff-line texture */
export function ProjectCover({
  color,
  assetId,
  height = 132,
  children,
  style,
}: {
  color?: string | null;
  assetId?: string | null;
  height?: number;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const c = color ?? PALETTE.vermilion;
  return (
    <div className={`project-cover${assetId ? ' has-image' : ''}`} style={{ height, ['--pc' as string]: c, ...style }}>
      {assetId && <img src={fileUrl({ id: assetId })} alt="" loading="lazy" />}
      {children}
    </div>
  );
}
