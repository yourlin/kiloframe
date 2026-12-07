// 装饰艺术组件库 · 母题：放射线、阶梯拱、扇形、鱼鳞纹、人字纹、四角星、速度线、光晕、光束、暗角、任意形状。
import React from "react";
import { useVideoConfig } from "remotion";
import { C, TAU, clamp, lerp, mix, rgba, mulberry, hash } from "./theme";
import { Pt, toD, arcPts, stepArchPts, bbox } from "./geom";
import { GLine, GoldGradient, Airbrush, useUid } from "./Gold";

export type SunburstProps = {
  cx: number;
  cy: number;
  rays?: number;
  r0?: number;
  r1?: number;
  /** 整体转角（弧度） */
  rot?: number;
  /** lines = 金色细射线（长短相间、尖头） | wedges = 明暗相间的楔形 | both */
  mode?: "lines" | "wedges" | "both";
  w?: number;
  alpha?: number;
  /** 0→1 射线从中心长出 */
  part?: number;
  a0?: number;
  a1?: number;
  /** 亮楔形的颜色 */
  colorA?: string;
  sheen?: number;
  glow?: number;
};

/** 放射线：背景、光环、拱心。短射线长度 = 长射线 0.72 */
export const Sunburst: React.FC<SunburstProps> = ({
  cx, cy, rays = 48, r0 = 0, r1 = 2400, rot = 0, mode = "lines", w = 1.6, alpha = 1, part = 1, a0 = 0, a1 = TAU, colorA = "rgba(201,162,75,.10)", sheen = 0.4, glow = 0,
}) => {
  const id = useUid("sb");
  if (alpha <= 0 || part <= 0) return null;
  const full = Math.abs(a1 - a0 - TAU) < 1e-6,
    n = rays,
    step = (a1 - a0) / (full ? n : n - 1 || 1);
  const rr = lerp(r0, r1, clamp(part));
  let wedges = "";
  if (mode !== "lines") {
    for (let i = 0; i < n; i += 2) {
      const a = a0 + rot + i * step,
        b = a + step;
      wedges += toD(
        [
          [cx + Math.cos(a) * r0, cy + Math.sin(a) * r0],
          [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr],
          [cx + Math.cos(b) * rr, cy + Math.sin(b) * rr],
          [cx + Math.cos(b) * r0, cy + Math.sin(b) * r0],
        ],
        true,
      );
    }
  }
  let lines = "";
  if (mode !== "wedges") {
    for (let i = 0; i < n; i++) {
      const a = a0 + rot + i * step;
      const long = i % 2 === 0;
      const re = long ? rr : lerp(r0, rr, 0.72);
      const pa = w * (long ? 1 : 0.6) * 0.5 * 1.8,
        nx = -Math.sin(a),
        ny = Math.cos(a);
      lines += toD(
        [
          [cx + Math.cos(a) * r0, cy + Math.sin(a) * r0],
          [cx + Math.cos(a) * re + nx * pa, cy + Math.sin(a) * re + ny * pa],
          [cx + Math.cos(a) * re - nx * pa, cy + Math.sin(a) * re - ny * pa],
        ],
        true,
      );
    }
  }
  return (
    <g opacity={alpha}>
      <defs>
        <GoldGradient id={id} box={[cx - r1, cy - r1, cx + r1, cy + r1]} sheen={sheen} />
      </defs>
      {wedges && <path d={wedges} fill={colorA} />}
      {lines && glow > 0 && <path d={lines} fill={rgba("#ffcd6e", 0.6 * glow)} style={{ filter: `blur(${5 * glow}px)` }} />}
      {lines && <path d={lines} fill={`url(#${id})`} />}
    </g>
  );
};

export type ArchFrameProps = {
  cx: number;
  /** 底边 y */
  base: number;
  w: number;
  h: number;
  rings?: number;
  gap?: number;
  steps?: number;
  crown?: "round" | "point" | "flat";
  part?: number;
  /** 拱洞里的填色 */
  fill?: string | null;
  /** 拱心放射线 */
  burst?: boolean;
  glow?: number;
  sheen?: number;
  lw?: number;
};

/** 阶梯拱门框：几层嵌套的退台拱 + 拱心半圆放射线。外圈线宽 lw×1.3，内圈 lw×0.8 */
export const ArchFrame: React.FC<ArchFrameProps> = ({
  cx, base, w, h, rings = 3, gap = 14, steps = 3, crown = "round", part = 1, fill = null, burst = true, glow = 0, sheen = 0.4, lw = 2.4,
}) => {
  const id = useUid("af");
  const inner = stepArchPts(cx, base, w - rings * gap * 2, h - rings * gap, { steps, crown });
  const top = Math.min(...inner.map((p) => p[1]));
  return (
    <g>
      <defs>
        <clipPath id={id}>
          <path d={toD(inner, true)} />
        </clipPath>
      </defs>
      {fill && <path d={toD(inner, true)} fill={fill} />}
      {burst && (
        <g clipPath={`url(#${id})`}>
          <Sunburst cx={cx} cy={base} rays={36} r1={(base - top) * 1.2 * part} a0={Math.PI} a1={TAU} w={1.4} alpha={0.45 * part} sheen={sheen} />
        </g>
      )}
      {Array.from({ length: rings + 1 }, (_, i) => (
        <GLine key={i} pts={stepArchPts(cx, base, w - i * gap * 2, h - i * gap, { steps, crown })} w={i === 0 ? lw * 1.3 : lw * 0.8} part={part} glow={i === 0 ? glow : 0} sheen={sheen + i * 0.05} />
      ))}
    </g>
  );
};

/** 拱洞的内轮廓（拿去当裁切窗口） */
export const archOpening = (cx: number, base: number, w: number, h: number, rings = 3, gap = 14, steps = 3, crown: "round" | "point" | "flat" = "round") =>
  stepArchPts(cx, base, w - rings * gap * 2, h - rings * gap, { steps, crown });

export type FanProps = {
  cx: number;
  cy: number;
  r: number;
  a0?: number;
  a1?: number;
  ribs?: number;
  /** 0→1 打开 */
  open?: number;
  fill?: string;
  line?: boolean;
  rot?: number;
  ring?: number;
};

/** 扇形（扇贝）：径向渐变扇面 + 金扇骨 + 内外弧。默认上半圆 */
export const Fan: React.FC<FanProps> = ({ cx, cy, r, a0 = Math.PI, a1 = TAU, ribs = 9, open = 1, fill = C.gold1, line = true, rot = 0, ring = 0.32 }) => {
  const id = useUid("fn");
  if (open <= 0 || r <= 0) return null;
  const mid = (a0 + a1) / 2,
    hh = ((a1 - a0) / 2) * open,
    A0 = mid - hh + rot,
    A1 = mid + hh + rot;
  const face: Pt[] = [[cx, cy], ...arcPts(cx, cy, r, A0, A1, 40)];
  return (
    <g>
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={r}>
          <stop offset={0} stopColor={mix(fill, "#000000", 0.5)} />
          <stop offset={0.6} stopColor={fill} />
          <stop offset={1} stopColor={mix(fill, "#ffffff", 0.35)} />
        </radialGradient>
      </defs>
      <path d={toD(face, true)} fill={`url(#${id})`} />
      {line && (
        <>
          {Array.from({ length: ribs + 1 }, (_, i) => {
            const a = lerp(A0, A1, i / ribs);
            return <GLine key={i} pts={[[cx + Math.cos(a) * r * ring, cy + Math.sin(a) * r * ring], [cx + Math.cos(a) * r, cy + Math.sin(a) * r]]} w={1.2} />;
          })}
          <GLine pts={arcPts(cx, cy, r, A0, A1, 40)} w={2} />
          <GLine pts={arcPts(cx, cy, r * ring, A0, A1, 20)} w={1.4} />
        </>
      )}
    </g>
  );
};

/** 鱼鳞纹：下半圆一行压一行（后一行盖住前一行）+ 内弧，避免读成砖墙 */
export const FishScale: React.FC<{ x: number; y: number; w: number; h: number; r: number; stroke?: string; fillA?: string; fillB?: string | null; lw?: number }> = ({
  x, y, w, h, r, stroke = "rgba(201,162,75,.7)", fillA = "#0e0c09", fillB = null, lw = 1.3,
}) => {
  const id = useUid("fs");
  const dy = r * 0.62;
  const cells: React.ReactNode[] = [];
  let row = 0;
  for (let yy = y - r; yy < y + h + r; yy += dy, row++) {
    const off = (row % 2) * r;
    for (let xx = x - 2 * r + off; xx < x + w + 2 * r; xx += 2 * r) {
      const k = (row * 7 + Math.round((xx - x) / r) * 3) % 5;
      const half = `M${xx - r} ${yy}A${r} ${r} 0 0 0 ${xx + r} ${yy}Z`;
      const a0 = Math.PI * 0.15,
        a1 = Math.PI * 0.85,
        ri = r * 0.62;
      const inner = `M${xx + Math.cos(a0) * ri} ${yy + Math.sin(a0) * ri}A${ri} ${ri} 0 0 1 ${xx + Math.cos(a1) * ri} ${yy + Math.sin(a1) * ri}`;
      cells.push(
        <g key={`${row}-${xx.toFixed(1)}`}>
          <path d={half} fill={fillB && k === 0 ? fillB : fillA} />
          <path d={`M${xx + r} ${yy}A${r} ${r} 0 0 1 ${xx - r} ${yy}`} fill="none" stroke={stroke} strokeWidth={lw} />
          <path d={inner} fill="none" stroke={stroke} strokeWidth={lw * 0.6} />
        </g>,
      );
    }
  }
  return (
    <g>
      <defs>
        <clipPath id={id}>
          <rect x={x} y={y} width={w} height={h} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>{cells}</g>
    </g>
  );
};

/** 人字纹带（V 形折线，向下），rows 行，行距 gap */
export const Chevrons: React.FC<{ x0: number; x1: number; y: number; n?: number; h?: number; w?: number; rows?: number; gap?: number; color?: string | null; part?: number }> = ({
  x0, x1, y, n = 8, h = 20, w = 1.6, rows = 3, gap = 8, color = null, part = 1,
}) => {
  const step = (x1 - x0) / n;
  return (
    <g>
      {Array.from({ length: rows }, (_, r) => {
        const pts: Pt[] = [];
        for (let i = 0; i <= n; i++) pts.push([x0 + i * step, y + r * gap + (i % 2 ? h : 0)]);
        return <GLine key={r} pts={pts} w={w} color={color} part={part} />;
      })}
    </g>
  );
};

/** 四角星闪光（盖茨比式）：落在金器边角，一闪 0.3～0.5 秒 */
export const Sparkle: React.FC<{ x: number; y: number; r: number; rot?: number; alpha?: number; color?: string; glow?: boolean }> = ({
  x, y, r, rot = 0, alpha = 1, color = C.goldHi, glow = true,
}) => {
  const id = useUid("sp");
  if (r <= 0 || alpha <= 0) return null;
  const k = r * 0.16;
  const d = `M0 ${-r}Q${k} ${-k} ${r} 0Q${k} ${k} 0 ${r}Q${-k} ${k} ${-r} 0Q${-k} ${-k} 0 ${-r}Z`;
  return (
    <g opacity={alpha} transform={`translate(${x} ${y}) rotate(${(rot * 180) / Math.PI})`}>
      {glow && (
        <>
          <defs>
            <radialGradient id={id}>
              <stop offset={0} stopColor={rgba(color, 0.55)} />
              <stop offset={1} stopColor={rgba(color, 0)} />
            </radialGradient>
          </defs>
          <circle r={r * 1.2} fill={`url(#${id})`} />
        </>
      )}
      <path d={d} fill={color} />
    </g>
  );
};

/** 卡桑德尔速度线：从移动点向 ang 方向拖出的尖细金线 */
export const SpeedLines: React.FC<{ x: number; y: number; ang: number; n?: number; len?: number; spread?: number; w?: number; color?: string | null; alpha?: number; seed?: number }> = ({
  x, y, ang, n = 5, len = 260, spread = 40, w = 2.2, color = null, alpha = 1, seed = 1,
}) => {
  const id = useUid("sl");
  const ux = Math.cos(ang),
    uy = Math.sin(ang),
    nx = -uy,
    ny = ux;
  const R = mulberry(seed);
  const c = color ?? C.gold2;
  const items = Array.from({ length: n }, (_, i) => {
    const o = ((i - (n - 1) / 2) / Math.max(1, (n - 1) / 2)) * spread * 0.5,
      L = len * (0.55 + 0.45 * R()),
      st = R() * len * 0.15;
    const sx = x - ux * st + nx * o,
      sy = y - uy * st + ny * o;
    return { sx, sy, L };
  });
  return (
    <g opacity={alpha}>
      <defs>
        {items.map((it, i) => (
          <linearGradient key={i} id={id + i} gradientUnits="userSpaceOnUse" x1={it.sx} y1={it.sy} x2={it.sx - ux * it.L} y2={it.sy - uy * it.L}>
            <stop offset={0} stopColor={c} stopOpacity={1} />
            <stop offset={1} stopColor={c} stopOpacity={0} />
          </linearGradient>
        ))}
      </defs>
      {items.map((it, i) => (
        <path
          key={i}
          d={toD([[it.sx + nx * w * 0.5, it.sy + ny * w * 0.5], [it.sx - ux * it.L, it.sy - uy * it.L], [it.sx - nx * w * 0.5, it.sy - ny * w * 0.5]], true)}
          fill={`url(#${id + i})`}
        />
      ))}
    </g>
  );
};

/** 柔和光池（喷枪光晕）：中心 a，40% 处 a×0.35，边缘 0。sy 压扁成椭圆 */
export const Glow: React.FC<{ x: number; y: number; r: number; color?: string; a?: number; sy?: number }> = ({ x, y, r, color = "#ffc86a", a = 0.5, sy = 1 }) => {
  const id = useUid("gw");
  if (a <= 0 || r <= 0) return null;
  return (
    <g transform={`translate(${x} ${y}) scale(1 ${sy})`}>
      <defs>
        <radialGradient id={id}>
          <stop offset={0} stopColor={rgba(color, a)} />
          <stop offset={0.4} stopColor={rgba(color, a * 0.35)} />
          <stop offset={1} stopColor={rgba(color, 0)} />
        </radialGradient>
      </defs>
      <circle r={r} fill={`url(#${id})`} />
    </g>
  );
};

/** 探照灯光束（喷枪锥形）：从 (x,y) 向 ang 方向伸 len，末端宽 wid */
export const Beam: React.FC<{ x: number; y: number; ang: number; len: number; wid: number; a?: number; color?: string }> = ({ x, y, ang, len, wid, a = 0.22, color = "#f6ecd0" }) => {
  const id = useUid("bm");
  return (
    <g transform={`translate(${x} ${y}) rotate(${(ang * 180) / Math.PI})`}>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={len} y2={0}>
          <stop offset={0} stopColor={rgba(color, a)} />
          <stop offset={1} stopColor={rgba(color, 0)} />
        </linearGradient>
      </defs>
      <path d={toD([[0, -wid * 0.06], [len, -wid / 2], [len, wid / 2], [0, wid * 0.06]], true)} fill={`url(#${id})`} />
    </g>
  );
};

/** 暗角：画面中心 0.35H 以内不压，0.95H 处压到 a */
export const Vignette: React.FC<{ a?: number }> = ({ a = 0.55 }) => {
  const { width: W, height: H } = useVideoConfig();
  const id = useUid("vg");
  return (
    <g>
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={W / 2} cy={H / 2} r={H * 0.95}>
          <stop offset={0.368} stopColor="rgba(0,0,0,0)" />
          <stop offset={1} stopColor={`rgba(0,0,0,${a})`} />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id})`} />
    </g>
  );
};

/** 漆面底：上暖黑 → 下最深黑 + 暗角。night=true 时换成夜空（顶部夜蓝 → 地平线祖母绿，horizon 是地平线占画面高度的比例） */
export const DecoGround: React.FC<{ top?: string; bot?: string; vig?: number; night?: boolean; horizon?: number }> = ({ top = C.black, bot = C.ink, vig = 0.55, night = false, horizon = 0.9 }) => {
  const { width: W, height: H } = useVideoConfig();
  const id = useUid("gd");
  return (
    <g>
      <defs>
        <linearGradient id={id} x1={0} y1={0} x2={0} y2={1}>
          {night ? (
            <>
              <stop offset={0} stopColor="#05070c" />
              <stop offset={horizon * 0.6} stopColor={C.night} />
              <stop offset={horizon} stopColor={C.horizon} />
              <stop offset={Math.min(1, horizon + 0.005)} stopColor={C.ink} />
              <stop offset={1} stopColor={C.ink} />
            </>
          ) : (
            <>
              <stop offset={0} stopColor={top} />
              <stop offset={1} stopColor={bot} />
            </>
          )}
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id})`} />
      {vig > 0 && <Vignette a={vig} />}
    </g>
  );
};

export type GoldShapeProps = {
  pts: Pt[];
  /** 唯一的颜色：这个形状保留自己的颜色（喷枪填色 + 同色刻线），其余照旧是金 */
  color?: string | null;
  gold?: boolean;
  closed?: boolean;
  /** 0..1 放射光环 + 光晕 */
  halo?: number;
  /** 速度线拖尾 */
  trail?: { x?: number; y?: number; ang?: number; len?: number; n?: number; spread?: number; w?: number; seed?: number } | null;
  /** 闪光个数 */
  glints?: number;
  lw?: number;
  dir?: number;
  part?: number;
  sheen?: number;
};

/** 任意形状的装饰艺术画法：喷枪金（或 color）填色 + 金线描边，可加放射光环、速度线拖尾、闪光 */
export const GoldShape: React.FC<GoldShapeProps> = ({ pts, color = null, gold = true, closed = true, halo = 0, trail = null, glints = 0, lw = 2.6, dir = -2.3, part = 1, sheen = 0.4 }) => {
  const id = useUid("gs");
  const [x0, y0, x1, y1] = bbox(pts);
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    R = Math.max(x1 - x0, y1 - y0) / 2;
  return (
    <g>
      {halo > 0 && (
        <>
          <Sunburst cx={cx} cy={cy} rays={32} r0={R * 1.1} r1={R * (1.1 + 1.6 * halo)} w={2} alpha={0.8} />
          <Glow x={cx} y={cy} r={R * 2.4} color={color ?? "#ffcf7a"} a={0.35 * halo} />
        </>
      )}
      {trail && (
        <SpeedLines
          x={trail.x ?? cx}
          y={trail.y ?? cy}
          ang={trail.ang ?? Math.PI}
          n={trail.n ?? 5}
          len={trail.len ?? R * 5}
          spread={trail.spread ?? R * 1.2}
          w={trail.w ?? R * 0.22}
          color={color ?? C.gold2}
          seed={trail.seed ?? 3}
        />
      )}
      {closed && part >= 1 && (color ? (
        <Airbrush pts={pts} base={color} dir={dir} box={[x0, y0, x1, y1]} />
      ) : (
        <>
          <defs>
            <GoldGradient id={id} box={[x0, y0, x1, y1]} sheen={sheen} />
          </defs>
          <path d={toD(pts, true)} fill={`url(#${id})`} />
        </>
      ))}
      {gold && <GLine pts={pts} w={lw} closed={closed} part={part} bb={[x0 - R, y0 - R, x1 + R, y1 + R]} sheen={sheen} />}
      {Array.from({ length: glints }, (_, i) => (
        <Sparkle key={i} x={lerp(x0, x1, hash(i * 3.1 + 1))} y={lerp(y0, y1, hash(i * 7.7 + 2))} r={R * 0.25} alpha={0.9} />
      ))}
    </g>
  );
};
