// 屏幕媒介：琥珀磷光终端、像素。终端 = 字符格（16×32 设计像素一格）+ 辉光 + 3px 扫描线 + 暗角；
// 像素 = 240×135（竖屏 135×240）的低分辨率画布放大 8 倍，形状只用整数格，自动 1px 墨描边。
import React, { useId } from "react";
import { MEDIA } from "./theme";
import { Box, Layer, useDesign } from "./Shot";

const uid = (s: string) => "m" + s.replace(/[^a-zA-Z0-9_-]/g, "");
const CRT = MEDIA.crt;

// ───────────────────────── 终端 ─────────────────────────
export const CW = 16, CH = 32;
/** 琥珀终端屏：children 用 TermText / AsciiArt / 任意 SVG（用 CRT.amber / CRT.hot / CRT.dim 画） */
export const Terminal: React.FC<{ children?: React.ReactNode; on?: number; glow?: number; flicker?: number }> = ({ children, on = 1, glow = 1, flicker = 0 }) => {
  const { W, H } = useDesign();
  const id = uid(useId());
  return (
    <Box style={{ background: CRT.bg }}>
      <Layer>
        <defs>
          <filter id={id + "g"} x={0} y={0} width={W} height={H} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation={18} result="b2" />
            <feGaussianBlur in="SourceGraphic" stdDeviation={5} result="b1" />
            <feComponentTransfer in="b2" result="b2s"><feFuncA type="linear" slope={0.9 * glow} /></feComponentTransfer>
            <feComponentTransfer in="b1" result="b1s"><feFuncA type="linear" slope={1.2 * glow} /></feComponentTransfer>
            <feComponentTransfer in="SourceGraphic" result="hot"><feFuncR type="linear" slope={1.1} /><feFuncG type="linear" slope={1.12} intercept={0.04} /><feFuncB type="linear" slope={1.1} intercept={0.03} /></feComponentTransfer>
            <feMerge><feMergeNode in="b2s" /><feMergeNode in="b1s" /><feMergeNode in="hot" /></feMerge>
          </filter>
          <pattern id={id + "s"} width={3} height={3} patternUnits="userSpaceOnUse"><rect width={3} height={1.2} y={1.8} fill="rgba(0,0,0,.42)" /></pattern>
          <radialGradient id={id + "v"} cx="50%" cy="50%" r="70%"><stop offset={0.5} stopColor="rgba(0,0,0,0)" /><stop offset={1} stopColor="rgba(0,0,0,.75)" /></radialGradient>
        </defs>
        <rect width={W} height={H} fill="rgb(9,6,4)" />
        <g filter={`url(#${id}g)`} opacity={on * (1 - flicker * 0.15)}>{children}</g>
        <rect width={W} height={H} fill={`url(#${id}s)`} />
        <rect width={W} height={H} fill={`url(#${id}v)`} />
        <rect x={8} y={8} width={W - 16} height={H - 16} rx={48} fill="none" stroke="rgba(0,0,0,.9)" strokeWidth={24} />
      </Layer>
    </Box>
  );
};

/** 字符占几格：中文、全角符号占 2 格 */
export const cellsOf = (c: string) => (/[　-鿿＀-￯]/.test(c) ? 2 : 1);
/** 终端文字：按字符格排（等宽，中文占 2 格）。col,row = 格坐标；inv = 反白（主角的点缀就用反白字）；cursor = 末尾闪烁光标 */
export const TermText: React.FC<{ text: string; col: number; row: number; size?: number; inv?: boolean; col2?: string; cursor?: boolean; t?: number; weight?: number }> = ({ text, col, row, size = 1, inv, col2 = CRT.text, cursor, t = 0, weight = 500 }) => {
  const cw = CW * size, ch = CH * size;
  const chars = Array.from(text);
  const xs: number[] = [];
  let c = 0;
  for (const k of chars) { const n = cellsOf(k); xs.push(col * CW + c * cw + (n * cw) / 2); c += n; }
  const y = row * CH + ch * 0.78;
  const cur = cursor && Math.floor(t * 2) % 2 === 0;
  return (
    <g>
      {inv && <rect x={col * CW - 4} y={row * CH} width={c * cw + 8} height={ch} fill={col2} />}
      {chars.map((k, i) => (k === " " ? null : <text key={i} x={xs[i]} y={y} fontFamily='"Noto Sans CJK SC"' fontWeight={weight} fontSize={ch * 0.82} textAnchor="middle" fill={inv ? CRT.bg : col2}>{k}</text>))}
      {cur && <rect x={col * CW + c * cw + 2} y={row * CH + 4} width={cw * 0.8} height={ch - 8} fill={col2} />}
    </g>
  );
};

/** 手写的字符画（每行一个字符串）。“@” 自动反白：主角的天线球就写成 @ */
export const AsciiArt: React.FC<{ lines: string[]; col: number; row: number; size?: number; color?: string; invChar?: string }> = ({ lines, col, row, size = 1, color = CRT.text, invChar = "@" }) => (
  <g>
    {lines.map((ln, r) => {
      const parts: React.ReactNode[] = [];
      Array.from(ln).forEach((c, i) => {
        if (c === invChar) parts.push(<TermText key={i} text={c} col={col + i * size} row={row + r * size} size={size} inv col2={CRT.hot} />);
      });
      const plain = Array.from(ln).map((c) => (c === invChar ? " " : c)).join("");
      return <g key={r}><TermText text={plain} col={col} row={row + r * size} size={size} col2={color} />{parts}</g>;
    })}
  </g>
);

/** 终端版主角（手写字符画，不要用亮度阶自动转换）：圆头盔、反白 @ 天线球、05 */
export const TERM_HERO = {
  idle: [
    "      @      ",
    "      |      ",
    "   .-'''-.   ",
    "  /(o) (o)\\  ",
    " |   \\_/   | ",
    "  \\_______/  ",
    "  /|[05] |\\  ",
    " / |_____| \\ ",
    "   _/   \\_   ",
  ],
  happy: [
    "    \\ @ /    ",
    "      |      ",
    "   .-'''-.   ",
    "  /(^) (^)\\  ",
    " |   \\_/   | ",
    "  \\_______/  ",
    " \\ |[05] | / ",
    "   |_____|   ",
    "   _/   \\_   ",
  ],
  oh: [
    "      @      ",
    "      |      ",
    "   .-'''-.   ",
    "  /(O) (O)\\  ",
    " |    o    | ",
    "  \\_______/  ",
    "  /|[05] |\\  ",
    " / |_____| \\ ",
    "   _/   \\_   ",
  ],
};

// ───────────────────────── 像素 ─────────────────────────
/** 像素屏：横屏 240×135、竖屏 135×240 的低分辨率坐标系（1 格 = 8 设计像素）。children 只用整数坐标的 rect / Sprite / PixelText */
export const PixelScreen: React.FC<{ children?: React.ReactNode; bg?: string }> = ({ children, bg = MEDIA.pixel[0] }) => {
  const { W, H } = useDesign();
  const w = Math.round(W / 8), h = Math.round(H / 8);
  return (
    <Box style={{ background: bg }}>
      <svg width={W} height={H} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" style={{ position: "absolute", left: 0, top: 0 }}>{children}</svg>
    </Box>
  );
};
export const usePixelSize = () => { const { W, H } = useDesign(); return { w: Math.round(W / 8), h: Math.round(H / 8) }; };

/** 像素格 */
export const Px: React.FC<{ x: number; y: number; w?: number; h?: number; c: number | string }> = ({ x, y, w = 1, h = 1, c }) => (
  <rect x={Math.round(x)} y={Math.round(y)} width={w} height={h} fill={typeof c === "number" ? MEDIA.pixel[c] : c} />
);

/** 精灵：rows 每个字符是调色板下标（0-9、a-j = 10-19，“.” 透明）。outline = 自动 1px 墨描边（调色板 0） */
export const Sprite: React.FC<{ rows: string[]; x: number; y: number; flip?: boolean; outline?: number | false }> = ({ rows, x, y, flip, outline = 0 }) => {
  const idx = (c: string) => (c === "." || c === " " ? -1 : parseInt(c, 20));
  const H = rows.length, W = Math.max(...rows.map((r) => r.length));
  const at = (cx: number, cy: number) => (cy < 0 || cy >= H || cx < 0 || cx >= W ? -1 : idx(rows[cy][flip ? W - 1 - cx : cx] ?? "."));
  const cells: React.ReactNode[] = [];
  for (let cy = -1; cy <= H; cy++) for (let cx = -1; cx <= W; cx++) {
    const v = at(cx, cy);
    if (v >= 0) cells.push(<rect key={`${cx},${cy}`} x={x + cx} y={y + cy} width={1} height={1} fill={MEDIA.pixel[v]} />);
    else if (outline !== false && (at(cx - 1, cy) >= 0 || at(cx + 1, cy) >= 0 || at(cx, cy - 1) >= 0 || at(cx, cy + 1) >= 0)) cells.push(<rect key={`${cx},${cy}`} x={x + cx} y={y + cy} width={1} height={1} fill={MEDIA.pixel[outline]} />);
  }
  return <g>{cells}</g>;
};

/** Bayer 4×4 抖动：在矩形里按 level 0..1 点格子（光晕、火焰、渐变用） */
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const Dither: React.FC<{ x: number; y: number; w: number; h: number; c: number | string; level: (px: number, py: number) => number }> = ({ x, y, w, h, c, level }) => {
  const out: React.ReactNode[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const px = x + i, py = y + j; if (level(px, py) * 16 > BAY[(py & 3) * 4 + (px & 3)] + 0.5) out.push(<rect key={`${i},${j}`} x={px} y={py} width={1} height={1} />); }
  return <g fill={typeof c === "number" ? MEDIA.pixel[c] : c}>{out}</g>;
};

/** 3×5 点阵字（A-Z、0-9、! ? . : - +、空格）。scale = 每个点几格 */
const GLYPH: Record<string, string> = {
  A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110", E: "111100110100111", F: "111100110100100", G: "011100101101011", H: "101101111101101", I: "111010010010111", J: "001001001101010", K: "101101110101101", L: "100100100100111", M: "101111111101101", N: "110101101101101", O: "010101101101010", P: "110101110100100", Q: "010101101110011", R: "110101110101101", S: "011100010001110", T: "111010010010010", U: "101101101101111", V: "101101101101010", W: "101101111111101", X: "101101010101101", Y: "101101010010010", Z: "111001010100111",
  "0": "111101101101111", "1": "010110010010111", "2": "110001010100111", "3": "110001010001110", "4": "101101111001001", "5": "111100110001110", "6": "011100111101111", "7": "111001010010010", "8": "111101111101111", "9": "111101111001110",
  "!": "010010010000010", "?": "110001010000010", ".": "000000000000010", ":": "000010000010000", "-": "000000111000000", "+": "000010111010000", " ": "000000000000000",
};
export const PixelText: React.FC<{ text: string; x: number; y: number; c?: number | string; scale?: number; shadow?: number | string }> = ({ text, x, y, c = 17, scale = 1, shadow }) => {
  const out: React.ReactNode[] = [];
  const draw = (ox: number, oy: number, col: number | string, k: string) =>
    Array.from(text.toUpperCase()).forEach((ch, i) => { const g = GLYPH[ch] ?? GLYPH["?"]; for (let p = 0; p < 15; p++) if (g[p] === "1") out.push(<rect key={`${k}${i}-${p}`} x={ox + (i * 4 + (p % 3)) * scale} y={oy + Math.floor(p / 3) * scale} width={scale} height={scale} fill={typeof col === "number" ? MEDIA.pixel[col] : col} />); });
  if (shadow !== undefined) draw(x + scale, y + scale, shadow, "s");
  draw(x, y, c, "t");
  return <g>{out}</g>;
};
export const pixelTextW = (text: string, scale = 1) => (text.length * 4 - 1) * scale;

/** 像素版主角（16×22）：圆头盔（青）、橙天线球、胸口 05（两个橙点代替） */
export const PIXEL_HERO = {
  stand: [
    ".......66.......",
    ".......66.......",
    "........c.......",
    ".....888888.....",
    "....88aaaa88....",
    "...8aabaabaa8...",
    "...8aaaaaaaa8...",
    "...8aaa77aaa8...",
    "....88aaaa88....",
    ".....888888.....",
    "....66444466....",
    "...6644444466...",
    "...6446464446...",
    "...a44444444a...",
    "....44cccc44....",
    ".....44..44.....",
    ".....66..66.....",
  ],
  jump: [
    ".......66.......",
    ".......66.......",
    "........c.......",
    ".....888888.....",
    "....88aaaa88....",
    "...8aabaabaa8...",
    "...8aaaaaaaa8...",
    "a..8aaa77aaa8..a",
    "4...88aaaa88...4",
    "44...888888...44",
    ".4466444466644..",
    "...6644444466...",
    "...6446464446...",
    "....44444444....",
    "....44cccc44....",
    "...66......66...",
    "................",
  ],
};
