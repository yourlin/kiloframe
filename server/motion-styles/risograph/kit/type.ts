// 字是印出来的：标题、副标题、字幕都画在版上，跟着套色错位、带墨粒。
import { g, W, H, rrect, text, font, measure, over } from "./plate";
import type { Dens } from "./theme";
import { eo, seg } from "./ease";
import { SAFE, safeCenterX } from "../../slate/captions";

/** 滚筒刷出的标题：at 秒起从左往右揭开（dur 默认 0.45 s，easeOutCubic），out 秒在拍点上直接撤（印品不淡出） */
export function wipeTitle(s: string, x: number, y: number, o: { t: number; at: number; out?: number; size: number; weight?: number; c?: Dens; track?: number; align?: CanvasTextAlign; dur?: number }) {
  if (o.t < o.at || (o.out != null && o.t >= o.out)) return;
  const f = font(o.weight ?? 900, o.size), tr = o.track ?? o.size * 0.03, al = o.align ?? "center";
  const w = measure(s, f, tr), x0 = al === "center" ? x - w / 2 : al === "right" ? x - w : x;
  const k = eo(seg(o.t, o.at, o.at + (o.dur ?? 0.45)));
  g.save(); g.beginPath(); g.rect(x0 - 40, 0, (w + 80) * k, H); g.clip();
  text(s, x, y, f, o.c || [1, 0, 0], al, "alphabetic", tr);
  g.restore();
}

/** 双版叠打：同一行字在两块版上各印一次、错开 off px（1080p 下 10 px 左右）。叠在一起的地方是两墨的混色 */
export function doubleHit(s: string, x: number, y: number, o: { size: number; weight?: number; a?: Dens; b?: Dens; off?: number; track?: number; align?: CanvasTextAlign }) {
  const f = font(o.weight ?? 900, o.size), off = o.off ?? 10, tr = o.track ?? o.size * 0.03, al = o.align ?? "center";
  text(s, x + off / 2, y + off * 0.2, f, o.b || [0, 0, 1], al, "alphabetic", tr);
  over(() => text(s, x - off / 2, y - off * 0.2, f, o.a || [0.85, 0, 0], al, "alphabetic", tr));
}

/** 字幕分句（秒），和 captionsOf() 的格式一样 */
export type Caption = { text: string; from: number; to: number };

/**
 * 字幕：纸白挖空条（零墨，6 px 圆角）+ 版1 上的字，Noto Sans CJK SC 500，字号 = 画面高 3.9%（横屏 42 px）。
 * 条在整镜里常驻（宽度取本镜最长一句），只换字；条的边缘会跟着套色错位带出彩边。
 * 在 draw 回调最后调用（字幕永远在最上层）。竖屏时条在画面高 78% 处，横屏在 92.6% 处。
 */
export function captions(t: number, caps: Caption[], o: { c?: Dens; size?: number; y?: number; maxW?: number } = {}) {
  if (!caps.length) return;
  const portrait = H > W;
  const size = o.size ?? Math.round((portrait ? W * 0.05 : H * 0.039));
  const f = font(500, size), tr = size * 0.012;
  const u = Math.min(W, H) / 1080;
  const maxW = Math.min(o.maxW ?? W * (portrait ? 0.86 : 0.8), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity);
  const lines = (s: string) => wrap(s, f, tr, maxW - size * 1.5);
  let bw = 0, nl = 1;
  for (const c of caps) { const ls = lines(c.text); nl = Math.max(nl, ls.length); for (const l of ls) bw = Math.max(bw, measure(l, f, tr)); }
  bw += size * 1.5;
  const lh = size * 1.45, bh = nl * lh + size * 0.55;
  // Above a short-video app's bottom UI when a safe zone is set
  const cy0 = o.y ?? H * (portrait ? 0.78 : 0.926);
  const cy = SAFE.bottom ? Math.min(cy0, H - SAFE.bottom - 24 * u - bh / 2) : cy0;
  const cx = safeCenterX(W);
  rrect(cx - bw / 2, cy - bh / 2, bw, bh, 6 * Math.min(W, H) / 1080, [0, 0, 0]);
  const cur = caps.find((c) => t >= c.from && t < c.to);
  if (!cur) return;
  const ls = lines(cur.text);
  ls.forEach((l, i) => text(l, cx, cy + (i - (ls.length - 1) / 2) * lh, f, o.c || [1, 0, 0], "center", "middle", tr));
}

function wrap(s: string, f: string, tr: number, max: number) {
  const out: string[] = []; let cur = "";
  for (const ch of s) { if (measure(cur + ch, f, tr) > max && cur) { out.push(cur); cur = ch; } else cur += ch; }
  if (cur) out.push(cur);
  return out;
}
