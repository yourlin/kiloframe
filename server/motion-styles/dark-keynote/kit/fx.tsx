// 招牌手法：吸附飞行、分类型出场、光扫揭幕、条带透视转身、乱码滚数字、打字、光标表演、CRT 关机。
// 时间全部用秒（镜头内的 T.t），数字照旧版 DEMO.md / engine.js。
import React from "react";
import { AbsoluteFill } from "remotion";
import { FONT, PAL, rgba, useAccent, useStage } from "./theme";
import { TIMING, back, clamp, ei, eo, hash, lerp, seg, spring01, ss } from "./motion";
import { Caret } from "./Surface";

// ───────────── 吸附网格 · 飞行 ─────────────
export type Slot = { i: number; j: number; x: number; y: number };
/** 吸附网格槽位：cols × rows，tile 边长，gap 间距，(x0, y0) 左上角。返回每格中心 */
export const snapGrid = (cols: number, rows: number, tile: number, gap: number, x0: number, y0: number): Slot[] => {
  const out: Slot[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push({ i, j, x: x0 + i * (tile + gap) + tile / 2, y: y0 + j * (tile + gap) + tile / 2 });
  return out;
};
/**
 * 按顺序分配（不交叉）：元素按 y 再按 x 排序，依次填进 slots（slots 先按行再按列）。
 * 每一类各用自己的 slots 调一次，就得到"每类各进自己的行"。返回每个元素的槽位下标
 */
export const assignInOrder = (items: { x: number; y: number }[], slots: Slot[]) => {
  const order = items.map((_, i) => i).sort((a, b) => items[a].y - items[b].y || items[a].x - items[b].x);
  const ss2 = slots.map((_, i) => i).sort((a, b) => slots[a].j - slots[b].j || slots[a].i - slots[b].i);
  const res = new Array<number>(items.length).fill(-1);
  order.forEach((it, k) => { if (k < ss2.length) res[it] = ss2[k]; });
  return res;
};

export type Pose = { x: number; y: number; rot?: number; s?: number };
/**
 * 吸附飞行：from → to，p 0~1。位置走一条弯曲路径（bend = 路径中点的侧偏，按距离的比例；同一类用同一个符号，就不会交叉），
 * 沿终点切线过冲（back，over≈1.35）马上停稳；旋转弹簧归零；morph 0→1 表示"变成统一格子"的进度（前 1/3 完成大半）
 */
export const flyPose = (from: Pose, to: Pose, p: number, o: { over?: number; bend?: number } = {}) => {
  const { over = 1.35, bend = 0.18 } = o;
  const q = back(p, over), r = spring01(p * 1.2, 9, 0.42);
  const dx = to.x - from.x, dy = to.y - from.y, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L, side = Math.sin(Math.PI * clamp(q)) * bend * L;
  return {
    x: lerp(from.x, to.x, q) + nx * side,
    y: lerp(from.y, to.y, q) + ny * side,
    rot: lerp(from.rot ?? 0, to.rot ?? 0, clamp(r)),
    s: lerp(from.s ?? 1, to.s ?? 1, eo(p)),
    morph: ss(seg(p, 0.15, 0.7)),
  };
};
/** 飞行时长（秒）：按距离 0.26~0.40 */
export const flyDur = (dist: number, ref = 1200) => lerp(TIMING.fly[0], TIMING.fly[1], clamp(dist / ref));
/** 飞行光尾的点（n 段，默认 9），给 <Trail pts> 用。span = 光尾覆盖的进度长度 */
export const flyTrail = (from: Pose, to: Pose, p: number, o: { over?: number; bend?: number; n?: number; span?: number } = {}) => {
  const { n = 9, span = 0.35 } = o;
  const pts: [number, number][] = [];
  for (let k = 0; k <= n; k++) { const pk = clamp(p - span * (1 - k / n)); const q = flyPose(from, to, pk, o); pts.push([q.x, q.y]); }
  return pts;
};

export type SpawnKind = "drop" | "fling" | "slide" | "pop";
/**
 * 分类型出场（一种元素一种动作）：返回相对终点的偏移和缩放。a = 出场后经过的秒数（<0 未出场）
 *   drop  文件：从上 34px 落下、弹 6px，0.3 秒
 *   fling 照片：从画外甩进带旋转，0.3 秒（dir = ±1 方向）
 *   slide 通知：从右滑入 90px，0.3 秒
 *   pop   窗口：0.94 → 1 放大，0.3 秒
 * 透明度在前 40% 里升到 1（3～4 帧），不要一帧跳出来
 */
export const spawnPose = (kind: SpawnKind, a: number, o: { dir?: number; u?: number; seed?: number } = {}) => {
  const { dir = 1, u = 1, seed = 0 } = o;
  if (a < 0) return { dx: 0, dy: 0, rot: 0, s: 1, alpha: 0 };
  if (kind === "drop") {
    const p = seg(a, 0, TIMING.spawn.drop);
    const dy = p < 0.7 ? -34 * u * (1 - ei(p / 0.7)) : -6 * u * Math.sin(Math.PI * ((p - 0.7) / 0.3));
    return { dx: 0, dy, rot: 0, s: 1, alpha: clamp(p * 2.5) };
  }
  if (kind === "fling") {
    const p = eo(seg(a, 0, TIMING.spawn.fling));
    return { dx: -dir * 700 * u * (1 - p), dy: -120 * u * (1 - p), rot: (1 - p) * dir * -0.6 + (hash(seed) - 0.5) * 0.24 * p, s: 1, alpha: 1 };
  }
  if (kind === "slide") {
    const p = seg(a, 0, TIMING.spawn.slide);
    return { dx: 90 * u * (1 - back(p, 1.3)), dy: 0, rot: 0, s: 1, alpha: clamp(p * 2.5) };
  }
  const p = seg(a, 0, TIMING.spawn.pop);
  return { dx: 0, dy: 0, rot: 0, s: lerp(0.94, 1, back(p, 1.6)), alpha: clamp(p * 2.5) };
};
/** 绷紧时的颤动（±amp 像素，一般 2.4），k = 元素编号 */
export const tremble = (t: number, amp: number, k: number) => ({
  dx: amp * Math.sin(t * 61 + k * 1.3) * Math.sin(t * 17 + k),
  dy: amp * Math.sin(t * 53 + k * 2.1) * Math.cos(t * 23 + k),
});

// ───────────── 光标表演 ─────────────
export type CaretActs = {
  /** 从这个秒数起开始眨眼（亮 0.5 / 灭 0.5）；打字和愣住时常亮 */
  blinkFrom?: number;
  /** 常亮的时间段 [[a, b], …] */
  solid?: [number, number][];
  /** 被挤一下：8px 横推 + 10% 压扁，0.25 秒衰减晃动 */
  shoves?: number[];
  /** 蓄力起点（拉长到 1.35 倍高、0.8 倍宽，缓入），press 是按下的时刻 */
  windUp?: number;
  press?: number;
};
/** 光标这一刻的状态 {on, sx, sy, dx}，传给 <Caret> */
export const caretPose = (t: number, a: CaretActs) => {
  let on = 1, sx = 1, sy = 1, dx = 0;
  const f = 0.1; // 亮灭之间的渐变（3 帧）：带光晕的光标一帧硬切看着是闪，不是眨
  const solid = (a.solid ?? []).some(([x, y]) => t >= x && t < y);
  if (a.blinkFrom != null && t >= a.blinkFrom) {
    // 眨眼：亮 0.5 / 灭 0.5，周期从"亮"开始，亮的末尾和灭的末尾各用 f 秒渐变
    const ph = (t - a.blinkFrom) % (TIMING.blink * 2);
    const blink = ph < TIMING.blink ? Math.min(1, (TIMING.blink - ph) / f) : Math.max(0, (ph - (TIMING.blink * 2 - f)) / f);
    on = solid ? 1 : blink;
    // 常亮段的进出各用 f 秒在"眨眼的值"和 1 之间过渡，不要一帧跳进灭的半周期
    for (const [x, y] of a.solid ?? []) {
      if (t >= x && t < x + f) on = lerp(blink, 1, (t - x) / f);
      if (t >= y && t < y + f) on = Math.max(blink, lerp(1, blink, (t - y) / f));
    }
  }
  for (const d of a.shoves ?? []) {
    const k0 = t - d;
    if (k0 >= 0 && k0 < 0.25) { const k = Math.exp(-k0 * 14) * Math.sin(k0 * 38); dx += 8 * k; sx *= 1 - 0.1 * k; sy *= 1 + 0.1 * k; on = 1; }
  }
  if (a.press != null) {
    const w0 = a.windUp ?? a.press - TIMING.windUp;
    if (t >= w0 && t < a.press) { const q = ei(seg(t, w0, a.press)); sy = 1 + 0.35 * q; sx = 1 - 0.2 * q; on = 1; }
    else if (t >= a.press && t < a.press + 0.9) {
      const k0 = t - a.press; on = 1;
      if (k0 < 2 / 24) { sy = 0.3; sx = 2.4; }
      else { const r = spring01((k0 - 2 / 24) / 0.6, 8, 0.3); sy = lerp(0.3, 1, r); sx = lerp(2.4, 1, r); }
    }
  }
  return { on, sx, sy, dx };
};

// ───────────── 打字 ─────────────
/** 每个字的出现时间：start 起，每字 dt 秒（带一点人手的抖动） */
export const typeTimes = (start: number, text: string, dt = 0.085) => {
  let t = start;
  return [...text].map((c, i) => { const at = t; t += dt * (0.7 + hash(i * 3.7 + text.length) * 0.6) * (c === " " ? 1.4 : 1); return at; });
};
export type TypeLineProps = {
  /** 文字左边、垂直中心 */
  x: number; y: number;
  text: string;
  /** 秒：当前时间、打字开始 */
  t: number; start: number;
  /** 每字秒数 */
  dt?: number;
  px: number;
  weight?: number;
  color?: string;
  /** 光标状态（caretPose 的结果），null = 不画光标 */
  caret?: { on: number; sx: number; sy: number; dx: number } | null;
  /** 光标高 / 字号（默认 1.27，旧版 38/30） */
  caretRatio?: number;
  align?: "left" | "center";
};
/** 每个字浮现用的秒数（6 帧）：打字还是打字（字按 dt 一个个出现），只是每个字用 6 帧淡入升起，特写里才不会一帧蹦出来 */
export const TYPE_FADE = 0.2;
/** 光标在画面里打一行字（打出来的字本身就是字幕，不要再在字幕里重复）。每个字在 TYPE_FADE 秒里淡入并升起 2% 字高 */
export const TypeLine: React.FC<TypeLineProps> = ({ x, y, text, t, start, dt = 0.085, px, weight = 500, color = PAL.text, caret = { on: 1, sx: 1, sy: 1, dx: 0 }, caretRatio = 1.27, align = "left" }) => {
  const times = typeTimes(start, text, dt);
  const chars = [...text];
  const n = times.filter((x0) => x0 <= t).length;
  const ch = px * caretRatio;
  return (
    <div style={{ position: "absolute", left: align === "center" ? 0 : x, width: align === "center" ? x * 2 : undefined, top: y - ch / 2, height: ch, display: "flex", alignItems: "center", justifyContent: align === "center" ? "center" : "flex-start", whiteSpace: "pre", fontSize: px, fontWeight: weight, color, letterSpacing: -0.01 * px }}>
      <span>
        {chars.slice(0, n).map((c, i) => {
          const q = ss(seg(t, times[i], times[i] + TYPE_FADE));
          // 新字的占位宽度跟着 q 长出来（中日韩约 1 em、西文数字约 0.55 em），光标是滑过去的，不是一帧跳一个字宽
          const em = /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(c) ? 1 : 0.55;
          return <span key={i} style={{ display: "inline-block", opacity: q, marginRight: q < 1 ? -(1 - q) * em * px : undefined, transform: q < 1 ? `translateY(${(1 - q) * px * 0.04}px)` : undefined }}>{c}</span>;
        })}
      </span>
      {caret ? (
        <span style={{ position: "relative", display: "inline-block", width: px * 0.12, height: ch, marginLeft: px * 0.08 }}>
          <Caret x={px * 0.06 + caret.dx} y={ch / 2} h={ch} sx={caret.sx} sy={caret.sy} on={caret.on} />
        </span>
      ) : null}
    </div>
  );
};

// ───────────── 光扫揭幕 ─────────────
export type LightRevealProps = {
  /** 0~1 光带位置；扫过的地方亮起并保持 */
  p: number;
  /** 没扫到的地方剩多少亮度（默认 0.07） */
  base?: number;
  /** 光带方向（弧度，默认 0.62 = 左上→右下） */
  angle?: number;
  /** 亮区跟在前沿后面的柔边宽度（px，默认 700） */
  soft?: number;
  /** 前沿柔高光宽度（px，默认 360） */
  band?: number;
  /** 前沿高光强度（≤0.2，硬白高光像贴纸反光） */
  glint?: number;
  /** 区域尺寸（默认整个画面） */
  w?: number; h?: number;
  children: React.ReactNode;
};
/**
 * 光扫揭幕：一道柔光带扫过，只有扫过的像素亮起来。子元素会被画三次（暗底、亮版、前沿高光），里面不要放太重的东西。
 * 整个画面一层用：先把（不透明的）产品画进来，光是扫过整个场景的。约 1.3 秒扫完，免得画面长时间发暗
 */
export const LightReveal: React.FC<LightRevealProps> = ({ p, base = 0.07, angle = 0.62, soft = 700, band = 360, glint = 0.2, w, h, children }) => {
  const st = useStage();
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const W = w ?? st.W, H = h ?? st.H;
  const L = Math.abs(W * ca) + Math.abs(H * sa);
  const front = -soft + p * (L + soft * 2);
  const deg = (Math.atan2(ca, -sa) * 180) / Math.PI;
  const litMask = `linear-gradient(${deg}deg, #000 ${front - soft}px, transparent ${front}px)`;
  const a0 = front - band * 1.6, a1 = front + band * 0.4;
  const glintMask = `linear-gradient(${deg}deg, transparent ${a0}px, #000 ${a0 + (a1 - a0) * 0.7}px, transparent ${a1}px)`;
  const box: React.CSSProperties = { position: "absolute", left: 0, top: 0, width: W, height: H };
  if (p >= 1) return <div style={box}>{children}</div>;
  return (
    <div style={box}>
      <div style={{ ...box, opacity: base }}>{children}</div>
      {p > 0 ? <div style={{ ...box, WebkitMaskImage: litMask, maskImage: litMask }}>{children}</div> : null}
      {p > 0 && glint > 0 ? (
        <div style={{ ...box, opacity: glint, mixBlendMode: "plus-lighter", WebkitMaskImage: glintMask, maskImage: glintMask }}>
          <div style={{ ...box, filter: "brightness(0) invert(0.94)" }}>{children}</div>
        </div>
      ) : null}
    </div>
  );
};
/** 背景里跟光扫同步的斜光带（4.5% 冷白，宽 600px），p 0~1 从左外扫到右外 */
export const SweepBand: React.FC<{ p: number; angle?: number; a?: number }> = ({ p, angle = 0.62, a = 0.045 }) => {
  const { W, H } = useStage();
  if (p <= 0 || p >= 1) return null;
  const x = lerp(-600, W + 600, p);
  return (
    <div style={{ position: "absolute", left: x - 300, top: H / 2 - 1400, width: 600, height: 2800, transform: `rotate(${angle}rad)`, mixBlendMode: "plus-lighter",
      background: `linear-gradient(90deg, rgba(200,215,255,0) 0%, rgba(200,215,255,${a}) 50%, rgba(200,215,255,0) 100%)` }} />
  );
};

// ───────────── 条带透视（绕 Y 轴转身） ─────────────
export type TurnProps = {
  /** 平板中心（屏幕像素） */
  cx: number; cy: number;
  /** 平板尺寸（子元素按这个尺寸布局，左上为 0,0） */
  w: number; h: number;
  /** 缩放 */
  s?: number;
  /** 绕 Y 轴（弧度，正 = 右边转远；本风格 ≤ 0.42 ≈ 24°） */
  rotY: number;
  /** 视距 = dist × 屏幕宽（默认 2.2） */
  dist?: number;
  children: React.ReactNode;
};
/** 产品平板转身：不透明的面整体透视，光在屏幕空间里另画（不要给半透明的东西做透视） */
export const Turn: React.FC<TurnProps> = ({ cx, cy, w, h, s = 1, rotY, dist = 2.2, children }) => (
  <AbsoluteFill style={{ perspective: dist * w * s, perspectiveOrigin: `${cx}px ${cy}px` }}>
    <div style={{ position: "absolute", left: cx - w / 2, top: cy - h / 2, width: w, height: h, transform: `scale(${s}) rotateY(${-rotY}rad)`, transformOrigin: "50% 50%" }}>{children}</div>
  </AbsoluteFill>
);

// ───────────── 乱码滚数字 ─────────────
const GLYPH = "0123456789#%/*+=<>?$&@ABCDEFXZ";
/** 锁定时间表：从右往左，每位一个十六分音符（0.125 秒），非数字跟着右边那位一起出现 */
export const locksRightToLeft = (text: string, start: number, step = TIMING.s16) => {
  const ch = [...text];
  const out = new Array<number>(ch.length);
  let k = 0;
  for (let i = ch.length - 1; i >= 0; i--) { if (/[0-9]/.test(ch[i])) { out[i] = start + k * step; k++; } else out[i] = start + Math.max(0, k - 1) * step; }
  return out;
};
export type ScrambleProps = {
  text: string;
  /** 秒 */
  t: number;
  /** 每个字的锁定时间（秒），用 locksRightToLeft 生成 */
  locks: number[];
  /** 乱码开始的时间（之前不显示） */
  start?: number;
  px: number;
  weight?: number;
  color?: string;
  /** 第 i 个字的颜色（比如只把关键位染成强调色） */
  colorOf?: (i: number) => string;
  /** 字距（em，默认 -0.045） */
  tracking?: number;
  style?: React.CSSProperties;
};
/** 数字从乱码里一位一位锁定：锁定前按 24 帧/秒乱跳（带 3 层竖向拖影），锁定时向下落定、小回弹 */
export const Scramble: React.FC<ScrambleProps> = ({ text, t, locks, start = -1e9, px, weight = 600, color = PAL.text, colorOf, tracking = -0.045, style }) => {
  const f = Math.floor(t * 24);
  return (
    <div style={{ display: "inline-flex", fontFamily: FONT.disp, fontSize: px, fontWeight: weight, lineHeight: 1, fontVariantNumeric: "tabular-nums", whiteSpace: "pre", ...style }}>
      {[...text].map((ch, i) => {
        const lk = locks[i] ?? locks[locks.length - 1];
        const col = colorOf ? colorOf(i) : color;
        const isDigit = /[0-9]/.test(ch);
        const w = isDigit ? "0.6em" : ch === "." || ch === "," ? "0.3em" : undefined;
        const cell: React.CSSProperties = { position: "relative", display: "inline-block", width: w, textAlign: "center", marginRight: `${tracking}em`, color: col };
        if (t < start) return <span key={i} style={{ ...cell, opacity: 0 }}>{ch}</span>;
        if (t < lk) {
          if (!isDigit) return <span key={i} style={{ ...cell, opacity: 0 }}>{ch}</span>;
          const g = GLYPH[Math.floor(hash(f * 13.7 + i * 91.3) * GLYPH.length) % GLYPH.length];
          return (
            <span key={i} style={cell}>
              <span style={{ opacity: 0 }}>0</span>
              {[0.85, 0.3, 0.14].map((a, k) => <span key={k} style={{ position: "absolute", left: 0, right: 0, top: -k * px * 0.09, opacity: a }}>{g}</span>)}
            </span>
          );
        }
        const d = t - lk, dy = d < 0.3 ? -px * 0.12 * Math.exp(-d * 14) * Math.cos(d * 40) : 0;
        return <span key={i} style={{ ...cell, opacity: clamp(d * 30 + 0.4), transform: `translateY(${dy}px)` }}>{ch}</span>;
      })}
    </div>
  );
};

// ───────────── 收起 · CRT 关机 ─────────────
/**
 * CRT 关机：p 0~1（0.22 秒，缓入）。先竖向压成一条亮线，再横向缩成一个点；后 45% 才变亮变色（不要用平涂色块代替真画面）
 * 返回 transform 和亮度，套在真实的面板外层
 */
export const crtOff = (p: number) => {
  const q = ei(clamp(p));
  const sy = Math.max(0.004, 1 - seg(q, 0, 0.6) * 0.996), sx = 1 - ss(seg(q, 0.55, 1)) * 0.995;
  return { transform: `scale(${sx}, ${sy})`, filter: q > 0.55 ? `brightness(${1 + 3 * seg(q, 0.55, 1)})` : undefined, opacity: q >= 1 ? 0 : 1 };
};
/** 一拍收走一件：第 k 件在 start + k × beat 开始收（缓入 0.3 秒），返回 0~1 的"收走"进度 */
export const retract = (t: number, start: number, k: number, beat = TIMING.beat, dur = 0.3) => ei(seg(t, start + k * beat, start + k * beat + dur));

/** 强调色描边亮起（收起前窗口边一亮）：给面板外再套一圈 */
export const RimLight: React.FC<{ x: number; y: number; w: number; h: number; r?: number; a: number }> = ({ x, y, w, h, r = 14, a }) => {
  const acc = useAccent();
  if (a <= 0) return null;
  return <div style={{ position: "absolute", left: x, top: y, width: w, height: h, borderRadius: r, boxSizing: "border-box", border: `1.5px solid ${rgba(acc, 0.9 * a)}`, boxShadow: `0 0 ${24 * a}px ${rgba(acc, 0.35 * a)}, inset 0 0 ${16 * a}px ${rgba(acc, 0.15 * a)}` }} />;
};

// ───────────── 生成式堆积 ─────────────
/**
 * n 个元素的出场时间：t0 到 t1 之间越来越密（power 越大越往后挤），吸附到十六分音符网格上（grid=0 不吸附）。
 * 堆积不要手摆，按规则生成
 */
export const accelTimes = (n: number, t0: number, t1: number, power = 2.2, grid = TIMING.s16) =>
  Array.from({ length: n }, (_, i) => {
    const u = 1 - Math.pow(1 - (i + 0.5) / n, 1 / power);
    const t = lerp(t0, t1, u);
    return grid > 0 ? t0 + Math.round((t - t0) / grid) * grid : t;
  });
