// overlay.ts — 屏幕层：传送门漩涡转场、世界标签（像素终端读数）、片名、字幕
// 都画在 screenSpace() 里（短边 = 1080 的设计单位），横竖屏自动排版。
import { seg, back, q, TAU } from "./lib";
import { INK, g, push, pop, translate, rotate, scale, shape, stroke, ell, arc, rr, text, font, pixelText, pixelWidth, screenSpace, screenRect, sw, sh, portrait } from "./toon";
import { portal } from "./worlds";
import { SAFE, safeCenterX } from "../../slate/captions";

/**
 * 传送门漩涡转场：在 tc 时刻漩涡盖满画面，前后各 hw 秒（默认 0.2）。
 * 一镜一个组件时，上一镜在结尾调用 swirlWipe(t, 镜头时长)，下一镜在开头调用 swirlWipe(t, 0)，两半拼起来就是完整的转场。
 * 盖满的那 0.03 秒叠一层浅绿闪白。
 */
export function swirlWipe(t: number, tc: number, hw = .2) {
  const d = Math.abs(t - tc); if (d > hw) return;
  const u = 1 - d / hw, R = 1350 * Math.max(sw(), sh()) / 1920 * Math.pow(u, .6);
  screenSpace(); portal(sw() / 2, sh() / 2, R, t, { open: 1, sx: 1, spin: 2.2 });
  if (d < .03) screenRect("#dcffa8", .7);
}

export type WorldTagOpts = {
  /** 标签底色（每个世界一种，取这个世界的主色） */ bg: string;
  /** 字色（默认白） */ fg?: string;
  /** 打字速度：每秒几个字（默认 40；1 秒内的蒙太奇用 110） */ cps?: number;
};
/**
 * 世界标签：左上角圆角色块 + 粗墨线描边，第一行"▶ 编号"大字逐字打出（光标闪烁），第二行一句描述。
 * from 秒开始出现（0.18 秒弹出，back 2.2），一直显示到镜头结束或你不再调用它。
 */
export function worldTag(t: number, from: number, id: string, desc: string, { bg, fg = "#fff", cps = 40 }: WorldTagOpts) {
  if (t < from) return;
  const u = t - from, n = Math.floor(u * cps), s1 = id.slice(0, n), s2 = desc.slice(0, Math.max(0, n - id.length));
  screenSpace();
  const pr = portrait(), x0 = pr ? 60 : 70, y0 = pr ? sh() * .07 : 62;
  const p = back(seg(t, from, from + .18), 2.2);
  push(); translate(x0, y0); scale(p);
  const w1 = Math.max(pixelWidth("▶ " + id, 54), pixelWidth(desc, 40)) + 60;
  shape(rr(0, 0, Math.max(360, w1), desc ? 118 : 76, 12), { fill: bg, lw: 7 });
  const cur = n < id.length && Math.floor(t * 6) % 2 ? "█" : "";
  pixelText("▶ " + s1 + cur, 24, 38, 54, fg);
  if (desc) pixelText(s2, 26, 88, 40, fg);
  pop();
}

/**
 * 片名美术（画在当前坐标原点）：奶油色超粗黑体 + 品红硬投影 + 粗墨线外框，外面绕一圈倾斜的青色轨道环，
 * 一个小物件（默认咖啡豆）沿环飞（后半圈在字后面、前半圈压在字上），四角四颗黄色四角星闪。
 */
export function titleArt(str: string, t: number, { size = 150, orbiter = "bean", maxW = 1200 }: { size?: number; orbiter?: "bean" | "star" | "none"; maxW?: number } = {}) {
  const gg = g();
  gg.save(); gg.font = font(900, size); const tw = gg.measureText(str).width; gg.restore();
  const fs = tw > maxW ? size * maxW / tw : size, w = Math.min(tw, maxW);
  const orb = t * 1.6, rx = w / 2 + 70, ry = fs * .62;
  const ring = (a0: number, a1: number, lw: number) => { const P = arc(0, 6, rx, ry, a0, a1, 40); stroke(P, lw + 12, { boil: .5 }); stroke(P, lw, { line: "#5ee6ff", boil: .5 }); };
  const bean = () => {
    if (orbiter === "none") return;
    const bx = Math.cos(orb) * rx, by = 6 + Math.sin(orb) * ry; push(); translate(bx, by); rotate(orb + 1.2);
    if (orbiter === "bean") { shape(ell(0, 0, 26, 18), { fill: "#8a4b2a", lw: 6 }); stroke([[-18, 3], [0, -3], [18, 3]], 4); }
    else star(0, 0, 22);
    pop();
  };
  rotate(-.05);
  push(); rotate(.12); ring(Math.PI, TAU, 9); if (Math.sin(orb) < 0) bean(); pop();
  text(str, 12, 12, { font: font(900, fs), fill: "#ff4fa3", outlineW: 22, outlineCol: INK });
  text(str, 0, 0, { font: font(900, fs), fill: "#fff3d6", outlineW: 22, outlineCol: INK });
  push(); rotate(.12); ring(0, Math.PI, 9); if (Math.sin(orb) >= 0) bean(); pop();
  const sx = rx + 40, syy = ry + 30;
  [[-sx, -syy * .9], [sx, -syy * .8], [-sx * .7, syy], [sx * .8, syy]].forEach(([x, y], i) => star(x, y, 16 + 10 * Math.sin(t * 5 + i * 1.7)));
}
/** 四角星（黄色、墨线描边） */
export function star(x: number, y: number, r: number, fill = "#ffe066") {
  shape([[x, y - r], [x + r * .28, y - r * .28], [x + r, y], [x + r * .28, y + r * .28], [x, y + r], [x - r * .28, y + r * .28], [x - r, y], [x - r * .28, y - r * .28]], { fill, lw: 5 });
}
/**
 * 片名卡：t0 起按 12fps 步进弹出（0.25 秒，back 2.4，有过冲），t1 前 0.2 秒横向收掉。
 * 横屏在画面上方 18% 处，竖屏在 22% 处；at 可以改位置（设计单位）。
 */
export function titleCard(str: string, t: number, t0: number, t1: number, o: { size?: number; orbiter?: "bean" | "star" | "none"; at?: number[] } = {}) {
  if (t < t0 || t >= t1) return;
  const u = seg(q(t), t0, t0 + .25), s = u < 1 ? back(u, 2.4) : 1, out = 1 - seg(t, t1 - .2, t1);
  screenSpace();
  const at = o.at || [sw() / 2, portrait() ? sh() * .22 : sh() * .18];
  translate(at[0], at[1]); scale(Math.max(.001, s * out), Math.max(.001, s));
  titleArt(str, t, { size: o.size, orbiter: o.orbiter, maxW: sw() - 260 });
}

export type Caption = { text: string; from: number; to: number; who?: string };
export type CaptionStyle = {
  /** 说话人 → 名牌颜色（取角色服装的主色）；不在表里的用墨色 */ colors?: Record<string, string>;
  /** 名牌上显示的名字（默认就是 who） */ names?: Record<string, string>;
};
const wrap = (str: string, maxW: number, px: number) => {
  const gg = g(); gg.save(); gg.font = font(900, px);
  const fits = gg.measureText(str).width <= maxW; gg.restore();
  if (fits) return [str];
  const mid = str.length / 2; let best = -1;
  for (let i = 1; i < str.length - 1; i++) if (/[\s，、,；;：:—]/.test(str[i]) && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  if (best < 0 || Math.abs(best - mid) > str.length * .3) best = Math.round(mid);
  const a = str.slice(0, best + (/\s/.test(str[best]) ? 0 : 1)).trim(), b = str.slice(best + 1).trim();
  return [a, b];
};
/**
 * 字幕（画在画布最上层）：底部居中，超粗黑体白字 + 11px 墨线外框，左边一个说话人名牌（角色色、描边也在 boil）。
 * 位置常驻，换句只换字（不做进出场）。同时有两句时叠两行，旧的一句 70% 透明度。
 * 横屏宽于 1300 折两行；竖屏宽于 900 折两行，字幕带在底部往上 300 处。
 */
export function drawCaptions(t: number, caps: Caption[], { colors = {}, names = {} }: CaptionStyle = {}) {
  const gg = g();
  const act = caps.filter((c) => t >= c.from && t < c.to).slice(-2);
  if (!act.length) return;
  const pr = portrait(), px = pr ? 54 : 50, maxW = pr ? 900 : 1300;
  // Short-video safe zone: SAFE is frame pixels, this layer draws in design units (frame / k)
  const k = gg.canvas.width / sw(), zoned = SAFE.left + SAFE.right > 0;
  const cap = zoned ? sw() - (SAFE.left + SAFE.right) / k - 24 : Infinity, cx = zoned ? safeCenterX(gg.canvas.width) / k : sw() / 2;
  let y = Math.min(pr ? sh() - 300 : sh() - 92, SAFE.bottom ? sh() - SAFE.bottom / k - 24 - px * 0.6 : Infinity);
  for (let i = act.length - 1; i >= 0; i--) {
    const c = act[i], a = i === act.length - 1 ? 1 : .7;
    const name = c.who ? (names[c.who] ?? c.who) : ""; gg.save(); gg.font = font(900, 26); const nw = name ? gg.measureText(name).width + 34 : 0; gg.restore();
    const gap = name ? 22 : 0, lines = wrap(c.text.replace(/[。，]$/, ""), Math.min(maxW, cap - nw - gap), px);
    screenSpace();
    gg.save(); gg.font = font(900, px); const tw = Math.max(...lines.map((l) => gg.measureText(l).width)); gg.restore();
    const total = nw + gap + tw, x0 = cx - total / 2, y0 = y - (lines.length - 1) * 66;
    gg.globalAlpha = a;
    if (name) {
      push(); translate(x0, y0 - 4);
      shape(rr(0, -22, nw, 44, 14), { fill: colors[c.who] || INK, lw: 5 });
      text(name, nw / 2, 1, { font: font(900, 26), fill: "#fff" });
      pop();
    }
    lines.forEach((l, k) => text(l, x0 + nw + gap, y0 + k * 66, { font: font(900, px), fill: "#fff", align: "left", outlineW: 11 }));
    gg.globalAlpha = 1;
    y = y0 - 84;
  }
}
