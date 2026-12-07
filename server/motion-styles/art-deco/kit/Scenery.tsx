// 装饰艺术组件库 · 布景件：星空、阶梯楼群剪影、塔楼立面、一点透视的大理石地面、机械万花筒、建筑剖面。
import React from "react";
import { useVideoConfig } from "remotion";
import { C, TAU, clamp, hash, lerp, mix, mulberry } from "./theme";
import { Pt, toD } from "./geom";
import { GLine, Airbrush, useUid } from "./Gold";
import { Sparkle } from "./Ornaments";

/** 夜空星星：n 个小点（按 seed 固定）+ 几颗四角星，t 秒驱动闪烁。只放在 maxY（画面高比例）以上 */
export const Stars: React.FC<{ t: number; n?: number; seed?: number; maxY?: number; sparkles?: number }> = ({ t, n = 90, seed = 7, maxY = 0.75, sparkles = 4 }) => {
  const { width: W, height: H } = useVideoConfig();
  const R = mulberry(seed);
  const dots = Array.from({ length: n }, () => ({ x: R() * W, y: R() * H * maxY, r: 0.6 + R() * 1.4, ph: R() * TAU }));
  const sp = Array.from({ length: sparkles }, () => ({ x: R() * W, y: R() * H * maxY * 0.9, r: (10 + R() * 14) * (H / 1080), ph: R() * TAU }));
  return (
    <g>
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.r * (H / 1080)} fill={C.ivory} opacity={0.35 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.2 + d.ph))} />
      ))}
      {sp.map((s, i) => (
        <Sparkle key={"s" + i} x={s.x} y={s.y} r={s.r * (0.75 + 0.25 * Math.sin(t * 3 + s.ph))} alpha={0.85} />
      ))}
    </g>
  );
};

/** 一座阶梯退台楼的外形（底宽 w、高 h、退台 steps 级、顶上可加尖塔 spire 比例） */
export function towerPts(cx: number, base: number, w: number, h: number, steps = 3, spire = 0.12): Pt[] {
  const L: Pt[] = [[cx - w / 2, base]];
  let hw = w / 2,
    y = base - h * (1 - spire) * 0.62;
  L.push([cx - hw, y]);
  for (let i = 0; i < steps; i++) {
    hw *= 0.72;
    L.push([cx - hw, y]);
    y -= (h * (1 - spire) * 0.38) / steps;
    L.push([cx - hw, y]);
  }
  if (spire > 0) L.push([cx - hw * 0.25, y], [cx, base - h]);
  const Rr = L.slice(0, spire > 0 ? -1 : undefined).reverse().map(([x, yy]) => [2 * cx - x, yy] as Pt);
  return [...L, ...Rr];
}

/** 远景楼群剪影：一排阶梯楼，暗色喷枪填色，上沿一道细金边。horizon 是地平线 y */
export const Skyline: React.FC<{ horizon: number; seed?: number; n?: number; maxH?: number; color?: string }> = ({ horizon, seed = 3, n = 9, maxH, color = "#141310" }) => {
  const { width: W, height: H } = useVideoConfig();
  const R = mulberry(seed);
  const mh = maxH ?? H * 0.35;
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const cx = ((i + 0.3 + R() * 0.4) / n) * W,
          w = (W / n) * (0.5 + R() * 0.5),
          h = mh * (0.35 + R() * 0.65);
        const pts = towerPts(cx, horizon, w, h, 2 + Math.floor(R() * 2), R() > 0.5 ? 0.15 : 0);
        return (
          <g key={i}>
            <Airbrush pts={pts} base={color} dir={-2.3} rim={1.2} rimColor={rgbaGold(0.55)} />
          </g>
        );
      })}
    </g>
  );
};
const rgbaGold = (a: number) => `rgba(201,162,75,${a})`;

/**
 * 塔楼立面：阶梯顶 + 竖向金线分列 + 窗格（四档亮度：亮 / 中 / 暗棕 / 熄）。
 * lit 0..1 控制亮窗比例（窗按 seed 固定的顺序一格格亮起，适合"灯一层层亮"）。
 */
export const TowerFacade: React.FC<{ x: number; y: number; w: number; h: number; cols?: number; rows?: number; seed?: number; lit?: number; crown?: boolean }> = ({
  x, y, w, h, cols = 10, rows = 14, seed = 11, lit = 0.6, crown = true,
}) => {
  const id = useUid("tf");
  const cw = w / cols,
    rh = h / rows;
  const shades = ["#c2aa5a", "#a8854a", "#6b4e2d", "#1a150e"];
  return (
    <g>
      <defs>
        <linearGradient id={id} x1={0} y1={0} x2={1} y2={0}>
          <stop offset={0} stopColor="#1c160d" />
          <stop offset={0.5} stopColor="#100d08" />
          <stop offset={1} stopColor="#0a0805" />
        </linearGradient>
      </defs>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${id})`} />
      {Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const k = hash(r * 31.7 + c * 7.3 + seed);
          const on = k < lit;
          const sh = on ? (k < lit * 0.4 ? 0 : k < lit * 0.75 ? 1 : 2) : 3;
          return <rect key={r + "-" + c} x={x + c * cw + cw * 0.3} y={y + r * rh + rh * 0.25} width={cw * 0.4} height={rh * 0.5} fill={shades[sh]} />;
        }),
      )}
      {Array.from({ length: cols + 1 }, (_, c) => (
        <GLine key={c} pts={[[x + c * cw, y], [x + c * cw, y + h]]} w={c % 5 === 0 ? 2 : 1.2} />
      ))}
      {crown &&
        [0, 1, 2].map((i) => {
          const inset = w * (0.12 + i * 0.12),
            yy = y - (i + 1) * rh * 0.9;
          return <GLine key={"c" + i} pts={[[x + inset - w * 0.12, yy + rh * 0.9], [x + inset, yy + rh * 0.9], [x + inset, yy], [x + w - inset, yy], [x + w - inset, yy + rh * 0.9], [x + w - inset + w * 0.12, yy + rh * 0.9]]} w={1.8} />;
        })}
    </g>
  );
};

/**
 * 一点透视的大理石放射拼花地面：消失点 (vx, vy)，地面从 top（y）铺到画面底；rays 条放射线 + 按 1/z 间距的横线，象牙/黑相间。
 * shift 0..1 往前推（地砖朝镜头移动 = 推镜头）。
 */
export const PerspectiveFloor: React.FC<{ vx: number; vy: number; top: number; rays?: number; rows?: number; shift?: number; light?: string; dark?: string }> = ({
  vx, vy, top, rays = 18, rows = 9, shift = 0, light = "#d8d0b8", dark = "#0b0906",
}) => {
  const { width: W, height: H } = useVideoConfig();
  const id = useUid("pf");
  const span = W * 1.6;
  const ys: number[] = [];
  for (let i = 0; i <= rows + 1; i++) {
    const z = 1 / (1 + (i - (shift % 1)) * 0.55);
    ys.push(lerp(H, top, 1 - z));
  }
  ys.push(top);
  ys.sort((a, b) => b - a);
  const xs = (y: number, j: number) => vx + ((j / rays - 0.5) * span * (y - vy)) / (H - vy);
  const cells: React.ReactNode[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    const y0 = clamp(ys[i], top, H),
      y1 = clamp(ys[i + 1], top, H);
    if (y0 - y1 < 0.5) continue;
    for (let j = 0; j < rays; j++) {
      const pts: Pt[] = [[xs(y0, j), y0], [xs(y0, j + 1), y0], [xs(y1, j + 1), y1], [xs(y1, j), y1]];
      const par = (i + j + Math.floor(shift)) % 2;
      cells.push(<path key={i + "-" + j} d={toD(pts, true)} fill={par ? light : dark} />);
    }
  }
  return (
    <g>
      <defs>
        <clipPath id={id}>
          <rect x={0} y={top} width={W} height={H - top} />
        </clipPath>
        <linearGradient id={id + "f"} x1={0} y1={0} x2={0} y2={1}>
          <stop offset={0} stopColor="#000" stopOpacity={0.85} />
          <stop offset={1} stopColor="#000" stopOpacity={0.1} />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${id})`}>
        {cells}
        <rect x={0} y={top} width={W} height={H - top} fill={`url(#${id}f)`} />
      </g>
      <GLine pts={[[0, top], [W, top]]} w={1.6} />
    </g>
  );
};

/**
 * 机械万花筒（巴斯比·伯克利俯拍）：把 render(i) 画的一瓣复制成 n 份绕 (cx,cy) 排开，可镜像、整体旋转 rot（弧度）。
 * 适合团队、系统的各部分、庆祝；最后锁成一个符号（钟面、徽章）。
 */
export const Kaleido: React.FC<{ cx: number; cy: number; n?: number; rot?: number; mirror?: boolean; render: (i: number) => React.ReactNode }> = ({ cx, cy, n = 8, rot = 0, mirror = true, render }) => (
  <g>
    {Array.from({ length: n }, (_, i) => {
      const a = ((rot + (i * TAU) / n) * 180) / Math.PI;
      const flip = mirror && i % 2 ? " scale(-1 1)" : "";
      return (
        <g key={i} transform={`translate(${cx} ${cy}) rotate(${a})${flip}`}>
          {render(i)}
        </g>
      );
    })}
  </g>
);

/**
 * 建筑剖面：一栋楼切开成 floors 层，每层一条金线楼板 + 两侧墙，楼梯折线；hi = 当前高亮的层（亮一层暖光）。
 * 主角在剖面里是一个强调色小点加速度线（自己用 GoldShape 画）。返回的 floorY(i) 用来定位。
 */
export const SectionTower: React.FC<{ cx: number; base: number; w: number; floorH: number; floors: number; hi?: number; part?: number }> = ({ cx, base, w, floorH, floors, hi = -1, part = 1 }) => {
  const x0 = cx - w / 2,
    x1 = cx + w / 2;
  return (
    <g>
      {Array.from({ length: floors }, (_, i) => {
        const y = base - i * floorH;
        const on = i === hi;
        return (
          <g key={i}>
            <rect x={x0} y={y - floorH} width={w} height={floorH} fill={on ? mix(C.black, "#6b4a18", 0.45) : i % 2 ? "#0f0c08" : "#0c0a07"} />
            <GLine pts={[[x0, y], [x1, y]]} w={i % 5 === 0 ? 2.4 : 1.4} part={part} />
            <GLine pts={[[x0 + w * 0.15, y], [x0 + w * 0.3, y - floorH], [x0 + w * 0.45, y]]} w={0.9} alpha={0.6} part={part} />
          </g>
        );
      })}
      <GLine pts={[[x0, base], [x0, base - floors * floorH]]} w={2.6} part={part} />
      <GLine pts={[[x1, base], [x1, base - floors * floorH]]} w={2.6} part={part} />
    </g>
  );
};
