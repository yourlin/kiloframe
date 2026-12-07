// engraveShape：任意闭合 SVG 路径 + 光向 → 一个铜版画图形（轮廓 + 顺着形体的排线，按刻版三遍分组）。
// 返回 { ink, shape, tone }；ink 的分组是 `${g}ol`、`${g}h1`、`${g}h2`、`${g}h3`，交给 ink.schedule() 排刻线时间。
import * as B from "./burin";

export type EngraveShapeOpts = {
  /** 放置：B.xf(x, y, 缩放, 旋转)，世界坐标 */
  at?: ReturnType<typeof B.xf>;
  /** 指向光源的方向（屏幕坐标），全片统一左上 [-0.6, -0.7] */
  light?: [number, number];
  /** 第一族排线的间距（世界 px）；约为图形高度的 1/180，小图形不要小于 3 */
  spacing?: number;
  /** 排线最粗（世界 px） */
  wMax?: number;
  /** 轮廓线基准粗细（世界 px） */
  outlineW?: number;
  /** 'hatch'：直排线弯向形体；'contour'：沿形体的等距线 */
  style?: "hatch" | "contour";
  /** 第一族排线的角度（弧度） */
  angle?: number;
  /** 共用一个 Ink（多个图形同一套刻线顺序） */
  ink?: B.Ink;
  /** 分组名前缀 */
  g?: string;
  base?: number;
  seed?: number;
};

export function engraveShape(d: string | { polys: number[][][]; lines?: number[][][]; path: Path2D }, o: EngraveShapeOpts = {}) {
  const { at = B.xf(), light = [-0.6, -0.7], spacing = 4, wMax = 1.6, outlineW = 1.8, style = "hatch", angle = -0.6, ink = new B.Ink(), g = "", base = 0.05, seed = 1 } = o;
  const sh: any = typeof d === "string" ? B.shape(d, at) : d;
  const tone = B.formTone(sh.polys, { light, base });
  ink.group(g + "ol");
  for (const p of sh.polys) B.outline(ink, p, { w: outlineW, light, seed });
  for (const l of sh.lines || []) B.stroke(ink, l, outlineW * 0.8);
  if (style === "contour") {
    ink.group(g + "h1"); B.contourHatch(ink, sh.polys, { spacing, tone, wMax, thr: 0.12, seed });
    ink.group(g + "h2"); B.hatch(ink, sh.polys, { angle, spacing: spacing * 1.15, tone, thr: 0.55, wMax: wMax * 0.8, seed: seed + 1 });
  } else {
    ink.group(g + "h1"); B.hatch(ink, sh.polys, { angle, spacing, tone, thr: 0.12, wMax, seed });
    ink.group(g + "h2"); B.hatch(ink, sh.polys, { angle: angle + 1.05, spacing: spacing * 1.1, tone, thr: 0.5, wMax: wMax * 0.8, seed: seed + 1 });
  }
  ink.group(g + "h3"); B.hatch(ink, sh.polys, { angle: angle - 0.5, spacing: spacing * 1.25, tone, thr: 0.78, wMax: wMax * 0.6, seed: seed + 2 });
  return { ink, shape: sh, tone };
}

/** 刻版三遍的标准排期：轮廓 → 第一族排线 → 交叉排线 → 暗部第三族。t0～t1 秒，prefix 是 engraveShape 的 g（可传多个） */
export function scheduleBuild(ink: B.Ink, t0: number, t1: number, prefixes: string[] = [""], conc = { ol: 2, h: 40 }) {
  const D = t1 - t0, G = (s: string) => prefixes.map((p) => p + s);
  ink.schedule(G("ol"), t0, t0 + 0.37 * D, { conc: conc.ol });
  ink.schedule(G("h1"), t0 + 0.27 * D, t0 + 0.73 * D, { conc: conc.h });
  ink.schedule(G("h2"), t0 + 0.53 * D, t0 + 0.9 * D, { conc: conc.h });
  ink.schedule(G("h3"), t0 + 0.73 * D, t1, { conc: conc.h });
  return ink.build();
}
