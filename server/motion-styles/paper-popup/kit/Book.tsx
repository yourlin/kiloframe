// 立体书：布面精装、书口、书沟弯曲；封面翻到 90° 立起当背景板；翻页是一张沿长度卷曲的纸。
// children 放在书页坐标里（stage），backdrop 放在立起的背景板坐标里（sky）。
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { createPortal } from '@react-three/fiber';
import { makeBook, coverCanvases, CoverOpts, texOf } from './book';
import { PAGES } from './pages';

const texCache = new WeakMap<HTMLCanvasElement, THREE.Texture>();
/** 画布 → 纹理（同一张画布只建一次） */
export const pageTex = (c: HTMLCanvasElement) => {
  let t = texCache.get(c);
  if (!t) { t = texOf(c); texCache.set(c, t); }
  return t;
};

export type Spread = { sky: HTMLCanvasElement; ground: HTMLCanvasElement };

export type PopupBookProps = {
  /** 打开程度 0（合上）～1（封面立起成背景板）。旧版开书 2.6 秒，用 eio 缓动 */
  open: number;
  /** 当前跨页（翻页前） */
  spread: Spread;
  /** 翻页后的跨页（leaf > 0 时用） */
  next?: Spread;
  /** 翻页进度 0～1：0 = 还在 spread，1 = 已经到 next。旧版 2.3 秒，用 eio 缓动 */
  leaf?: number;
  /** 封面：烫金标题、布色、圆形插图 */
  cover?: CoverOpts;
  /** 放在立起的背景板上的东西（挂线的云、月亮、星星、天空翻板）：x 左右，y 沿背景板往上 0～0.30，z 小正数 = 在背景板前面 */
  backdrop?: React.ReactNode;
  /** 书在世界里的位置（默认原点） */
  position?: [number, number, number];
  rotationY?: number;
  children?: React.ReactNode;
};

export const PopupBook: React.FC<PopupBookProps> = ({ open, spread, next, leaf = 0, cover, backdrop, position = [0, 0, 0], rotationY = 0, children }) => {
  const coverKey = JSON.stringify({ t: cover?.title, g: cover?.tagline, c: cover?.cloth });
  const book = useMemo(() => {
    const b = makeBook(coverCanvases(cover ?? {}));
    for (const m of [b.leafFront, b.leafBack]) {
      (m.material as THREE.MeshStandardMaterial).emissive = new THREE.Color(1, 1, 1);
      (m.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.42;
    }
    return b;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverKey]);
  const u = Math.max(0, Math.min(1, leaf));
  const turning = next && u > 0 && u < 1;
  const done = next && u >= 1;
  const ground = done || turning ? next.ground : spread.ground;
  const sky = done ? next.sky : spread.sky;
  const setMap = (m: THREE.Material, c: HTMLCanvasElement, emissive = false) => {
    const mm = m as THREE.MeshStandardMaterial;
    const t = pageTex(c);
    if (mm.map !== t) { mm.map = t; if (emissive) mm.emissiveMap = t; mm.needsUpdate = true; }
  };
  setMap(book.groundMat, ground);
  setMap(book.backMat, sky);
  if (turning) { setMap(book.leafFront.material as THREE.Material, spread.ground, true); setMap(book.leafBack.material as THREE.Material, next.sky, true); }
  book.setLeaf(turning ? u : 0);
  book.setOpen((Math.PI / 2) * Math.max(0, Math.min(1, open)));
  book.root.position.set(...position);
  book.root.rotation.y = rotationY;
  return (
    <>
      <primitive object={book.root} />
      {createPortal(<>{children}</>, book.stage)}
      {createPortal(<>{backdrop}</>, book.sky)}
    </>
  );
};

/** 现成跨页 */
export const SPREAD = {
  meadow: (): Spread => ({ sky: PAGES.meadowSky(), ground: PAGES.meadowGround() }),
  forest: (): Spread => ({ sky: PAGES.forestSky(), ground: PAGES.forestGround() }),
  sea: (): Spread => ({ sky: PAGES.seaSky(), ground: PAGES.seaGround() }),
  seaNight: (): Spread => ({ sky: PAGES.nightSky(), ground: PAGES.seaGround() }),
  sketch: (note = '', word = ''): Spread => ({ sky: PAGES.sketchSky(note), ground: PAGES.sketchGround(word) }),
};
