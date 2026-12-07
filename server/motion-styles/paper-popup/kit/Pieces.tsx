// 纸件：弹出件、静态纸卡、吊线挂件、木棍太阳、铰链门、天空翻板。全部放在 <PopupBook> 里（书页坐标，米）。
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { cutMesh, thread } from './cutmesh';
import { back, seg, ss, eio, spring } from './motion';
import { useStage } from './Stage';
import { pageTex } from './Book.tsx';
import { BOOK } from './theme';

/** art.ts 函数返回的剪纸：画布 + 世界尺寸（米）+ 锚点 */
export type CutItem = { c: HTMLCanvasElement; w: number; h: number; ax: number; ay: number; pad?: number };

const artCache = new Map<string, CutItem>();
/** 剪纸画一次就缓存：art("hill-1", () => hill(.24, .075, '#b5e39a', '#93cc78', 11)) */
export function art(key: string, make: () => CutItem): CutItem {
  let a = artCache.get(key);
  if (!a) { a = make(); artCache.set(key, a); }
  return a;
}

/** 弹出顺序：由后往前，延迟 = (0.3 − z) × 1.2 秒（旧版数字） */
export const popDelay = (z: number, step = 1.2) => (0.3 - z) * step;

/** 弹起 / 收起进度 0～1：back(…, 1.7) 0.55 秒立起，ss 0.4 秒倒下（同样由后往前，每远 1 cm 早 0.006 s） */
export function riseK(t: number, rise: number, fold = 1e9, z = 0.15, pop = true) {
  const up = pop ? back(seg(t, rise, rise + 0.55), 1.7) : t >= rise ? 1 : 0;
  const tf = fold + (0.3 - z) * 0.6;
  const dn = 1 - ss(seg(t, tf, tf + 0.4));
  return Math.min(up, dn);
}

type V3 = [number, number, number];

export type PopperProps = {
  item: CutItem;
  /** 书页坐标（米）：x −0.22～0.22，z 0（书脊）～0.30（读者）；y 默认 0 = 贴着页面 */
  x: number;
  z: number;
  y?: number;
  /** 开始弹起的秒数（镜头内）。常用 base + popDelay(z) */
  rise: number;
  /** 开始倒下的秒数（翻页前），不填 = 不倒 */
  fold?: number;
  /** 平躺方向：−1 向后倒（靠后的件），+1 向前倒、正面朝下（靠前的件）。默认 z > 0.15 → −1 */
  dir?: number;
  /** 绕底边摇摆幅度（弧度），花草 0.03～0.08 */
  sway?: number;
  phase?: number;
  /** 绕竖直轴转一点，让纸卡斜对镜头（弧度） */
  ry?: number;
  /** false = 不带回弹，到点直接立起 */
  pop?: boolean;
  /** 纸卡背面颜色，默认素纸 #efe8da */
  backCol?: string;
  /** 不投影 */
  noShadow?: boolean;
  /** 纸卡在立起平面里的额外位移 [dx, dy]（米）：波浪条左右滑、上下起伏 */
  offset?: [number, number];
  /** 放在纸卡上的子物体（门、窗光）：纸卡自己的坐标，原点 = 底边中点 */
  children?: React.ReactNode;
};

/** 弹出件：平躺在书页上，到 rise 秒绕底边“啪”地立起 */
export const Popper: React.FC<PopperProps> = ({ item, x, z, y = 0, rise, fold, dir, sway = 0, phase, ry = 0, pop = true, backCol, noShadow, offset, children }) => {
  const { t } = useStage();
  const m = useMemo(() => cutMesh(item, { backCol, shadow: !noShadow }), [item, backCol, noShadow]);
  const k = riseK(t, rise, fold, z, pop);
  const d = dir ?? (z > 0.15 ? -1 : 1);
  const ph = phase ?? x * 40;
  m.rotation.z = sway ? Math.sin(t * 1.6 + ph) * sway * k : 0;
  m.position.set(offset?.[0] ?? 0, offset?.[1] ?? 0, 0);
  return (
    <group position={[x, y, z]} rotation={[d * (Math.PI / 2) * (1 - k), 0, 0]} visible={k > 0.002}>
      <group rotation={[0, ry, 0]}>
        <primitive object={m} />
        {children}
      </group>
    </group>
  );
};

export type CutCardProps = {
  item: CutItem;
  position: V3;
  rotation?: V3;
  scale?: number;
  /** 水平翻面画镜像道具时不要用负缩放（会把正反面材质对调），重画一张镜像的 */
  backCol?: string;
  visible?: boolean;
  children?: React.ReactNode;
};
/** 静态纸卡（不弹起）：角色手里的东西、船帆船身、背景板上的装饰 */
export const CutCard: React.FC<CutCardProps> = ({ item, position, rotation = [0, 0, 0], scale = 1, backCol, visible = true, children }) => {
  const m = useMemo(() => cutMesh(item, { backCol }), [item, backCol]);
  return (
    <group position={position} rotation={rotation} scale={scale} visible={visible}>
      <primitive object={m} />
      {children}
    </group>
  );
};

/** 细线（挂件、吊牌的线），从原点往上 len 米 */
export const Thread: React.FC<{ len?: number; position?: V3; color?: string }> = ({ len = 0.2, position = [0, 0, -0.0004], color }) => {
  const m = useMemo(() => thread(len, color), [len, color]);
  return <primitive object={m} position={position} />;
};

export type HangingCardProps = {
  item: CutItem;
  /** 背景板坐标：挂好时的位置 */
  x: number;
  y: number;
  z?: number;
  /** 开始落下的秒数：从上方 0.25 m 落下，弹簧落定 */
  drop: number;
  /** 开始收回的秒数 */
  lift?: number;
  /** 线的长度（米），默认 0.2；两根线时给 threads 偏移 */
  threads?: number[];
  len?: number;
  /** 轻轻晃的幅度（米），默认 0.002 */
  bob?: number;
};
/** 吊线挂件：云、月亮、星星，挂在背景板前；放在 PopupBook 的 backdrop 里 */
export const HangingCard: React.FC<HangingCardProps> = ({ item, x, y, z = 0.03, drop, lift = 1e9, threads = [0], len = 0.2, bob = 0.002 }) => {
  const { t } = useStage();
  const k = t < drop ? 0 : Math.min(1.15, spring(t - drop, 7, 0.35));
  const up = ss(seg(t, lift, lift + 0.6));
  const yy = y + (1 - k) * 0.25 + up * 0.3 + Math.sin(t * 1.3 + x * 30) * bob;
  return (
    <group position={[x, yy, z]} visible={t >= drop && up < 1}>
      <CutCard item={item} position={[0, 0, 0]} />
      {threads.map((dx, i) => (
        <Thread key={i} len={len} position={[dx, item.h * (1 - item.ay) * 0.9, -0.0004]} />
      ))}
    </group>
  );
};

/** 插在木棍上的太阳 / 月亮：从远山后面升起、落下。height 0 = 藏在页面下，1 = 升到顶 */
export const StickProp: React.FC<{ item: CutItem; x: number; z: number; height: number; travel?: number }> = ({ item, x, z, height, travel = 0.12 }) => (
  <CutCard item={item} position={[x, -travel + height * travel, z]} />
);

/** 铰链门：纸卡绕左边转开，angle 弧度（0 = 关上，正 = 向外开）。旧版开门用 back(…) */
export const Hinged: React.FC<{ item: CutItem; position: V3; angle: number; backCol?: string }> = ({ item, position, angle, backCol = '#8a5a34' }) => {
  const it = useMemo(() => ({ ...item, ax: (item.pad ?? 30) / (item.w * 5200) }), [item]);
  return <CutCard item={it} position={position} rotation={[0, -angle, 0]} backCol={backCol} />;
};

export type SkySlatsProps = {
  /** 正面图（白天），背面图（夜晚）：两张背景页画布 */
  front: HTMLCanvasElement;
  backImg: HTMLCanvasElement;
  /** 第一片开始翻的秒数 */
  flipAt: number;
  /** 片数，默认 4；相邻错开 0.28 秒，每片 0.7 秒（eio） */
  n?: number;
  stagger?: number;
  /** 反向翻回的秒数 */
  flipBackAt?: number;
};
/** 天空翻板（三面翻广告牌）：背景板前一排竖条依次翻面，白天 → 夜晚。放在 backdrop 里 */
export const SkySlats: React.FC<SkySlatsProps> = ({ front, backImg, flipAt, n = 4, stagger = 0.28, flipBackAt = 1e9 }) => {
  const { t } = useStage();
  const W = BOOK.W - 0.006, w = W / n, h = BOOK.D - 0.03;
  const slats = useMemo(() => {
    const dayT = pageTex(front), nightT = pageTex(backImg);
    return Array.from({ length: n }, (_, i) => {
      const g = new THREE.Group();
      g.position.set(-BOOK.W / 2 + 0.003 + w * (i + 0.5), 0.03 + h / 2, 0.004);
      const mk = (tex: THREE.Texture, side: THREE.Side, flipU: boolean) => {
        const geo = new THREE.PlaneGeometry(w, h); const uv = geo.attributes.uv;
        for (let k = 0; k < uv.count; k++) { const u = uv.getX(k), v = uv.getY(k); uv.setXY(k, (i + (flipU ? 1 - u : u)) / n, (0.03 + v * h) / BOOK.D); }
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side })); m.receiveShadow = true; m.castShadow = true; return m;
      };
      g.add(mk(dayT, THREE.FrontSide, false), mk(nightT, THREE.BackSide, true));
      return g;
    });
  }, [front, backImg, n, w, h]);
  slats.forEach((g, i) => {
    g.rotation.y = Math.PI * (eio(seg(t, flipAt + i * stagger, flipAt + 0.7 + i * stagger)) - eio(seg(t, flipBackAt + i * stagger, flipBackAt + 0.7 + i * stagger)));
  });
  return <>{slats.map((g, i) => <primitive key={i} object={g} />)}</>;
};
