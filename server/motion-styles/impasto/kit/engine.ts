// 调色刀厚涂渲染器的数据层：笔触格式、笔触列表、颜色工具、着色器源码。
// 每一笔都是一个实例化的"笔触"：KNIFE 调色刀 / BRUSH 鬃毛笔 / DAB 厚点 / LINE 细线。
// 第 1 遍把笔触画进 2 倍超采样的两张图：颜色（含覆盖度）和颜料高度；
// 第 2 遍用侧光照高度场（掠射光、湿高光、薄处露画布纹），缩回输出尺寸并调色。见 Shot.tsx。

import SH from "./shaders.json";

export type RGB = [number, number, number];

/** 每笔 20 个 float */
export const F = 20;
export const KNIFE = 0;
export const BRUSH = 1;
export const DAB = 2;
export const LINE = 3;
export type StrokeType = 0 | 1 | 2 | 3;

/** 一笔的参数（单位都是这块画板的场景单位，角度是弧度） */
export interface StrokeSpec {
  x: number;
  y: number;
  /** 方向，弧度 */
  ang?: number;
  /** 沿方向的长度 */
  len: number;
  /** 宽度 */
  wid: number;
  /** 主色 0～1 */
  c?: RGB;
  /** 拖进来的第二种颜色（默认同主色） */
  c2?: RGB;
  /** KNIFE / BRUSH / DAB / LINE，默认 KNIFE */
  type?: number;
  /** 起笔端变窄 0～1（楔形、花瓣） */
  taper?: number;
  /** 弯曲（中段偏移 = bend × len / 4） */
  bend?: number;
  /** 刀口斜切 -0.55～0.55 */
  skew?: number;
  alpha?: number;
  /** 颜料厚度倍数（1 = 正常；雨丝 0.2） */
  hgt?: number;
  /** 这一笔重新铺色的延迟（秒，叠加在 reveal 上） */
  rev?: number;
  /** 这一笔铺上的延迟（秒，叠加在 appear 上） */
  app?: number;
  /** 固定种子：同一笔每帧用同一个种子，颜料才不会"沸腾" */
  seed?: number;
}

let autoSeed = 0;

/** 笔触列表（CPU 端），push 一笔、data() 交给渲染 */
export class Strokes {
  a: Float32Array;
  n = 0;
  constructor(cap = 1024) {
    this.a = new Float32Array(cap * F);
  }
  push(o: StrokeSpec): this {
    if ((this.n + 1) * F > this.a.length) {
      const b = new Float32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    const a = this.a;
    const i = this.n++ * F;
    const c = o.c || [1, 1, 1];
    const c2 = o.c2 || c;
    a[i] = o.x;
    a[i + 1] = o.y;
    a[i + 2] = o.ang || 0;
    a[i + 3] = o.len;
    a[i + 4] = o.wid;
    a[i + 5] = c[0];
    a[i + 6] = c[1];
    a[i + 7] = c[2];
    a[i + 8] = c2[0];
    a[i + 9] = c2[1];
    a[i + 10] = c2[2];
    a[i + 11] = o.seed ?? (autoSeed = (autoSeed + 37.13) % 1000);
    a[i + 12] = o.type ?? KNIFE;
    a[i + 13] = o.rev ?? 0;
    a[i + 14] = o.app ?? 0;
    a[i + 15] = o.alpha ?? 1;
    a[i + 16] = o.hgt ?? 1;
    a[i + 17] = o.bend ?? 0;
    a[i + 18] = o.skew ?? 0;
    a[i + 19] = o.taper ?? 0;
    return this;
  }
  data(): Float32Array {
    return this.a.subarray(0, this.n * F);
  }
  clear(): this {
    this.n = 0;
    return this;
  }
}

// ---- 颜色工具
export const hex = (h: string): RGB => {
  h = h.replace("#", "");
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
};
export const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

// ---- 着色器源码在 shaders.json（GLSL ES 3.00，three 的 RawShaderMaterial 会加 #version）
export const SEGS = 10; // 每笔沿长度分 10 段（笔触可以弯）







export const { STROKE_VS, STROKE_FS, UNDER_VS, UNDER_FS, COMP_VS, COMP_FS } = SH as Record<string, string>;
