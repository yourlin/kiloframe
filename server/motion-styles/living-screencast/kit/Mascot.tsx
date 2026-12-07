// 像素角色"小方"（原创）：16×11 方像素网格，圆角身体 + 一根天线 + 两只手 + 两条腿。
// 角色、道具、尘土、速度线共用一套方像素网格，边缘硬（crispEdges），跟着镜头一起放大。
import React from "react";
import { EASE, clamp, hash, lerp, seg } from "./motion";
import { PIX, Pt } from "./theme";

export type Eyes = "n" | "l" | "r" | "u" | "d" | "wide" | "happy" | "shut" | "blink";
export type Arms = "down" | "up" | "wave" | "tuck";
export type Legs = "stand" | "walkA" | "walkB" | "tuck" | "none";
export const GRID_W = 16, GRID_H = 11;

/** 姿态 → 像素表 [列, 行, 种类]（1 身体、2 眼睛、3 暗部） */
export function mascotGrid(eyes: Eyes = "n", arms: Arms = "down", legs: Legs = "stand"): [number, number, number][] {
  const P = new Map<string, number>();
  const put = (c: number, r: number, v = 1) => P.set(`${c},${r}`, v);
  // 天线
  put(10, 0); put(11, 0);
  // 身体：列 2～13、行 1～8，四角各缺一格
  for (let r = 1; r <= 8; r++) for (let c = 2; c <= 13; c++) {
    if ((r === 1 || r === 8) && (c === 2 || c === 13)) continue;
    put(c, r, r === 8 ? 3 : 1);
  }
  const A: Record<Arms, [number, number][]> = {
    down: [[0, 5], [1, 5], [0, 6], [1, 6], [14, 5], [15, 5], [14, 6], [15, 6]],
    up: [[0, 1], [1, 1], [0, 2], [1, 2], [0, 3], [1, 3], [14, 1], [15, 1], [14, 2], [15, 2], [14, 3], [15, 3]],
    wave: [[0, 5], [1, 5], [0, 6], [1, 6], [14, 1], [15, 1], [14, 2], [15, 2], [14, 3], [15, 3]],
    tuck: [],
  };
  for (const [c, r] of A[arms]) put(c, r);
  const L: Record<Legs, [number, number][]> = {
    stand: [[4, 2], [5, 2], [10, 2], [11, 2]], walkA: [[4, 2], [5, 2], [10, 1], [11, 1]], walkB: [[4, 1], [5, 1], [10, 2], [11, 2]],
    tuck: [[4, 1], [5, 1], [10, 1], [11, 1]], none: [],
  };
  for (const [c, h] of L[legs]) for (let r = 9; r < 9 + h; r++) put(c, r);
  const E: Record<Eyes, [number, number][]> = {
    n: [[5, 3], [5, 4], [10, 3], [10, 4]], r: [[6, 3], [6, 4], [11, 3], [11, 4]], l: [[4, 3], [4, 4], [9, 3], [9, 4]],
    u: [[5, 2], [5, 3], [10, 2], [10, 3]], d: [[5, 4], [5, 5], [10, 4], [10, 5]], blink: [[5, 4], [10, 4]],
    happy: [[4, 4], [5, 3], [6, 4], [9, 4], [10, 3], [11, 4]], wide: [[5, 2], [5, 3], [5, 4], [10, 2], [10, 3], [10, 4]],
    shut: [[4, 4], [5, 4], [6, 4], [9, 4], [10, 4], [11, 4]],
  };
  for (const [c, r] of E[eyes]) put(c, r, 2);
  return [...P].map(([k, v]) => { const [c, r] = k.split(",").map(Number); return [c, r, v] as [number, number, number]; });
}

export type MascotPose = {
  /** 脚底中点（世界坐标） */
  x: number; y: number;
  /** 像素边长（世界单位），默认 7 */
  px?: number;
  /** 朝左 */
  flip?: boolean;
  /** >0 压扁，<0 拉长 */
  sq?: number;
  /** 旋转（弧度，空翻用） */
  rot?: number;
  op?: number;
  eyes?: Eyes; arms?: Arms; legs?: Legs;
  /** 脚下的软影（站着时 1，跳起时 0） */
  shadow?: number;
  /** 改色：身体、暗部（默认 PIX.body / PIX.shade） */
  color?: string; shade?: string;
};

/** 画一个角色（放在精灵层，世界坐标） */
export const Mascot: React.FC<MascotPose> = ({ x, y, px = 7, flip = false, sq = 0, rot = 0, op = 1, eyes = "n", arms = "down", legs = "stand", shadow = 1, color = PIX.body, shade = PIX.shade }) => {
  const G = mascotGrid(eyes, arms, legs);
  const sy = 1 - sq, sx = 1 + sq * 0.7, w = GRID_W * px * sx, h = GRID_H * px * sy;
  return (
    <>
      {shadow > 0 ? <div style={{ position: "absolute", left: x - 6 * px, top: y - px * 0.4, width: 12 * px, height: px * 0.8, borderRadius: "50%", background: `rgba(0,0,0,${0.16 * shadow * op})` }} /> : null}
      <svg viewBox={`0 0 ${GRID_W} ${GRID_H}`} width={w} height={h} shapeRendering="crispEdges"
        style={{ position: "absolute", left: x - w / 2, top: y - h, opacity: op, overflow: "visible", transform: `rotate(${rot}rad)`, transformOrigin: "50% 60%" }}>
        {G.map(([c, r, v]) => <rect key={`${c}-${r}`} x={flip ? GRID_W - 1 - c : c} y={r} width={1.04} height={1.04} fill={v === 2 ? PIX.eye : v === 3 ? shade : color} />)}
      </svg>
    </>
  );
};

// ───────── 像素道具（同一网格）
type PixArtProps = { x: number; y: number; px?: number; op?: number };
const PixArt: React.FC<PixArtProps & { rows: string[]; pal: Record<string, string>; center?: boolean }> = ({ rows, pal, x, y, px = 6, op = 1, center }) => {
  const W = rows[0].length, H = rows.length;
  const left = center ? x - (W / 2) * px : x, top = center ? y - (H / 2) * px : y;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W * px} height={H * px} shapeRendering="crispEdges" style={{ position: "absolute", left, top, opacity: op, overflow: "visible" }}>
      {rows.flatMap((row, r) => [...row].map((ch, c) => (pal[ch] ? <rect key={`${c}-${r}`} x={c} y={r} width={1.04} height={1.04} fill={pal[ch]} /> : null)))}
    </svg>
  );
};
const ART = {
  bang: { rows: [".kkk.", "kwwwk", "kwkwk", "kwkwk", "kwwwk", "kwkwk", "kwwwk", ".kkk.", "..k.."], pal: { w: PIX.white, k: PIX.eye } },
  pencil: { rows: ["......kk", ".....yyk", "....yyy.", "...yyy..", "..yyy...", ".pyy....", "ppy.....", "k......."], pal: { y: PIX.pencil, k: PIX.eye, p: PIX.eraser } },
  spark: { rows: ["..y..", "..y..", "yy.yy", "..y..", "..y.."], pal: { y: PIX.spark } },
  heart: { rows: [".rr.rr.", "rrrrrrr", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."], pal: { r: PIX.heart } },
  check: { rows: [".....g", "....gg", "g..gg.", "gggg..", ".gg..."], pal: { g: PIX.check } },
  sweat: { rows: [".b.", "bbb", "bbb", ".b."], pal: { b: PIX.sweat } },
  question: { rows: [".kkk.", "kwwwk", "kkkwk", "..kwk", ".kwk.", ".kkk.", ".kwk.", ".kkk."], pal: { w: PIX.white, k: PIX.eye } },
};
export type PropKind = keyof typeof ART | "dots";
/** 像素道具：bang（!）、question（?）、pencil、spark、heart、check、sweat、dots（思考的 1～3 个点）。x,y 是中心点 */
export const PixelProp: React.FC<PixArtProps & { kind: PropKind; n?: number; color?: string }> = ({ kind, n = 3, color, ...p }) => {
  if (kind === "dots") {
    if (n < 1) return null;
    const row = "kk.kk.kk".slice(0, n * 3 - 1);
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    return <PixArt {...p} center rows={[row, row]} pal={{ k: color ?? PIX.eye }} />;
  }
  const a = ART[kind];
  const pal = color ? Object.fromEntries(Object.keys(a.pal).map((k) => [k, color])) : a.pal;
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  return <PixArt {...p} center rows={a.rows} pal={pal} />;
};

/** 落地尘土：k 0→1 向两侧散开（0.4 秒） */
export const Dust: React.FC<{ x: number; y: number; k: number; px?: number; n?: number; seed?: number; color?: string }> = ({ x, y, k, px = 5, n = 6, seed = 1, color = PIX.dust }) => {
  if (k <= 0 || k >= 1) return null;
  const e = 1 - Math.pow(1 - k, 2), sz = px * (1 - k * 0.7);
  return <>{Array.from({ length: n }, (_, i) => {
    const side = i % 2 ? 1 : -1, j = (i >> 1) + 1;
    const dx = side * (18 + j * 16 + ((seed * 7 + i * 13) % 9)) * e, dy = -(8 + j * 5) * Math.sin(Math.PI * k * 0.9);
    return <div key={i} style={{ position: "absolute", left: x + dx - sz / 2, top: y + dy - sz, width: sz, height: sz, background: color, opacity: 1 - k }} />;
  })}</>;
};

/** 速度线：角色冲刺时身后的像素短横。dir 1 向右跑 */
export const SpeedLines: React.FC<{ x: number; y: number; dir?: 1 | -1; k: number; px?: number; color?: string }> = ({ x, y, dir = 1, k, px = 5, color = PIX.body }) => {
  if (k <= 0 || k >= 1) return null;
  return <>{[0, 1, 2, 3].map((i) => {
    const len = (3 + (i % 2) * 3) * px, off = ((i * 23 + 11) % 60) - 30;
    return <div key={i} style={{ position: "absolute", left: x - dir * (40 + i * 12) - (dir > 0 ? len : 0), top: y - 40 + off, width: len, height: px, background: color, opacity: (1 - k) * 0.7 }} />;
  })}</>;
};

/** 像素爆散（分身、合体、重拍）：k 0→1 */
export const PixelBurst: React.FC<{ x: number; y: number; k: number; n?: number; size?: number; radius?: number; colors?: string[]; seed?: number }> = ({ x, y, k, n = 14, size = 7, radius = 90, colors = [PIX.body, PIX.body, PIX.spark], seed = 0 }) => {
  if (k <= 0 || k >= 1) return null;
  return <>{Array.from({ length: n }, (_, i) => {
    const a = hash(i * 2.3 + seed) * Math.PI * 2, r = (radius * 0.22 + hash(i * 7.7 + seed) * radius * 0.78) * EASE.out(k), sz = size * (1 - k * 0.6);
    return <div key={i} style={{ position: "absolute", left: x + Math.cos(a) * r - sz / 2, top: y + Math.sin(a) * r * 0.7 - sz / 2, width: sz, height: sz, background: colors[i % colors.length], opacity: 1 - k }} />;
  })}</>;
};

/** 一圈火花（重拍落地、按下开关）：k 0→1 */
export const SparkRing: React.FC<{ x: number; y: number; k: number; n?: number; r0?: number; r1?: number; px?: number; colors?: string[] }> = ({ x, y, k, n = 6, r0 = 30, r1 = 90, px = 4, colors = [PIX.spark] }) => {
  if (k <= 0 || k >= 1) return null;
  return <>{Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + 0.3, r = lerp(r0, r1, k);
    return <PixelProp key={i} kind="spark" x={x + Math.cos(a) * r} y={y + Math.sin(a) * r * 0.7} px={px} op={1 - k} color={colors[i % colors.length]} />;
  })}</>;
};

// ───────── 表演：分段轨道 → 每帧姿态
export type Seg = {
  k: "stand" | "walk" | "jump" | "hide";
  t0: number; t1: number;
  /** stand：站的位置（元素上沿上的一点） */
  at?: Pt;
  /** walk / jump：起点、终点 */
  from?: Pt; to?: Pt;
  /** jump：顶点比两端中较高者再高多少（世界单位），默认 120 */
  h?: number;
  /** 这一段的像素大小（可以和其他段不同：角色跟着元素换比例） */
  px?: number;
  eyes?: Eyes | ((t: number) => Eyes);
  arms?: Arms | ((t: number) => Arms);
  legs?: Legs;
  flip?: boolean;
  /** stand：不随拍呼吸 */
  still?: boolean;
  /** jump：空翻 */
  flipRot?: boolean;
  /** jump：落地是重拍（尘土更多） */
  big?: boolean;
  /** 额外的压扁（函数） */
  sq?: (t: number) => number;
};

export type ActorOpts = { px?: number; beat?: number; seed?: number; color?: string; shade?: string };

/** 按轨道算出 t 时刻的姿态；不在任何段里或在 hide 段里返回 null */
export function actorPose(track: Seg[], t: number, o: ActorOpts = {}): MascotPose | null {
  const beat = o.beat ?? 0.6, seed = o.seed ?? 1;
  let s: Seg | null = null;
  for (const x of track) { if (x.t0 <= t && t < x.t1) { s = x; break; } if (x.t0 <= t) s = x; }
  if (!s || s.k === "hide") return null;
  const px = s.px ?? o.px ?? 7;
  let pos: Pt | undefined, legs: Legs = "stand", flip = s.flip ?? false, sq = 0, rot = 0, arms: Arms = "down", eyes: Eyes = "n";
  if (s.k === "stand") pos = s.at;
  if (s.k === "walk" && s.from && s.to) {
    const p = EASE.smooth(seg(t, s.t0, s.t1));
    pos = { x: lerp(s.from.x, s.to.x, p), y: lerp(s.from.y, s.to.y, p) };
    legs = Math.floor(t * 9) % 2 ? "walkA" : "walkB"; flip = s.to.x < s.from.x;
  }
  if (s.k === "jump" && s.from && s.to) {
    const a = s.from, b = s.to, p = seg(t, s.t0, s.t1);
    const apex = Math.min(a.y, b.y) - (s.h ?? 120), cy = 2 * apex - (a.y + b.y) / 2;
    pos = { x: lerp(a.x, b.x, p), y: (1 - p) ** 2 * a.y + 2 * (1 - p) * p * cy + p * p * b.y };
    legs = "tuck"; arms = "up";
    flip = b.x < a.x - 2 ? true : b.x > a.x + 2 ? false : flip;
    sq = p < 0.5 ? -0.22 * (1 - p * 2) : -0.12 * (p * 2 - 1);
    if (s.flipRot) rot = p * Math.PI * 2 * (b.x < a.x ? -1 : 1);
  }
  if (!pos) return null;
  // 起跳前蓄力（0.14 秒压扁到 0.28）、落地压扁（0.22 秒阻尼回弹）
  for (const j of track) {
    if (j.k !== "jump") continue;
    if (t >= j.t0 - 0.14 && t < j.t0) sq = Math.max(sq, 0.28 * EASE.smooth(seg(t, j.t0 - 0.14, j.t0)));
    if (t >= j.t1 && t < j.t1 + 0.22) { const k = seg(t, j.t1, j.t1 + 0.22); sq = 0.34 * (1 - k) * Math.cos(k * 7); }
  }
  // 站着时每拍轻点一下（和配乐同步呼吸）
  if (s.k === "stand" && !s.still) { const bp = ((t % beat) + beat) % beat; if (bp < 0.12) sq += 0.07 * Math.sin((bp / 0.12) * Math.PI); }
  // 不规则眨眼（约 2.9 秒一次，0.1 秒）
  const bl = Math.floor(t / 2.9), bt = t - bl * 2.9 - hash(bl * 3.7 + seed) * 2;
  if (bt > 0 && bt < 0.1) eyes = "blink";
  if (s.eyes) { const e = typeof s.eyes === "function" ? s.eyes(t) : s.eyes; if (!(eyes === "blink" && (e === "n" || e === "l" || e === "r"))) eyes = e; }
  if (s.arms) arms = typeof s.arms === "function" ? s.arms(t) : s.arms;
  if (s.legs) legs = s.legs;
  if (s.sq) sq += s.sq(t);
  // 位置吸附到半个像素：动作有"一格一格"的感觉
  const x = Math.round(pos.x / (px / 2)) * (px / 2);
  return { x, y: pos.y, px, flip, sq, rot, legs, arms, eyes, shadow: s.k === "jump" ? 0 : 1, color: o.color, shade: o.shade };
}

/** 角色 + 自动的落地尘土。track 写法见 Seg；t 用 useShot().t */
export const Actor: React.FC<{ track: Seg[]; t: number } & ActorOpts> = ({ track, t, ...o }) => {
  const pose = actorPose(track, t, o);
  if (!pose) return null;
  const dust = track.filter((j) => j.k === "jump" && t >= j.t1 && t < j.t1 + 0.4 && j.to).map((j, i) => (
    <Dust key={i} x={j.to!.x} y={j.to!.y} k={seg(t, j.t1, j.t1 + 0.4)} px={Math.max(3, (j.px ?? o.px ?? 7) * 0.7)} n={j.big ? 10 : 6} seed={Math.round(j.t1 * 10)} />
  ));
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  return <>{dust}<Mascot {...pose} /></>;
};

/** 轨道上某时刻角色头顶的点（放道具用）：px×11 高 */
export const headOf = (track: Seg[], t: number, o: ActorOpts = {}): Pt | null => {
  const p = actorPose(track, t, o); if (!p) return null;
  return { x: p.x, y: p.y - (p.px ?? 7) * GRID_H * (1 - (p.sq ?? 0)) };
};

/** 小工具：clamp 后的进度，给道具淡出 */
export const fadeK = (t: number, a: number, b: number) => clamp(seg(t, a, b));
