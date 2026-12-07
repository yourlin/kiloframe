// ui.ts — RPG 界面：窗口（三种色深皮肤）、对话框 = 字幕、战报窗、手形光标菜单、存档位列表、状态栏、
// 存档进度 / SAVE COMPLETE、升级、获得道具。全部画进帧缓冲，跟着画面一起过查找表。
import { C, FB, GBI, Idx, Lut, Region, Spr, T, clamp, cyc, eo, layer, sprFromRows } from "./px";
import { text, textW, wrap, lineH, hasCJK } from "./font";

/** 窗口皮肤：snes = 16-bit 蓝色渐变 + 墨/白/银三层圆角边；nes = 8-bit 黑底白框；gb = 4 色浅底深框 */
export type Skin = "snes" | "nes" | "gb";

/** 窗口 */
export function win(fb: FB, x: number, y: number, w: number, h: number, skin: Skin = "snes") {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  if (skin === "gb") {
    const [K, D, , Wt] = GBI;
    fb.rect(x + 1, y, w - 2, h, K); fb.rect(x, y + 1, w, h - 2, K);
    fb.rect(x + 1, y + 1, w - 2, h - 2, D); fb.rect(x + 2, y + 2, w - 4, h - 4, Wt);
    return;
  }
  if (skin === "nes") {
    fb.rect(x + 1, y, w - 2, h, C.ink); fb.rect(x, y + 1, w, h - 2, C.ink);
    fb.rect(x + 2, y + 2, w - 4, h - 4, C.white); fb.rect(x + 4, y + 4, w - 8, h - 8, C.ink);
    fb.px(x + 2, y + 2, C.ink); fb.px(x + w - 3, y + 2, C.ink); fb.px(x + 2, y + h - 3, C.ink); fb.px(x + w - 3, y + h - 3, C.ink);
    return;
  }
  fb.rect(x + 2, y, w - 4, h, C.ink); fb.rect(x, y + 2, w, h - 4, C.ink); fb.rect(x + 1, y + 1, w - 2, h - 2, C.ink);
  fb.rect(x + 2, y + 1, w - 4, h - 2, C.white); fb.rect(x + 1, y + 2, w - 2, h - 4, C.white);
  fb.rect(x + 2, y + 2, w - 4, h - 4, C.silver);
  fb.gradV(x + 3, y + 3, w - 6, h - 6, [C.blue, C.navy, C.navy, C.night]);
  fb.hline(x + 3, x + w - 4, y + 3, C.blue);
}
const skinText = (skin: Skin) => (skin === "gb" ? GBI[0] : C.white);
const skinShadow = (skin: Skin) => (skin === "snes" ? C.night : null);

// —— 对话框（就是字幕）——
export type DialogOpts = {
  /** 皮肤，跟年代走 */
  skin?: Skin;
  /** 左侧 32×32 头像（portraitHero(...) 等），null 不要 */
  portrait?: Spr | null;
  /** 名字牌（可选，画在框的左上边上） */
  name?: string;
  text: string;
  /** 从开始打字起的秒数（<0 只画空框） */
  t: number;
  /** 打字速度，字/秒。默认：中文 14、拉丁 40（8-bit 皮肤 ×0.75） */
  cps?: number;
  /** 框的位置，默认贴底：x 8、宽 = 画面宽 − 16、高 ≥ 42 */
  x?: number; y?: number; w?: number;
  /** 不给 y 时框底离画面底的原生像素（默认 gb 2、其他 4；安全区由 PixelStage 填） */
  bottom?: number;
  /** 框出现时的展开动画（t 从 0 起 OPEN 秒：从中线向上下按整数像素长开，长开以后才开始打字）；常驻的字幕框传 false */
  open?: boolean;
};
/** 窗口展开用时（秒）：一帧弹出来看着像卡，0.25 秒（7～8 帧）是 16-bit 游戏开窗的手感 */
export const OPEN = 0.25;
/** 画对话框；返回框的矩形和打到第几个字 */
export function dialog(fb: FB, o: DialogOpts) {
  const skin = o.skin || "snes", gb = skin === "gb";
  const X = o.x ?? (gb ? 3 : 8), Wd = o.w ?? fb.w - 2 * X;
  let tx = X + (gb ? 6 : 10);
  const p = o.portrait;
  if (p) tx = X + 5 + p.w + 7;
  const lines = wrap(o.text, X + Wd - tx - 10);
  const lh = lineH(o.text), cjk = hasCJK(o.text);
  const Hd = Math.max(gb ? 26 : 42, lines.length * lh + (cjk ? 16 : 14));
  const Y = o.y ?? fb.h - Hd - Math.max(gb ? 2 : 4, o.bottom ?? 0);
  // 展开：高度从 6 像素长到 Hd（easeOut、整数像素），框的中线不动；没长开前不画头像和字
  const opening = o.open !== false && o.t >= 0 && o.t < OPEN;
  if (opening) {
    const h = Math.max(6, Math.round(Hd * eo(clamp(o.t / OPEN, 0, 1))));
    win(fb, X, Y + Math.round((Hd - h) / 2), Wd, h, skin);
    return { x: X, y: Y, w: Wd, h: Hd, n: 0, total: [...o.text].length };
  }
  const tt = o.open !== false && o.t >= 0 ? o.t - OPEN : o.t; // 打字时间从长开以后算
  win(fb, X, Y, Wd, Hd, skin);
  if (p) {
    const px = X + 5, py = Y + Math.round((Hd - p.h) / 2);
    if (skin === "snes") { fb.rect(px - 1, py - 1, p.w + 2, p.h + 2, C.ink); fb.gradV(px, py, p.w, p.h, [C.navy, C.night]); }
    fb.blit(p, px, py);
  }
  if (o.name) {
    const nw = textW(o.name) + 12, ny = Y - 9;
    win(fb, X + 6, ny, nw, lineH(o.name) + 6, skin);
    text(fb, o.name, X + 12, ny + (hasCJK(o.name) ? 5 : 3), skin === "gb" ? GBI[0] : C.yellow, skinShadow(skin));
  }
  const cps = o.cps ?? (cjk ? 14 : 40) * (skin === "nes" ? 0.75 : 1);
  const n = Math.max(0, Math.floor(tt * cps));
  const total = [...o.text].length;
  const col = skinText(skin), sh = skinShadow(skin);
  const y0 = Y + (cjk ? 10 : gb ? 5 : 9);
  let used = 0;
  lines.forEach((ln, i) => {
    const chars = [...ln];
    const vis = chars.slice(0, Math.max(0, n - used)).join("");
    used += chars.length;
    text(fb, vis, tx, y0 + i * lh, col, sh);
  });
  if (n >= total && tt >= 0 && cyc(tt, 3, 2) === 0) text(fb, "▼", X + Wd - (gb ? 10 : 14), Y + Hd - (gb ? 10 : 12), gb ? GBI[1] : C.white);
  return { x: X, y: Y, w: Wd, h: Hd, n: Math.min(n, total), total };
}

/** 字幕分句（和 captionsOf() 的格式一样，秒） */
export type Caption = { text: string; from: number; to: number };
export type CaptionOpts = Omit<DialogOpts, "text" | "t"> & {
  /**
   * 字幕框常驻（句与句之间也画空框）。默认：第一句起常驻，最后一句说完 0.6 秒后消失（镜头末帧会在跨镜转场里被定住，框不能留在上面）；
   * true = 留到镜头结束（只给单镜预览用）；false = 每句单独弹出
   */
  persistent?: boolean;
  /** 字幕框单独用这张表（比如画面褪色时字幕保持 LUT.full），null = 跟画面 */
  lut?: Lut | null;
};
/** 字幕：框常驻、只换字、逐字打出（一句结束后 ▼ 闪烁）。返回框的区域（给 Region 换表用） */
export function captionBox(fb: FB, caps: Caption[], t: number, o: CaptionOpts = {}): Region | null {
  const cur = caps.find((c) => t >= c.from && t < c.to) || null;
  if (!cur && o.persistent === false) return null;
  if (!caps.length) return null;
  const first = caps[0].from, lastTo = caps[caps.length - 1].to;
  if (!cur && o.persistent !== true && (t < first || t > lastTo + 0.6)) return null;
  // 框常驻只换字：只有第一句（或不常驻时每一句）出现时做展开动画
  const r = dialog(fb, { ...o, text: cur ? cur.text : "", t: cur ? t - cur.from - 0.1 : -1, open: o.persistent === false || (!!cur && cur.from === first) });
  return o.lut ? { x: r.x, y: r.y, w: r.w, h: r.h, lut: o.lut } : null;
}

/** 顶部战报窗（"史莱姆使用了冲撞！"）：宽 ≥ 120，逐字 45 字/秒（中文 18） */
export function battleMsg(fb: FB, s: string, t: number, skin: Skin = "snes") {
  const cjk = hasCJK(s), w = Math.max(120, textW(s) + 24), h = cjk ? 20 : 17, x = Math.round((fb.w - w) / 2);
  if (t >= 0 && t < OPEN * 0.8) {  // 0.2 秒从中线长开（整数像素），长开再出字
    const hh = Math.max(4, Math.round(h * eo(clamp(t / (OPEN * 0.8), 0, 1))));
    win(fb, x, 4 + Math.round((h - hh) / 2), w, hh, skin);
    return;
  }
  win(fb, x, 4, w, h, skin);
  const n = Math.floor((t - OPEN * 0.8) * (cjk ? 18 : 45));
  text(fb, [...s].slice(0, n).join(""), x + Math.round((w - textW(s)) / 2), cjk ? 11 : 9, skinText(skin), skinShadow(skin));
}

// —— 手形光标 ——
const HAND = sprFromRows([".kk......", "kwwk.....", "kwwwkkkk.", "kwwwwwwwk", "kwwwwkkk.", "kwwwwk...", ".kkkk...."], { k: C.ink, w: C.white });
/** 手形光标：4 fps 上下 1 px 晃；bob=false 停住（角色犹豫时停） */
export function hand(fb: FB, x: number, y: number, t: number, bob = true) { fb.blit(HAND, x + (bob && cyc(t, 4, 2) ? 1 : 0), y); }

export type MenuItem = string | { label: string; dim?: boolean };
/**
 * 菜单：窗口 + 选项 + 手形光标。cursor 行号（可以是小数 = 移动中，按整数像素插值）；
 * pressed：选中那一行变黄、光标停住。宽度自动。返回窗口矩形
 */
export function menu(fb: FB, x: number, y: number, items: MenuItem[], cursor: number, t: number, o: { pressed?: boolean; bob?: boolean; skin?: Skin; w?: number } = {}) {
  const its = items.map((it) => (typeof it === "string" ? { label: it } : it));
  const cjk = its.some((i) => hasCJK(i.label)), rh = cjk ? 14 : 12;
  const w = o.w ?? Math.max(...its.map((i) => textW(i.label))) + 30, h = its.length * rh + 10;
  win(fb, x, y, w, h, o.skin || "snes");
  its.forEach((it, i) => {
    const sel = Math.round(cursor) === i;
    text(fb, it.label, x + 20, y + 8 + i * rh + (cjk ? 1 : 0), it.dim ? C.slate : sel && o.pressed ? C.yellow : sel ? C.white : C.steel, it.dim ? null : C.night);
  });
  hand(fb, x + 7, Math.round(y + 8 + cursor * rh), t, (o.bob ?? true) && !o.pressed);
  return { x, y, w, h };
}
/** SAVE / QUIT 小菜单（旧版原样） */
export function saveMenu(fb: FB, x: number, y: number, t: number, pressed = false) { menu(fb, x, y, ["SAVE", "QUIT"], 0, t, { pressed, w: 56 }); }

// —— 迷你头像 7×7（存档位里的队伍）——
const HEADA = sprFromRows(["..kkk..", ".khhhk.", "khhhhhk", "khfffhk", "kfefefk", ".kfffk.", "..kkk.."], { k: C.ink, h: C.dbrown, f: C.skin, e: C.ink });
const HEADW = sprFromRows(["..kkk..", ".khhhk.", "khhhhhk", "khfffhk", "hfefefh", "hkfffkh", "h.kkk.h"], { k: C.ink, h: C.rust, f: C.skin, e: C.ink });
export const miniHeads = { hero: HEADA, mage: HEADW };

// —— 存档位列表 ——
export type SaveFile = {
  label: string; place: string; time: string;
  /** 画 40×22 的缩略图 */
  thumb: (fb: FB, x: number, y: number) => void;
  /** 这一格缩略图用的查找表（回忆保有自己的色深） */
  lut: Lut;
  /** 队伍小头像，默认两个 */
  heads?: Spr[];
};
export const LIST = { x: 4, y: 6, w: 176, rowH: 27, thumbW: 40, thumbH: 22 };
/**
 * 存档位列表（"SELECT A FILE"）。cursor 行号（小数 = 移动中）；最后一行是 NEW FILE（虚线框）。
 * 返回缩略图区域 Region[]（交给 PixelStage 的 regions，按区域换表）
 */
export function fileList(fb: FB, files: SaveFile[], cursor: number, t: number, o: { bob?: boolean; title?: string; newLabel?: string; newThumb?: ((fb: FB, x: number, y: number) => void) | null; newLut?: Lut; x?: number; y?: number; w?: number } = {}): Region[] {
  const x = o.x ?? LIST.x, y = o.y ?? LIST.y, w = o.w ?? LIST.w, rowH = LIST.rowH, h = 16 + rowH * (files.length + 1) + 2;
  win(fb, x, y, w, h);
  text(fb, o.title || "SELECT A FILE", x + 10, y + 6, C.yellow, C.night);
  const regions: Region[] = [];
  files.forEach((f, i) => {
    const ry = y + 17 + i * rowH, tx = x + 20;
    fb.rect(tx - 1, ry - 1, LIST.thumbW + 2, LIST.thumbH + 2, C.ink);
    f.thumb(fb, tx, ry);
    regions.push({ x: tx, y: ry, w: LIST.thumbW, h: LIST.thumbH, lut: f.lut });
    const sel = Math.round(cursor) === i;
    text(fb, f.label, tx + 46, ry + 2, sel ? C.yellow : C.silver, C.night);
    text(fb, f.place, tx + 46 + textW(f.label) + 6, ry + 2, sel ? C.white : C.steel, C.night);
    text(fb, f.time, tx + 46, ry + 13, C.steel, C.night);
    const hx = tx + 46 + textW(f.time) + 8, heads = f.heads || [HEADA, HEADW];
    heads.forEach((hd, k) => fb.blit(hd, hx + k * 9, ry + 13));
    regions.push({ x: hx, y: ry + 13, w: heads.length * 9, h: 7, lut: f.lut });
  });
  const ny = y + 17 + files.length * rowH, tx = x + 20;
  for (let i = 0; i < LIST.thumbW + 2; i += 2) { fb.px(tx - 1 + i, ny - 1, C.steel); fb.px(tx - 1 + i, ny + LIST.thumbH, C.steel); }
  for (let j = 0; j < LIST.thumbH + 2; j += 2) { fb.px(tx - 1, ny - 1 + j, C.steel); fb.px(tx + LIST.thumbW, ny - 1 + j, C.steel); }
  if (o.newThumb) { o.newThumb(fb, tx, ny); if (o.newLut) regions.push({ x: tx, y: ny, w: LIST.thumbW, h: LIST.thumbH, lut: o.newLut }); }
  const selN = Math.round(cursor) === files.length;
  text(fb, o.newLabel || "NEW FILE", tx + 46, ny + 7, selN ? C.yellow : C.silver, C.night);
  hand(fb, x + 5, Math.round(y + 17 + cursor * rowH + 7), t, o.bob ?? true);
  return regions;
}

// —— 状态栏 ——
/** 一条数值条：标签 + 墨框 + 上下两色填充（亮色在上） */
export function bar(fb: FB, x: number, y: number, lab: string, f: number, c1: Idx = C.lime, c2: Idx = C.green, bw = 56) {
  text(fb, lab, x, y, C.silver, C.night);
  const bx = x + 14; fb.rect(bx - 1, y, bw + 2, 6, C.ink); fb.rect(bx, y + 1, bw, 4, C.night);
  const fw = Math.round(bw * clamp(f, 0, 1)); fb.rect(bx, y + 1, fw, 2, c1); fb.rect(bx, y + 3, fw, 2, c2);
}
export type StatusRow = { name: string; lv?: number; hp?: [number, number]; mp?: [number, number]; ko?: boolean };
/** 队伍状态窗：每人一行名字 + LV + HP/MP 条；ko = 名字变灰、条变 "---"（不用一个字就讲了离开） */
export function statusWin(fb: FB, x: number, y: number, rows: StatusRow[], w = 150) {
  const rh = 18, h = rows.length * rh + 2;
  win(fb, x, y, w, h);
  rows.forEach((r, i) => {
    const ry = y + 7 + i * rh, col = r.ko ? C.slate : C.white, sh = r.ko ? null : C.night;
    text(fb, r.name, x + 8, ry, col, sh);
    if (r.lv !== undefined) text(fb, "LV " + r.lv, x + 38, ry, r.ko ? C.slate : C.steel, sh);
    if (r.ko) { text(fb, "---", x + 90, ry, C.slate, null); return; }
    if (r.hp) bar(fb, x + 72, ry, "HP", r.hp[0] / r.hp[1], r.hp[0] / r.hp[1] < 0.25 ? C.red : C.lime, r.hp[0] / r.hp[1] < 0.25 ? C.crimson : C.green, w - 94);
    if (r.mp) bar(fb, x + 72, ry + 8, "MP", r.mp[0] / r.mp[1], C.cyan, C.blue, w - 94);
  });
  return { x, y, w, h };
}
/** 存档进度：SAVING... + 青色进度条（f 0..1） */
export function savingWin(fb: FB, f: number, t: number, x = 184, y = 70) {
  const w = 128, h = 30;
  win(fb, x, y, w, h);
  text(fb, "SAVING" + "...".slice(0, 1 + cyc(t, 4, 3)), x + 10, y + 7, C.white, C.night);
  fb.rect(x + 10, y + 18, w - 20, 5, C.ink); fb.rect(x + 11, y + 19, Math.round((w - 22) * clamp(f, 0, 1)), 3, C.cyan);
}
/** 两颗像素闪光星（6 fps 三帧：十字 / 单点 / 灭） */
export function sparkle(fb: FB, sx: number, sy: number, t: number, ph = 0, col: Idx = C.yellow) {
  const k = cyc(t + ph, 6, 3); if (k === 2) return;
  fb.px(sx, sy, C.white);
  if (k === 0) { fb.px(sx - 1, sy, col); fb.px(sx + 1, sy, col); fb.px(sx, sy - 1, col); fb.px(sx, sy + 1, col); }
}
/** SAVE COMPLETE（或任意完成字样）：前 0.8 秒白黄闪，两颗闪光星 */
export function saveCompleteWin(fb: FB, t: number, label = "SAVE COMPLETE", x = 184, y = 70) {
  const w = Math.max(128, textW(label) + 24), h = 30;
  win(fb, x, y, w, h);
  const tw = textW(label);
  text(fb, label, x + Math.round((w - tw) / 2), y + 12, cyc(t, 6, 4) === 0 && t < 0.8 ? C.white : C.yellow, C.night);
  sparkle(fb, x + 8, y + 8, t, 0); sparkle(fb, x + w - 10, y + h - 9, t, 0.4);
}
/** 获得道具：屏幕中央一条窗口 "获得了 X！"，图标在左，0.3 秒滑入（从上方），两颗闪光 */
export function itemGet(fb: FB, label: string, t: number, icon: Spr | null = null) {
  const cjk = hasCJK(label), w = textW(label) + (icon ? icon.w + 30 : 24), h = Math.max(cjk ? 24 : 20, (icon?.h || 0) + 8);
  const x = Math.round((fb.w - w) / 2), y0 = Math.round(fb.h * 0.3), y = Math.round(y0 - 40 * (1 - eo(clamp(t / 0.3, 0, 1))));
  win(fb, x, y, w, h);
  let tx = x + 12;
  if (icon) { fb.blit(icon, x + 10, y + Math.round((h - icon.h) / 2)); tx = x + icon.w + 18; }
  text(fb, label, tx, y + Math.round(h / 2) - 3, C.yellow, C.night);
  sparkle(fb, x + 4, y + 3, t, 0); sparkle(fb, x + w - 5, y + h - 4, t, 0.4);
}
export type Stat = { label: string; from: number; to: number };
/**
 * 升级窗：标题（默认 LEVEL UP!）黄白闪，数值从 from 逐个跳到 to（每项错开 0.25 秒、每项 0.4 秒数完），
 * 涨了的数字后面出现绿色 ▲+n。返回窗口矩形
 */
export function levelUp(fb: FB, x: number, y: number, stats: Stat[], t: number, title = "LEVEL UP!", w = 150) {
  const cjk = stats.some((s) => hasCJK(s.label)), rh = cjk ? 14 : 11, h = 22 + stats.length * rh;
  win(fb, x, y, w, h);
  text(fb, title, x + Math.round((w - textW(title)) / 2), y + 7, cyc(t, 6, 2) === 0 && t < 1 ? C.white : C.yellow, C.night);
  stats.forEach((s, i) => {
    const ry = y + 20 + i * rh, u = clamp((t - 0.3 - i * 0.25) / 0.4, 0, 1), v = Math.round(s.from + (s.to - s.from) * u);
    text(fb, s.label, x + 10, ry, C.silver, C.night);
    const vs = String(v); text(fb, vs, x + w - 46 - textW(vs), ry, C.white, C.night);
    if (u >= 1 && s.to > s.from) text(fb, "+" + (s.to - s.from), x + w - 36, ry, C.lime, C.night);
  });
  return { x, y, w, h };
}
/** 把一个窗口从屏外滑进来：先画进透明层，再按整数像素偏移拷回（0.3 秒 easeOut）。dir：从哪边进 */
export function slideIn(fb: FB, t: number, draw: (layer: FB) => void, dir: "left" | "top" | "right" | "bottom" = "left", dist = 190, dur = 0.3) {
  const L = layer(fb.w, fb.h); draw(L);
  const k = Math.round(dist * (1 - eo(clamp(t / dur, 0, 1))));
  const dx = dir === "left" ? -k : dir === "right" ? k : 0, dy = dir === "top" ? -k : dir === "bottom" ? k : 0;
  fb.copy(L, 0, 0, fb.w, fb.h, dx, dy);
  return { dx, dy };
}
