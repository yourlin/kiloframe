// 动效工具：入场 / 强调 / 退场，全部只由帧号决定（interpolate + Easing），不用 CSS 动画。
// 时间参数一律用“秒”（镜头内的本地时间，Sequence 开头 = 0），内部换算成帧。
// 节奏沿用原画风：100 BPM 网格，一拍 0.6 s，八分 0.3 s，十六分 0.15 s。
import { Easing, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";

export const BEAT = 0.6;
export const EIGHTH = 0.3;
export const SIXTEENTH = 0.15;
export const BAR = 2.4;

/** 标准时长（秒）。所有组件的默认值都取这里，改节奏只改这一处 */
export const TIMING = {
  /** 标注针：圆点 → 竖引线 → 横线 → 文字（四段互相重叠，每段都不短于 0.25 秒；旧版 0.5 秒时圆点只有 3 帧，是蹦出来的） */
  pin: 0.7,
  /** 屏幕元素淡出 / 退场 */
  out: 0.45,
  /** 立体物落下（含落地前的加速） */
  drop: 0.45,
  /** 落地压扁回弹 */
  settle: 0.35,
  /** 立体物长高 / 滑入 / 弹出 */
  rise: 0.5,
  slide: 0.5,
  pop: 0.35,
  /** 剖切：虚线 0.3 s → 外壳滑走 0.35 s */
  cut: 0.3,
  peel: 0.35,
  /** 圆形放大窗：先长引线再开窗 */
  inset: 0.8,
  /** 术语卡、标题文字 */
  card: 0.7,
  /** Isotype 图标：每个图标的弹出间隔（十六分音符） */
  iconStep: SIXTEENTH,
  /** 数字滚动 */
  count: 1.2,
  /** 镜头尾部淡到米色 */
  fadeCream: 0.6,
  /** 强调：小跳一下 */
  hop: 0.4,
};

/** 统一缓动：out = 入场（快进慢停），in = 退场，inOut = 镜头运动，back = 弹出（过冲 2.2），soft = 字幕擦出 */
export const EASE = {
  linear: (t: number) => t,
  out: Easing.out(Easing.cubic),
  in: Easing.in(Easing.cubic),
  inOut: Easing.inOut(Easing.cubic),
  back: Easing.out(Easing.back(2.2)),
  backSoft: Easing.out(Easing.back(1.4)),
  soft: Easing.bezier(0.45, 0, 0.55, 1),
  gravity: Easing.in(Easing.quad),
};
export type EaseFn = (t: number) => number;

/** 核心：在 [at, at+dur] 秒内从 0 到 1（夹紧），t 为秒 */
export function prog(t: number, at: number, dur: number, ease: EaseFn = EASE.linear): number {
  if (dur <= 0) return t >= at ? 1 : 0;
  return interpolate(t, [at, at + dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
}
/** 包络：at 开始淡入、until 开始淡出，返回 0..1..0 */
export function env(t: number, at: number, until: number, fin = TIMING.pin, fout = TIMING.out): number {
  return Math.min(prog(t, at, fin, EASE.out), 1 - prog(t, until, fout, EASE.in));
}
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 对数插值（变焦用） */
export const logLerp = (a: number, b: number, t: number) => Math.exp(lerp(Math.log(a), Math.log(b), clamp(t)));

/** 当前镜头时间（秒）与常用量 */
export function useSceneTime() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  return { frame, fps, t: frame / fps, dur: durationInFrames / fps };
}

// ---------- 立体物的入场 / 退场 / 强调 ----------
export type EnterMode = "drop" | "rise" | "pop" | "slide";
export type ExitMode = "sink" | "lift" | "pop" | "slide";
/** 入场：at 秒开始。drop = 从上方落下并压扁回弹；rise = 从底面长高；pop = 带过冲弹出；slide = 从 from 偏移处滑入 */
export type EnterSpec = { at: number; mode?: EnterMode; dur?: number; from?: [number, number, number]; height?: number };
/** 退场：sink = 缩回底面；lift = 向上飞走；pop = 缩小消失；slide = 沿 to 滑走（剖切外壳用 slide + 法线方向） */
export type ExitSpec = { at: number; mode?: ExitMode; dur?: number; to?: [number, number, number] };
/** 强调：在这些时间点小跳一下（落地带压扁） */
export type EmphSpec = number | number[];

export type SolidMotion = { show: boolean; dx: number; dy: number; dz: number; sx: number; sy: number; sz: number };
const IDLE: SolidMotion = { show: true, dx: 0, dy: 0, dz: 0, sx: 1, sy: 1, sz: 1 };

function settle(q: number, amount: number) {
  // 落地后压扁 → 回弹两次，q = 0..1
  if (q <= 0 || q >= 1) return 0;
  return amount * Math.exp(-4.2 * q) * Math.cos(q * Math.PI * 3.2);
}

/** 计算立体物在时间 t 的位移与缩放（缩放以底面中心为锚点） */
export function solidMotion(t: number, enter?: EnterSpec, exit?: ExitSpec, emph?: EmphSpec): SolidMotion {
  if (!enter && !exit && emph === undefined) return IDLE;
  const m: SolidMotion = { ...IDLE };
  if (enter) {
    if (t < enter.at) return { ...m, show: false };
    const mode = enter.mode ?? "drop";
    if (mode === "drop") {
      const dur = enter.dur ?? TIMING.drop;
      const p = prog(t, enter.at, dur, EASE.gravity);
      m.dz += (1 - p) * (enter.height ?? 6);
      const s = settle(prog(t, enter.at + dur, TIMING.settle * 2), 0.18);
      m.sz *= 1 - s;
      m.sx *= 1 + s * 0.5;
      m.sy *= 1 + s * 0.5;
    } else if (mode === "rise") {
      const p = prog(t, enter.at, enter.dur ?? TIMING.rise, EASE.out);
      m.sz *= Math.max(0.001, p);
    } else if (mode === "pop") {
      const p = prog(t, enter.at, enter.dur ?? TIMING.pop, EASE.back);
      const s = Math.max(0.001, p);
      m.sx *= s; m.sy *= s; m.sz *= s;
    } else if (mode === "slide") {
      const p = prog(t, enter.at, enter.dur ?? TIMING.slide, EASE.out);
      const f = enter.from ?? [-4, 0, 0];
      m.dx += f[0] * (1 - p); m.dy += f[1] * (1 - p); m.dz += f[2] * (1 - p);
    }
  }
  if (exit && t >= exit.at) {
    const mode = exit.mode ?? "sink";
    const dur = exit.dur ?? TIMING.out;
    const p = prog(t, exit.at, dur, EASE.in);
    if (p >= 1 && mode !== "slide") return { ...m, show: false };
    if (mode === "sink") m.sz *= Math.max(0.001, 1 - p);
    else if (mode === "pop") { const s = Math.max(0.001, 1 - p); m.sx *= s; m.sy *= s; m.sz *= s; }
    else if (mode === "lift") m.dz += p * 8;
    else if (mode === "slide") {
      const to = exit.to ?? [0, 0, 6];
      m.dx += to[0] * p; m.dy += to[1] * p; m.dz += to[2] * p;
      if (p >= 1) return { ...m, show: false };
    }
  }
  if (emph !== undefined) {
    for (const at of Array.isArray(emph) ? emph : [emph]) {
      if (t < at || t > at + TIMING.hop + TIMING.settle * 2) continue;
      const q = prog(t, at, TIMING.hop);
      m.dz += Math.sin(q * Math.PI) * 0.6;
      const s = settle(prog(t, at + TIMING.hop, TIMING.settle * 2), 0.12);
      m.sz *= 1 - s; m.sx *= 1 + s * 0.5; m.sy *= 1 + s * 0.5;
    }
  }
  return m;
}

// ---------- 屏幕元素的揭示 ----------
/** 屏幕元素的通用时间参数：at 出现，out 开始退场（不给就一直在） */
export type Reveal = { at?: number; out?: number };
/** 返回 { a: 揭示进度 0..1（线性，组件内部再分段）, fade: 退场剩余 1..0, alive } */
export function reveal(t: number, r: Reveal, dur: number) {
  const at = r.at ?? 0;
  const a = prog(t, at, dur);
  const fade = r.out === undefined ? 1 : 1 - prog(t, r.out, TIMING.out, EASE.in);
  return { a, fade, alive: t >= at && fade > 0 };
}
/** 把 0..1 的总进度切出一段 [a,b] 再缓动 */
export const part = (p: number, a: number, b: number, ease: EaseFn = EASE.linear) => ease(clamp((p - a) / (b - a)));

/** 数字滚动：在 [at, at+dur] 内从 from 数到 to */
export function countUp(t: number, to: number, at: number, dur = TIMING.count, from = 0) {
  return lerp(from, to, prog(t, at, dur, EASE.out));
}
/** 千分位格式 */
export function fmtNum(n: number, decimals = 0) {
  const s = n.toFixed(decimals);
  const [i, d] = s.split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d ? "." + d : "");
}

// ---------- 镜头 ----------
export type CamKey = { t: number; x: number; y: number; z: number; k: number };
/** 两个相机之间的对数变焦插值：位置按 1/k 加权，推近时焦点平稳不甩 */
export function zoomCam(a: CamKey | Omit<CamKey, "t">, b: CamKey | Omit<CamKey, "t">, p: number) {
  p = clamp(p);
  const k = logLerp(a.k, b.k, p);
  const w = Math.abs(1 / a.k - 1 / b.k) < 1e-9 ? p : (1 / a.k - 1 / k) / (1 / a.k - 1 / b.k);
  return { x: lerp(a.x, b.x, w), y: lerp(a.y, b.y, w), z: lerp(a.z, b.z, w), k };
}
/** 关键帧相机（秒）：相邻关键帧之间 inOut 缓动 + 对数变焦；投影永不旋转 */
export function camAt(t: number, keys: CamKey[], ease: EaseFn = EASE.inOut) {
  if (keys.length === 1 || t <= keys[0].t) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i].t) return zoomCam(keys[i - 1], keys[i], ease(clamp((t - keys[i - 1].t) / (keys[i].t - keys[i - 1].t))));
  }
  return keys[keys.length - 1];
}
/** Hook 版本 */
export function useCamera(keys: CamKey[], ease?: EaseFn) {
  const { t } = useSceneTime();
  return camAt(t, keys, ease);
}

// ---------- 确定性随机 ----------
/** 在矩形区域里撒 n 个点（树、石头、人群），同一个 seed 每帧结果相同；minDist 控制最小间距 */
export function scatter(seed: string, n: number, area: { x: number; y: number; w: number; d: number }, minDist = 0.8): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0, tries = 0; out.length < n && tries < n * 30; tries++, i++) {
    const p: [number, number] = [area.x + random(`${seed}-x-${i}`) * area.w, area.y + random(`${seed}-y-${i}`) * area.d];
    if (out.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= minDist)) out.push(p);
  }
  return out;
}
