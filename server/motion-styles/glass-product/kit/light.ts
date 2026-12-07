// 光的事件：鼓点 → 导光里的彗星脉冲、内部点光、反光卡。光是拍点上的事件，不是自由动画。
import { clamp } from "./motion";
import type { Kick } from "./motion";
import type { Pulse } from "./materials";

/** 发光状态：off 熄灭 | idle 待机呼吸（几乎看不见）| beat 跟鼓点脉冲 | cruise 常亮巡游（片尾"自己会发光"） */
export type GlowMode = "off" | "idle" | "beat" | "cruise";

export type GlowState = {
  /** 环形导光（wrap）的脉冲 */
  ring: Pulse[];
  /** 直线 / 螺旋导光的脉冲 */
  line: Pulse[];
  ringBase: number;
  lineBase: number;
  /** 鼓点闪光量（≈0～2），驱动内部点光、反光卡、辉光强度、焦散亮度 */
  flash: number;
  /** 内部点光强度（照亮金属零件） */
  pointLight: number;
};

/**
 * 原示范片的发光逻辑：每个鼓点在导光圈上放一对反向奔跑的彗星（0.55 s 指数衰减），
 * 螺旋导光从中心流到边缘（0.42 s 走完），闪光 0.12 s 衰减；色相随"年龄"从 A 漂到 B。
 * phase：0～1，左右两件错开半圈（立体声交替）就给 0 和 0.5。
 */
export const glowAt = (t: number, mode: GlowMode, kicks: Kick[], phase = 0): GlowState => {
  const ring: Pulse[] = [];
  const line: Pulse[] = [];
  let base = 0;
  let flash = 0;
  if (mode === "idle") base = 0.008 + 0.012 * (0.5 + 0.5 * Math.sin(t * 2.4));
  if (mode === "beat" || mode === "cruise") {
    const ks = kicks.filter((k) => t >= k.t && t - k.t < 1.6).slice(-3);
    for (const k of ks) {
      const dt = t - k.t;
      const A = (k.big ? 12 : 8) * Math.exp(-dt / 0.55);
      ring.push({ p: 0.25 + phase + dt * 0.6, w: 0.03, a: A, h: clamp(dt * 1.1) }, { p: 0.25 + phase - dt * 0.6, w: -0.03, a: A, h: clamp(dt * 1.1) });
      line.push({ p: dt / 0.42, w: 0.05, a: (k.big ? 12 : 8) * Math.exp(-dt / 0.6), h: clamp(dt * 1.4) });
      flash += (k.big ? 1.6 : 1) * Math.exp(-dt / 0.12);
    }
    base = 0.015 + flash * 0.05;
  }
  if (mode === "cruise") {
    const ph = t * 0.22 + phase;
    ring.push({ p: ph, w: 0.035, a: 9, h: 0.15 }, { p: ph + 0.5, w: 0.035, a: 9, h: 0.8 });
    line.push({ p: (t * 0.7) % 1.3, w: 0.06, a: 6, h: 0.4 });
    base = 0.04 + flash * 0.35;
  }
  const lit = mode === "beat" || mode === "cruise";
  return {
    ring: ring.slice(0, 8),
    line: line.slice(0, 8),
    ringBase: base,
    lineBase: lit ? 0.008 + flash * 0.04 : base * 0.5,
    flash,
    pointLight: lit ? 6 + flash * 90 : 0,
  };
};
