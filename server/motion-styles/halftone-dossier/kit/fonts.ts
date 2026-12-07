// 字体就绪和文字测量。只用系统的 Noto Sans CJK SC；模块加载时 delayRender，字体就绪前不截帧。
import { continueRender, delayRender } from "remotion";
import type React from "react";
import { FONT, ROLE, TypeRole } from "./theme";

let ready = false;
async function load() {
  if (typeof document === "undefined") return;
  const s = "案卷罪状档案综上所述结论0123456789ABCabc:：。，！？";
  await Promise.all([700, 900].map((w) => document.fonts.load(`${w} 50px ${FONT.family}`, s)));
  await document.fonts.ready;
}
if (typeof document !== "undefined") {
  const h = delayRender("加载 Noto Sans CJK SC");
  load()
    .catch(() => undefined)
    .finally(() => {
      ready = true;
      cache.clear();
      continueRender(h);
    });
}

const cache = new Map<string, number>();
let ctx: CanvasRenderingContext2D | null = null;
/** 一段文字的宽度（px），不含字距 */
export function textWidth(s: string, size: number, weight = 900): number {
  const key = `${weight}|${size}|${s}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let w: number;
  if (typeof document !== "undefined") {
    if (!ctx) ctx = document.createElement("canvas").getContext("2d");
    ctx!.font = `${weight} ${size}px ${FONT.family}`;
    w = ctx!.measureText(s).width;
  } else {
    w = [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e80 ? 1 : 0.58), 0) * size;
  }
  if (ready) cache.set(key, w);
  return w;
}
/** 按文字角色测宽度（含字距） */
export function roleWidth(s: string, size: number, role: TypeRole = "headline"): number {
  const r = ROLE[role];
  const n = [...s].length;
  return textWidth(s, size, r.weight) + r.ls * size * Math.max(0, n - 1) + r.round * size;
}
/** SVG <text> 的字体属性（按角色） */
export function roleAttrs(role: TypeRole, size: number, fill: string) {
  const r = ROLE[role];
  return {
    fontFamily: FONT.family,
    fontWeight: r.weight,
    fontSize: size,
    fill,
    style: r.tabular ? ({ fontVariantNumeric: "tabular-nums" } as React.CSSProperties) : undefined,
    ...(r.round > 0
      ? { stroke: fill, strokeWidth: size * r.round, strokeLinejoin: "round" as const, paintOrder: "stroke" }
      : {}),
  };
}
