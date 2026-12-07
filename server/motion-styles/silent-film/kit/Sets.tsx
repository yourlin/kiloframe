// 布景件：天空、远山、街道和石子路、人行道、房子（窗、门、招牌、遮阳篷）、路灯、木箱、圆球（水果、面包、球）、树、桌子。
// 全部是 SVG 元素，胶片坐标，用 InkForm 画（灰值作画，印片负责色调）。
import React from "react";
import { catmull, ellipsePts, Pt, rectPts } from "./geom";
import { InkForm, InkStroke } from "./Ink";
import { hash } from "./motion";
import { FILM, grey, V } from "./theme";

/** 天空：上浅下略深的淡彩，可加几朵云 */
export const Sky: React.FC<{ v?: number; horizon?: number; clouds?: number; seed?: number }> = ({ v = 0.93, horizon = 640, clouds = 2, seed = 1 }) => {
  const cl: React.ReactNode[] = [];
  for (let i = 0; i < clouds; i++) {
    const cx = 200 + hash(seed * 3 + i) * 1040;
    const cy = 120 + hash(seed * 7 + i) * 200;
    const w = 140 + hash(seed + i * 5) * 160;
    const pts = catmull(
      [[cx - w, cy + 20], [cx - w * 0.6, cy - 25], [cx - w * 0.1, cy - 45], [cx + w * 0.45, cy - 30], [cx + w, cy + 15], [cx, cy + 32]],
      true,
      5,
    );
    cl.push(<InkForm key={i} pts={pts} v={v - 0.05} line={1.4} grad={0.1} hatch={0} seed={seed + i * 3} />);
  }
  return (
    <g>
      <defs>
        <linearGradient id="sf-sky" x1={0} y1={0} x2={0} y2={1}>
          <stop offset={0} stopColor={grey(v)} />
          <stop offset={1} stopColor={grey(v - 0.1)} />
        </linearGradient>
      </defs>
      <rect x={-400} y={-200} width={FILM.W + 800} height={horizon + 200} fill="url(#sf-sky)" />
      {cl}
    </g>
  );
};

/** 远山（一条起伏的灰带） */
export const Hills: React.FC<{ y?: number; v?: number; amp?: number; seed?: number; x0?: number; x1?: number }> = ({
  y = 620,
  v = 0.7,
  amp = 60,
  seed = 2,
  x0 = -200,
  x1 = FILM.W + 200,
}) => {
  const pts: Pt[] = [];
  const n = 9;
  for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y - amp * (0.4 + hash(seed + i) * 0.6)]);
  const all = catmull(pts, false, 6).concat([[x1, y + 120], [x0, y + 120]] as Pt[]);
  return <InkForm pts={all} v={v} line={2} grad={0.12} seed={seed} />;
};

/** 街道：从 y0 到 y1 的路面，带石子路的透视横缝 */
export const Street: React.FC<{ y0?: number; y1?: number; v?: number; cobbles?: boolean; x0?: number; x1?: number; seed?: number }> = ({
  y0 = 760,
  y1 = 1080,
  v = 0.6,
  cobbles = true,
  x0 = -200,
  x1 = FILM.W + 200,
  seed = 1,
}) => {
  const lines: React.ReactNode[] = [];
  if (cobbles) {
    let y = y0 + 14;
    let row = 0;
    while (y < y1) {
      const gapY = 10 + (y - y0) * 0.09;
      lines.push(<InkStroke key={`r${row}`} pts={[[x0, y], [x1, y]]} w={1.1} opacity={0.45} taper={0} seed={seed + row} />);
      const step = 40 + (y - y0) * 0.35;
      for (let x = x0 + (row % 2) * step * 0.5; x < x1; x += step) {
        lines.push(<InkStroke key={`c${row}-${Math.round(x)}`} pts={[[x, y], [x + 2, y + gapY]]} w={1} opacity={0.38} taper={0} seed={seed + row * 7 + x} />);
      }
      y += gapY;
      row++;
    }
  }
  return (
    <g>
      <InkForm pts={rectPts(x0, y0, x1 - x0, y1 - y0 + 40)} v={v} grad={0.1} line={2.2} hatch={0} seed={seed} />
      {lines}
    </g>
  );
};

/** 人行道：一条浅色的路沿 */
export const Sidewalk: React.FC<{ y?: number; h?: number; v?: number; x0?: number; x1?: number }> = ({ y = 720, h = 40, v = 0.74, x0 = -200, x1 = FILM.W + 200 }) => (
  <g>
    <InkForm pts={rectPts(x0, y, x1 - x0, h)} v={v} line={2.2} hatch={0} seed={4} />
    <InkForm pts={rectPts(x0, y + h, x1 - x0, 10)} v={v - 0.22} line={1.6} seed={5} />
  </g>
);

/** 窗：深色玻璃 + 十字窗棂 + 可选百叶 */
export const Window: React.FC<{ x: number; y: number; w: number; h: number; shutters?: boolean; seed?: number; lit?: boolean }> = ({
  x,
  y,
  w,
  h,
  shutters = true,
  seed = 1,
  lit = false,
}) => (
  <g>
    {shutters ? (
      <>
        <InkForm pts={rectPts(x - w * 0.42, y, w * 0.4, h)} v={0.5} line={2} seed={seed + 1} />
        <InkForm pts={rectPts(x + w * 1.02, y, w * 0.4, h)} v={0.5} line={2} seed={seed + 2} />
      </>
    ) : null}
    <InkForm pts={rectPts(x, y, w, h)} v={lit ? 0.85 : 0.16} line={2.4} seed={seed} />
    <InkStroke pts={[[x + w / 2, y], [x + w / 2, y + h]]} w={3} taper={0} seed={seed + 3} />
    <InkStroke pts={[[x, y + h * 0.45], [x + w, y + h * 0.45]]} w={3} taper={0} seed={seed + 4} />
    <InkForm pts={rectPts(x - 8, y + h, w + 16, 12)} v={0.78} line={1.8} seed={seed + 5} hatch={0} />
  </g>
);

/** 条纹遮阳篷：斜伸出来的条纹篷面 + 扇贝形垂边 */
export const Awning: React.FC<{ x: number; y: number; w: number; drop?: number; stripes?: number; seed?: number }> = ({ x, y, w, drop = 70, stripes = 8, seed = 1 }) => {
  const sw = w / stripes;
  const out = drop * 0.3;
  const els: React.ReactNode[] = [];
  for (let i = 0; i < stripes; i++) {
    const xa = x + i * sw;
    const xb = xa + sw;
    const k = (u: number) => (u - x - w / 2) / (w / 2);
    const pts: Pt[] = [[xa, y], [xb, y], [xb + k(xb) * out, y + drop], [xa + k(xa) * out, y + drop]];
    els.push(<InkForm key={i} pts={pts} v={i % 2 ? 0.88 : 0.32} line={1.8} seed={seed + i} hatch={0} />);
    const ya = y + drop;
    const p0 = xa + k(xa) * out;
    const p1 = xb + k(xb) * out;
    const val: Pt[] = catmull([[p0, ya], [p1, ya], [p1, ya + 14], [(p0 + p1) / 2, ya + 26], [p0, ya + 14]], true, 3);
    els.push(<InkForm key={`v${i}`} pts={val} v={i % 2 ? 0.86 : 0.3} line={1.6} seed={seed + 40 + i} hatch={0} />);
  }
  return <g>{els}</g>;
};

export type HouseProps = {
  x: number;
  /** 墙脚（地面）y */
  ground: number;
  w: number;
  h: number;
  /** 墙灰值 */
  v?: number;
  /** 屋顶：斜顶或平顶 */
  roof?: "gable" | "flat";
  /** 店面：门 + 橱窗 + 招牌字 */
  shop?: string;
  awning?: boolean;
  windows?: number;
  seed?: number;
};

/** 房子 / 店面 */
export const House: React.FC<HouseProps> = ({ x, ground, w, h, v = 0.78, roof = "gable", shop, awning = false, windows = 2, seed = 1 }) => {
  const top = ground - h;
  const els: React.ReactNode[] = [];
  els.push(<InkForm key="wall" pts={rectPts(x, top, w, h)} v={v} line={2.8} seed={seed} shade={10} />);
  if (roof === "gable")
    els.push(<InkForm key="roof" pts={[[x - 24, top + 4], [x + w / 2, top - h * 0.32], [x + w + 24, top + 4]]} v={0.3} line={2.8} seed={seed + 1} />);
  else els.push(<InkForm key="roof" pts={rectPts(x - 14, top - 26, w + 28, 30)} v={0.45} line={2.4} seed={seed + 1} />);
  const ww = Math.min(110, (w / (windows + 1)) * 0.55);
  for (let i = 0; i < windows; i++) {
    const cx = x + (w * (i + 1)) / (windows + 1);
    els.push(<Window key={`w${i}`} x={cx - ww / 2} y={top + h * 0.14} w={ww} h={ww * 1.3} seed={seed + 10 + i} shutters={!shop} />);
  }
  if (shop !== undefined) {
    const sy = top + h * 0.48;
    const sh = Math.max(54, h * 0.12);
    els.push(<InkForm key="sign" pts={rectPts(x + w * 0.08, sy - sh - 10, w * 0.84, sh)} v={0.2} line={2.4} seed={seed + 20} />);
    els.push(
      <text
        key="signT"
        x={x + w / 2}
        y={sy - 10 - sh * 0.28}
        textAnchor="middle"
        fontFamily='"Noto Sans CJK SC", sans-serif'
        fontWeight={900}
        fontSize={sh * 0.56}
        letterSpacing={sh * 0.18}
        fill={grey(0.9)}
      >
        {shop}
      </text>,
    );
    els.push(<InkForm key="door" pts={rectPts(x + w * 0.62, sy + 10, w * 0.22, ground - sy - 10)} v={V[1]} line={2.6} seed={seed + 21} />);
    els.push(<InkForm key="vit" pts={rectPts(x + w * 0.1, sy + 20, w * 0.44, (ground - sy) * 0.62)} v={0.2} line={2.6} seed={seed + 22} cross={0.3} />);
    if (awning) els.push(<Awning key="aw" x={x + w * 0.06} y={sy - 4} w={w * 0.52} seed={seed + 23} />);
  } else {
    els.push(<InkForm key="door" pts={rectPts(x + w * 0.4, ground - h * 0.42, w * 0.2, h * 0.42)} v={V[1]} line={2.6} seed={seed + 21} />);
  }
  return <g>{els}</g>;
};

/** 路灯：x 是灯柱位置，yb 地面，h 高度 */
export const LampPost: React.FC<{ x: number; yb: number; h?: number; arm?: -1 | 1; seed?: number }> = ({ x, yb, h = 520, arm = -1, seed = 1 }) => (
  <g>
    <InkForm pts={rectPts(x - 7, yb - h, 14, h)} v={0.14} line={2} seed={seed} />
    <InkForm pts={rectPts(x - 16, yb - 40, 32, 40)} v={0.14} line={2} seed={seed + 1} />
    <InkStroke pts={[[x, yb - h + 20], [x + arm * 50, yb - h - 10], [x + arm * 90, yb - h + 10]]} w={6} taper={0.05} seed={seed + 2} />
    <InkForm
      pts={[[x + arm * 90 - 24, yb - h + 12], [x + arm * 90 + 24, yb - h + 12], [x + arm * 90 + 16, yb - h + 60], [x + arm * 90 - 16, yb - h + 60]]}
      v={0.85}
      line={2.2}
      seed={seed + 3}
      hatch={0}
    />
  </g>
);

/** 木箱 */
export const Crate: React.FC<{ x: number; y: number; w: number; h: number; v?: number; seed?: number }> = ({ x, y, w, h, v = V[3] - 0.08, seed = 1 }) => (
  <g>
    <InkForm pts={rectPts(x, y, w, h)} v={v} line={2.4} seed={seed} shade={6} />
    <InkStroke pts={[[x, y + h / 3], [x + w, y + h / 3]]} w={1.4} opacity={0.7} seed={seed + 1} />
    <InkStroke pts={[[x, y + (2 * h) / 3], [x + w, y + (2 * h) / 3]]} w={1.4} opacity={0.7} seed={seed + 2} />
    <InkStroke pts={[[x + 4, y + 4], [x + w - 4, y + h - 4]]} w={2} opacity={0.8} seed={seed + 3} />
  </g>
);

/** 圆球（水果、圆面包、球、钟面…）：rot 是滚动角（弧度，= 走过的距离 / 半径），会画两条转动的纹路 */
export const Ball: React.FC<{ x: number; y: number; r: number; v?: number; rot?: number; seed?: number; marks?: boolean }> = ({
  x,
  y,
  r,
  v = 0.55,
  rot = 0,
  seed = 1,
  marks = true,
}) => (
  <g>
    <InkForm pts={ellipsePts(x, y, r, r, 0, 40)} v={v} line={2.4} seed={seed} shade={r * 0.22} grad={0.24} />
    {marks
      ? [-1, 0, 1].map((i) => {
          const a = rot + Math.PI * 0.25;
          const c = Math.cos(a);
          const sn = Math.sin(a);
          const off = i * r * 0.38;
          const len = Math.sqrt(Math.max(0, 1 - (off / (r * 0.8)) ** 2)) * r * 0.62;
          return (
            <InkStroke
              key={i}
              pts={[
                [x - sn * off - c * len, y + c * off - sn * len],
                [x - sn * off + c * len, y + c * off + sn * len],
              ]}
              w={1.8}
              opacity={0.75}
              seed={seed + 3 + i}
            />
          );
        })
      : null}
  </g>
);

/** 树：树干 + 三团树冠 */
export const Tree: React.FC<{ x: number; yb: number; h?: number; v?: number; seed?: number }> = ({ x, yb, h = 420, v = 0.42, seed = 1 }) => {
  const crown: React.ReactNode[] = [];
  const cs: [number, number, number][] = [[-0.22, -0.78, 0.26], [0.2, -0.82, 0.24], [0, -0.98, 0.26]];
  cs.forEach(([dx, dy, rr], i) =>
    crown.push(<InkForm key={i} pts={ellipsePts(x + dx * h, yb + dy * h, rr * h, rr * h * 0.85, 0, 30)} v={v - i * 0.04} line={2.4} seed={seed + i} shade={14} />),
  );
  return (
    <g>
      <InkForm pts={[[x - 16, yb], [x - 9, yb - h * 0.62], [x + 9, yb - h * 0.62], [x + 16, yb]]} v={0.28} line={2.4} seed={seed + 9} cyl={Math.PI / 2} />
      {crown}
    </g>
  );
};

/** 桌子（侧面）：x 左端，y 桌面，w 宽，h 高 */
export const Table: React.FC<{ x: number; y: number; w: number; h?: number; v?: number; seed?: number }> = ({ x, y, w, h = 200, v = 0.5, seed = 1 }) => (
  <g>
    <InkForm pts={rectPts(x + 16, y + 14, 16, h - 14)} v={v - 0.12} line={2} seed={seed + 1} />
    <InkForm pts={rectPts(x + w - 32, y + 14, 16, h - 14)} v={v - 0.12} line={2} seed={seed + 2} />
    <InkForm pts={rectPts(x, y, w, 18)} v={v} line={2.4} seed={seed} />
  </g>
);
