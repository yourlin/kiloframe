// 布景：斜线网格、斜带、地面、列车（单词 = 车厢）、电线杆、远山、轮盘、眼睛、月亮、楼群、飞机。
// 全部是平涂纸片，单位像素（世界坐标，可以放进 Camera）。远景道具用"暗一档的底色"，不要用黑（会读成字母）。
import React from "react";
import { CUT_ANG, DIR, NRM } from "./theme";
import { Piece, useSpy } from "./Stage";
import { arcP, circP, ellP, hash, Poly, rectP, rough, roughC, shift } from "./rough";
import { CutLine, layoutLine, LineLayout } from "./Type";

const band = (ox: number, oy: number, d: [number, number], n: [number, number], L: number, w: number): Poly => [
  [ox - d[0] * L - (n[0] * w) / 2, oy - d[1] * L - (n[1] * w) / 2],
  [ox + d[0] * L - (n[0] * w) / 2, oy + d[1] * L - (n[1] * w) / 2],
  [ox + d[0] * L + (n[0] * w) / 2, oy + d[1] * L + (n[1] * w) / 2],
  [ox - d[0] * L + (n[0] * w) / 2, oy - d[1] * L + (n[1] * w) / 2],
];

export const GRID = { ang2: (-20 * Math.PI) / 180, dA: 170, dB: 150 };
/** 网格 B 族（浅斜线）第 j 条线在 x 处的 y（把字幕排在网格线上用） */
export const gridBY = (j: number, x: number, cx: number, cy: number, dB = GRID.dB) => cy + j * dB + (x - cx) * Math.sin(GRID.ang2);

/**
 * 斜线网格：A 族平行于 30° 切线（间距 dA），B 族 -20° 浅斜线（间距 dB）。
 * prog 0～1：从中心那条切线向两侧长出来（一拍一，约 2.2 拍长完）。
 */
export const DiagonalGrid: React.FC<{ prog?: number; cx: number; cy: number; col?: string; dA?: number; dB?: number; nA?: number; nB?: number; reach?: number }> = ({
  prog = 1, cx, cy, col, dA = GRID.dA, dB = GRID.dB, nA = 12, nB = 6, reach = 2600,
}) => {
  const { inks } = useSpy();
  const c = col ?? inks.ink;
  const out: React.ReactNode[] = [];
  for (let i = -nA; i <= nA; i++) {
    if (Math.abs(i) / nA > prog + 1e-6) continue;
    const ox = cx + NRM[0] * i * dA, oy = cy + NRM[1] * i * dA;
    out.push(<Piece key={"a" + i} poly={rough(band(ox, oy, DIR, NRM, reach, i === 0 ? 8 : 5.5), 900 + i, 0.8, 40)} fill={c} gap={0} shadow={false} />);
  }
  const d2: [number, number] = [Math.cos(GRID.ang2), Math.sin(GRID.ang2)], n2: [number, number] = [-d2[1], d2[0]];
  for (let j = -nB; j <= nB; j++) {
    if (Math.abs(j) / nB > prog * 1.1 + 1e-6) continue;
    out.push(<Piece key={"b" + j} poly={rough(band(cx, cy + j * dB, d2, n2, reach, 5), 950 + j, 0.8, 40)} fill={c} gap={0} shadow={false} />);
  }
  return <g>{out}</g>;
};

/** 一条大斜带（与竖直成 30°）：x = 画面竖直中线 cy 处带子中心的 x，w = 带宽 */
export const Slash: React.FC<{ x: number; cy: number; w: number; col?: string; len?: number; seed?: number }> = ({ x, cy, w, col, len = 1400, seed = 970 }) => {
  const { inks } = useSpy();
  const d: [number, number] = [-Math.sin(CUT_ANG), Math.cos(CUT_ANG)], n: [number, number] = [Math.cos(CUT_ANG), Math.sin(CUT_ANG)];
  return <Piece poly={rough(band(x, cy, d, n, len, w), seed, 2, 20)} fill={col ?? inks.hot} gap={0} shadow={false} />;
};

/** 地面：y 以下整块平涂（x0～x1 世界范围） */
export const Floor: React.FC<{ y: number; col?: string; x0?: number; x1?: number; h?: number; seed?: number }> = ({ y, col, x0 = -400, x1 = 2400, h = 1600, seed = 610 }) => {
  const { inks } = useSpy();
  return <Piece poly={rough(rectP(x0, y, x1 - x0, h), seed, 1.4, 14)} fill={col ?? inks.ink} gap={0} shadow={false} />;
};

// ───────────── 列车：每个单词是一节车厢 ─────────────
export type Car = { w: string; L: LineLayout; x: number; x1: number };
/** 排列车：words 每个一节车厢，车厢之间留 gapW 像素的挂钩空隙 */
export const trainLayout = (words: string[], size: number, gapW = 130) => {
  const cars: Car[] = [];
  let x = 0;
  for (const w of words) {
    const L = layoutLine(w, size, { track: 0.05 });
    cars.push({ w, L, x, x1: x + L.width });
    x += L.width + gapW;
  }
  return { cars, len: x - gapW, top: (b: number) => b - L0(size) };
};
const L0 = (size: number) => size * 0.74;

/**
 * 列车：车厢就是字幕单词（墨黑字站在底盘上，底盘下面车轮）。x = 车头方向的起点（世界坐标），base = 字的基线。
 * scroll 像素：车轮转动用；t 秒：车厢一拍二上下颠 1.5px。loco = 在最后一节后面加火车头。
 */
export const Train: React.FC<{ words: string[]; x: number; base: number; size: number; scroll?: number; t?: number; col?: string; wheelMark?: string; loco?: boolean; gapW?: number }> = ({
  words, x, base, size, scroll = 0, t = 0, col, wheelMark, loco = true, gapW = 130,
}) => {
  const { inks } = useSpy();
  const ink = col ?? inks.ink, mark = wheelMark ?? inks.hot;
  const { cars } = trainLayout(words, size, gapW);
  const bob = (i: number) => (Math.floor(t * 12) % 2) * (i % 2 ? 1 : -1) * 1.5;
  const wheelR = size * 0.05;
  const last = cars[cars.length - 1];
  return (
    <g>
      {cars.map((c, i) => {
        const cx = x + c.x, w = c.L.width, by = base + bob(i);
        const nw = Math.max(2, Math.round(w / 150));
        return (
          <g key={i}>
            <Piece poly={shift(roughC(`chassis${i}${w.toFixed(0)}`, () => rectP(-18, 0, w + 36, size * 0.068), 730 + i, 1.1, 10), cx, by)} fill={ink} />
            {i < cars.length - 1 && <Piece poly={[[cx + w + 18, by + 8], [cx + w + gapW - 18, by + 8], [cx + w + gapW - 18, by + 16], [cx + w + 18, by + 16]]} fill={ink} />}
            {Array.from({ length: nw }).map((_, k) => {
              const wx = cx + 10 + (w - 20) * (k / (nw - 1)), wy = by + size * 0.09;
              return (
                <g key={k}>
                  <Piece poly={circP(wx, wy, wheelR, 20)} fill={ink} gap={2} />
                  <Piece poly={[[-wheelR * 0.74, -2], [wheelR * 0.74, -2], [wheelR * 0.74, 2], [-wheelR * 0.74, 2]]} fill={mark} gap={0} shadow={false} transform={`translate(${wx} ${wy}) rotate(${(-scroll / wheelR) * 57.3})`} />
                </g>
              );
            })}
            <CutLine text={c.w} layout={c.L} x={cx} y={by + 2} size={size} col={ink} seed={50 + i * 9} jit={0.8} />
          </g>
        );
      })}
      {loco && last && (() => {
        const lx = x + last.x1 + 60, by = base + bob(9), k = size / 380;
        return (
          <g>
            <Piece poly={shift(roughC("loco" + k.toFixed(2), () => [[0, -250 * k], [120 * k, -250 * k], [240 * k, -40 * k], [260 * k, 30 * k], [0, 30 * k]], 740, 1.4, 10), lx, by)} fill={ink} />
            <Piece poly={shift(roughC("beam" + k.toFixed(2), () => [[0, 0], [900 * k, -140 * k], [900 * k, 110 * k]], 741, 2, 20), lx + 200 * k, by - 70 * k)} fill={inks.warm} opacity={0.5} gap={0} shadow={false} />
            <Piece poly={circP(lx + 196 * k, by - 70 * k, 18 * k, 18)} fill={inks.warm} gap={3} />
            <Piece poly={[[lx + 40 * k, by - 330 * k], [lx + 80 * k, by - 330 * k], [lx + 78 * k, by - 250 * k], [lx + 42 * k, by - 250 * k]]} fill={ink} gap={2} />
            {[60, 170].map((dx) => (
              <g key={dx}>
                <Piece poly={circP(lx + dx * k, by + 34 * k, 24 * k, 22)} fill={ink} gap={2} />
                <Piece poly={[[-18 * k, -2.5], [18 * k, -2.5], [18 * k, 2.5], [-18 * k, 2.5]]} fill={mark} gap={0} shadow={false} transform={`translate(${lx + dx * k} ${by + 34 * k}) rotate(${(-scroll / (24 * k)) * 57.3})`} />
              </g>
            ))}
          </g>
        );
      })()}
    </g>
  );
};

/** 铁轨：一条纸色细轨 + 暗色枕木（随 scroll 移动），轨下整块墨色地面 */
export const Rails: React.FC<{ y: number; scroll?: number; x0?: number; x1?: number; tie?: string }> = ({ y, scroll = 0, x0 = -400, x1 = 2400, tie }) => {
  const { inks } = useSpy();
  const k0 = Math.floor((x0 + scroll) / 96) - 1, n = Math.ceil((x1 - x0) / 96) + 3;
  return (
    <g>
      <Floor y={y + 6} x0={x0} x1={x1} seed={720} />
      <Piece poly={rough(rectP(x0, y - 2, x1 - x0, 9), 721, 0.8, 14)} fill={inks.paper} gap={0} shadow={false} />
      {Array.from({ length: n }).map((_, j) => {
        const xx = (k0 + j) * 96 - scroll;
        return <Piece key={j} poly={[[xx, y + 16], [xx + 44, y + 16], [xx + 42, y + 24], [xx + 2, y + 24]]} fill={tie ?? inks.hotD} gap={0} shadow={false} />;
      })}
    </g>
  );
};

/** 电线杆 + 下垂的电线（远景，用暗一档的底色），每 spacing 像素一根，随 scroll 后退 */
export const Poles: React.FC<{ top: number; bottom: number; scroll?: number; spacing?: number; col?: string; wire?: string; x0?: number; x1?: number }> = ({
  top, bottom, scroll = 0, spacing = 520, col, wire, x0 = -400, x1 = 2400,
}) => {
  const { inks } = useSpy();
  const c = col ?? inks.hotD, w = wire ?? "rgba(239,228,201,.75)";
  const p0 = Math.floor((x0 + scroll) / spacing) - 1, n = Math.ceil((x1 - x0) / spacing) + 3;
  return (
    <g>
      {Array.from({ length: n }).map((_, j) => {
        const x = (p0 + j) * spacing - scroll, by = top + 33;
        return (
          <g key={j}>
            <Piece poly={shift(roughC("pole" + (bottom - top).toFixed(0), () => [[-6, 0], [6, 0], [8, bottom - top], [-8, bottom - top]], 710, 1, 10), x, top)} fill={c} gap={0} shadow={false} />
            <Piece poly={shift(roughC("bar", () => [[-56, 30], [56, 26], [56, 39], [-56, 43]], 711, 1, 10), x, top)} fill={c} gap={0} shadow={false} />
            <path d={`M${x - 50},${by} Q${x + spacing * 0.4},${by + 47} ${x + spacing - 50},${by} M${x + 50},${by - 3} Q${x + spacing * 0.6},${by + 43} ${x + spacing + 50},${by - 3}`} fill="none" stroke={w} strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </g>
  );
};

/** 远山两层（视差：近层滚得快），颜色用暗一档的底色 */
export const Hills: React.FC<{ y: number; scroll?: number; cols?: [string, string]; x0?: number; x1?: number }> = ({ y, scroll = 0, cols, x0 = -400, x1 = 2400 }) => {
  const { inks } = useSpy();
  const cc = cols ?? [inks.hotD, "#b3301c"];
  return (
    <g>
      {[0, 1].map((k) => {
        const off = -((scroll * (0.08 + k * 0.1)) % 1600) + x0;
        const hill = roughC("hill" + k, () => {
          const p: Poly = [[0, 900]];
          for (let i = 0; i <= 16; i++) p.push([i * 100, k * 70 - Math.abs(Math.sin(i * 1.3 + k)) * (110 - k * 30) - (i % 5 === 2 ? 60 : 0)]);
          p.push([1600, 900]);
          return p;
        }, 700 + k, 2, 16);
        const reps = Math.ceil((x1 - x0) / 1600) + 2;
        return Array.from({ length: reps }).map((_, r) => <Piece key={k + "-" + r} poly={shift(hill, off + (r - 1) * 1600 + 1600, y)} fill={cc[k]} gap={0} shadow={false} />);
      })}
    </g>
  );
};

/** 轮盘（字母 O 的位置、图形匹配的圆）：spin 盘面转角，ball 小球角度，ballR 小球半径比例 */
export const Roulette: React.FC<{ x: number; y: number; r: number; spin?: number; ball?: number; ballR?: number }> = ({ x, y, r, spin = 0, ball = 0, ballR = 0.84 }) => {
  const { inks } = useSpy();
  const n = 18;
  const br = ballR * r;
  return (
    <g>
      <Piece poly={roughC("rouOuter", () => circP(0, 0, 1, 64), 1010, 0.006, 0.08).map(([a, b]) => [x + a * r * 1.08, y + b * r * 1.08])} fill={inks.ink} gap={0} />
      <g transform={`translate(${x} ${y}) rotate(${(spin * 180) / Math.PI})`}>
        {Array.from({ length: n }).map((_, i) => {
          const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
          const p: Poly = [[Math.cos(a0) * r * 0.98, Math.sin(a0) * r * 0.98], ...arcP(0, 0, r * 0.98, a0, a1, 4).slice(1), [Math.cos(a1) * r * 0.62, Math.sin(a1) * r * 0.62], [Math.cos(a0) * r * 0.62, Math.sin(a0) * r * 0.62]];
          return <Piece key={i} poly={p} fill={i === 0 ? inks.warm : i % 2 ? inks.hot : inks.ink} gap={0} shadow={false} />;
        })}
        {Array.from({ length: n }).map((_, i) => {
          const a = (i / n) * Math.PI * 2;
          return <line key={"l" + i} x1={Math.cos(a) * r * 0.62} y1={Math.sin(a) * r * 0.62} x2={Math.cos(a) * r * 0.98} y2={Math.sin(a) * r * 0.98} stroke={inks.paper} strokeWidth={2} />;
        })}
        <Piece poly={circP(0, 0, r * 0.6, 40)} fill={inks.paper} gap={0} shadow={false} />
        <Piece poly={circP(0, 0, r * 0.42, 36)} fill={inks.inkL} gap={0} shadow={false} />
        {[0, 1, 2, 3].map((i) => (
          <Piece key={"s" + i} poly={[[-5, 0], [5, 0], [4, r * 0.5], [-4, r * 0.5]]} fill={inks.warm} gap={0} shadow={false} transform={`rotate(${i * 90})`} />
        ))}
        <Piece poly={circP(0, 0, 14, 14)} fill={inks.warm} gap={0} shadow={false} />
      </g>
      <Piece poly={circP(x + Math.cos(ball) * br, y + Math.sin(ball) * br, 11, 14)} fill={inks.paper} gap={2} gapColor={inks.ink} />
    </g>
  );
};

/** 眼睛大特写（图形匹配：瞳孔 = 轮盘 = 月亮）：x,y 虹膜圆心，r 虹膜半径，pupil 瞳仁半径（像素），lid = 上方帽檐阴影 */
export const Eye: React.FC<{ x: number; y: number; r: number; pupil?: number; iris?: string; lid?: boolean; W?: number }> = ({ x, y, r, pupil, iris, lid = true, W = 1920 }) => {
  const { inks } = useSpy();
  const k = r / 170;
  const eye: Poly = [];
  for (let i = 0; i <= 40; i++) { const u = i / 40, a = u * Math.PI; eye.push([x - 520 * k + u * 1040 * k, y - Math.sin(a) * 250 * k * (1 - 0.15 * Math.cos(a))]); }
  for (let i = 1; i < 40; i++) { const u = 1 - i / 40, a = u * Math.PI; eye.push([x - 520 * k + u * 1040 * k, y + Math.sin(a) * 180 * k]); }
  const outline = rough(eye, 1100, 2, 16);
  const id = "eyeclip" + Math.round(x) + "_" + Math.round(y);
  const col = iris ?? inks.hot;
  return (
    <g>
      <defs>
        <clipPath id={id}>
          <path d={"M" + outline.map((p) => p.join(",")).join("L") + "Z"} />
        </clipPath>
      </defs>
      <Piece poly={outline} fill={inks.paper} gap={0} shadow={false} />
      <g clipPath={`url(#${id})`}>
        <Piece poly={circP(x, y, r, 50)} fill={col} gap={0} shadow={false} />
        {Array.from({ length: 9 }).map((_, j) => {
          const i = j * 2, a0 = (i / 18) * Math.PI * 2, a1 = ((i + 1) / 18) * Math.PI * 2;
          return <Piece key={j} poly={[[x + Math.cos(a0) * r * 0.55, y + Math.sin(a0) * r * 0.55], ...arcP(x, y, r * 0.96, a0, a1, 4), [x + Math.cos(a1) * r * 0.55, y + Math.sin(a1) * r * 0.55]]} fill={inks.hotD} opacity={0.75} gap={0} shadow={false} />;
        })}
        <Piece poly={circP(x, y, pupil ?? r * 0.2, 30)} fill={inks.ink} gap={0} shadow={false} />
        <Piece poly={ellP(x - r * 0.35, y - r * 0.4, 22 * k, 14 * k, 16, -0.5)} fill="rgba(239,228,201,.9)" gap={0} shadow={false} />
      </g>
      {lid && <Piece poly={rough([[-40, -40], [W + 40, -40], [W + 40, y - 320 * k], [-40, y - 240 * k]], 1101, 2, 20)} fill={inks.ink} gap={0} />}
    </g>
  );
};

/** 巨大的圆（月亮、太阳、聚光）：英雄时刻的剪影背景 */
export const Moon: React.FC<{ x: number; y: number; r: number; col?: string }> = ({ x, y, r, col }) => {
  const { inks } = useSpy();
  return <Piece poly={roughC("moon", () => circP(0, 0, 1, 90), 1200, 0.004, 0.06).map(([a, b]) => [x + a * r, y + b * r])} fill={col ?? inks.paper} gap={0} shadow={false} />;
};

/** 远处楼群剪影（暗墨纸），base = 楼底，h0～h0+hv 楼高 */
export const Skyline: React.FC<{ base: number; h0?: number; hv?: number; col?: string; x0?: number; x1?: number; seed?: number; offset?: number }> = ({
  base, h0 = 280, hv = 260, col, x0 = -400, x1 = 2400, seed = 1, offset = 0,
}) => {
  const { inks } = useSpy();
  const p: Poly = [[x0, base + 40]];
  let x = x0 - (offset % 220), i = Math.floor(offset / 220) * 7;
  while (x < x1 + 220) {
    const hgt = base - h0 - hash(i * 3.3 + seed) * hv;
    p.push([x, hgt]);
    x += 80 + hash(i * 7.1 + seed) * 140;
    p.push([x, hgt]);
    i++;
  }
  p.push([x, base + 40]);
  return <Piece poly={rough(p, 1201 + seed, 1.4, 14)} fill={col ?? inks.inkL} gap={0} shadow={false} />;
};

/** 楼房 / 屋顶：一块纸，窗户用暖色小方块（hash 决定亮不亮） */
export const Building: React.FC<{ x: number; top: number; w: number; h?: number; col?: string; win?: string; seed?: number }> = ({ x, top, w, h = 900, col, win, seed = 1 }) => {
  const { inks } = useSpy();
  return (
    <g>
      <Piece poly={shift(roughC(`bld${seed}${w.toFixed(0)}`, () => rectP(0, 0, w, h), 1210 + seed, 1.4, 12), x, top)} fill={col ?? inks.hot} gap={3} />
      {Array.from({ length: 6 }).map((_, k) => {
        if (hash(seed * 13 + k) < 0.45) return null;
        const wx = x + 30 + (k % 3) * ((w - 100) / 2), wy = top + 50 + Math.floor(k / 3) * 110;
        return <Piece key={k} poly={rectP(wx, wy, 40, 60)} fill={win ?? inks.warm} gap={0} shadow={false} />;
      })}
    </g>
  );
};

/** 剪纸客机（侧面，机头朝 +x）：x,y 机身中心，s 缩放，rot 弧度 */
export const Plane: React.FC<{ x: number; y: number; s?: number; rot?: number; col?: string; win?: string }> = ({ x, y, s = 1, rot = 0, col, win }) => {
  const { inks } = useSpy();
  const c = col ?? inks.hot;
  return (
    <g transform={`translate(${x} ${y}) rotate(${(rot * 180) / Math.PI}) scale(${s})`}>
      <Piece poly={roughC("plane", () => [[-120, -8], [60, -12], [96, -4], [104, 2], [60, 10], [-110, 10], [-128, 2]], 601, 1, 8)} fill={c} />
      <Piece poly={roughC("planeW", () => [[-10, 0], [22, 0], [-40, 58], [-62, 58]], 602, 1, 8)} fill={c} />
      <Piece poly={roughC("planeT", () => [[-104, -4], [-86, -4], [-118, -40], [-132, -40]], 603, 1, 8)} fill={c} />
      {Array.from({ length: 6 }).map((_, i) => (
        <Piece key={i} poly={rectP(-60 + i * 18, -4, 8, 5)} fill={win ?? inks.warm} gap={0} shadow={false} />
      ))}
    </g>
  );
};

/** 一块纸剪的光束（半透明平涂，不是辉光）：从 (x,y) 张开到 len 远 */
export const Beam: React.FC<{ x: number; y: number; len: number; spread: number; rot?: number; col?: string; opacity?: number }> = ({ x, y, len, spread, rot = 0, col, opacity = 0.5 }) => {
  const { inks } = useSpy();
  return <Piece poly={rough([[0, 0], [len, -spread / 2], [len, spread / 2]], 741, 2, 20)} fill={col ?? inks.warm} opacity={opacity} gap={0} shadow={false} transform={`translate(${x} ${y}) rotate(${(rot * 180) / Math.PI})`} />;
};

/**
 * 整套列车场景（世界坐标）：远山 + 电线杆 + 铁轨地面 + 单词车厢。底色用热色（红底）时最像原片。
 * base = 字的基线；rail = base + size×0.13。scroll 像素 = 背景后退的距离（随剧情时间增长，定格时一起停）。
 */
export const TrainSet: React.FC<{ words: string[]; size: number; base: number; scroll: number; t: number; x0?: number; x1?: number; gapW?: number }> = ({ words, size, base, scroll, t, x0 = -2000, x1 = 6000, gapW = 130 }) => {
  const rail = base + size * 0.13;
  return (
    <g>
      <Hills y={base - size * 0.45} scroll={scroll} x0={x0} x1={x1} />
      <Poles top={base - size * 1.5} bottom={rail + 10} scroll={scroll} x0={x0} x1={x1} />
      <Rails y={rail} scroll={scroll} x0={x0} x1={x1} />
      <Train words={words} x={0} base={base} size={size} scroll={scroll} t={t} gapW={gapW} />
    </g>
  );
};

/** 车轮大特写（图形匹配的第一个圆）：墨黑轮 + 热色辐条 + 暖色轮毂 + 连杆，spin 弧度（一拍二取整后再传） */
export const Wheel: React.FC<{ x: number; y: number; r: number; spin?: number }> = ({ x, y, r, spin = 0 }) => {
  const { inks } = useSpy();
  const px = x + Math.cos(spin) * r * 0.6, py = y + Math.sin(spin) * r * 0.6;
  return (
    <g>
      <Piece poly={roughC("bigWheel", () => circP(0, 0, 1, 60), 752, 0.01, 0.07).map(([a, b]) => [x + a * r, y + b * r])} fill={inks.ink} />
      <g transform={`translate(${x} ${y}) rotate(${(spin * 180) / Math.PI})`}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Piece key={i} poly={[[-6, 26], [6, 26], [5, r - 22], [-5, r - 22]]} fill={inks.hot} gap={0} shadow={false} transform={`rotate(${i * 60})`} />
        ))}
        <Piece poly={circP(0, 0, 26, 20)} fill={inks.warm} gap={0} shadow={false} />
      </g>
      <Piece poly={rough([[px - 8, py - 10], [px + 1400, py - 14], [px + 1400, py + 14], [px - 8, py + 10]], 753, 1, 14)} fill={inks.ink} gap={3} />
    </g>
  );
};
