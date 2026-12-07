// 程序化贴图（Canvas2D，带种子，确定性）：墙纸、地面、吊顶、灯格栅、告示纸、软木板、信号灯牌、插座、剪影。
// 不依赖外部图片。告示纸要在字体就绪后画（见 fonts.ts）。
import * as THREE from "three";
import { mulberry } from "./util";
import { cn } from "./fonts";
import type { Venue } from "./theme";

const cv = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
function tex(c: HTMLCanvasElement, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
const rgba = (c: [number, number, number], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  return `rgb(${Math.round(Math.min(255, c.r * 255 * k))},${Math.round(Math.min(255, c.g * 255 * k))},${Math.round(Math.min(255, c.b * 255 * k))})`;
}
/** 纸 / 布的底噪：大量半透明小点 */
function grain(x: CanvasRenderingContext2D, w: number, h: number, n: number, a: number, R: () => number, cols: string[]) {
  for (let i = 0; i < n; i++) {
    x.fillStyle = cols[Math.floor(R() * cols.length)];
    x.globalAlpha = a * (0.3 + R() * 0.7);
    const s = 1 + R() * 2;
    x.fillRect(R() * w, R() * h, s, s);
  }
  x.globalAlpha = 1;
}

/** 墙纸：一张贴图 = 0.53 m 宽（一幅）× 0.53 m 高，竖向重复。办公款 = 暖底 + 双细竖线 + 菱形列（实心/空心交替） */
export function wallpaper(v: Venue) {
  const S = 512;
  const c = cv(S, S);
  const x = c.getContext("2d")!;
  const R = mulberry(11);
  x.fillStyle = v.wall;
  x.fillRect(0, 0, S, S);
  const ink = v.ink;
  if (v.pattern === "tiles") {
    // 方瓷砖：12.8 cm 一块（4×4），浅色勾缝，砖面微有深浅
    const n = 4;
    const cw = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        x.fillStyle = `rgba(255,255,255,${0.04 + R() * 0.08})`;
        x.fillRect(i * cw, j * cw, cw, cw);
        x.fillStyle = `rgba(0,40,40,${R() * 0.06})`;
        x.fillRect(i * cw, j * cw, cw, cw);
      }
    x.fillStyle = rgba(ink, 0.95);
    for (let i = 0; i <= n; i++) {
      x.fillRect(i * cw - 3, 0, 6, S);
      x.fillRect(0, i * cw - 3, S, 6);
    }
    grain(x, S, S, 9000, 0.05, R, ["#5e8f96", "#ffffff"]);
    return tex(c);
  }
  for (let i = 0; i < S; i += 2) {
    x.fillStyle = rgba([ink[0] - 20, ink[1] - 12, ink[2]], 0.03 + 0.03 * Math.sin(i * 0.05) ** 2);
    x.fillRect(i, 0, 2, S);
  }
  const cols = 8;
  const cw = S / cols;
  for (let k = 0; k < cols; k++) {
    const x0 = k * cw;
    if (k % 2) {
      x.fillStyle = rgba(ink, 0.1);
      x.fillRect(x0, 0, cw, S);
    }
    if (v.pattern === "plain") continue;
    x.fillStyle = rgba(ink, 0.7);
    x.fillRect(x0 + 2, 0, 3, S);
    x.fillRect(x0 + 8, 0, 2, S);
    for (let j = 0; j < S / 32; j++) {
      const cx = x0 + cw * 0.6 + 0.8;
      const cy = j * 32 + 16 + (k % 2) * 16;
      x.beginPath();
      x.moveTo(cx, cy - 7);
      x.lineTo(cx + 5, cy);
      x.lineTo(cx, cy + 7);
      x.lineTo(cx - 5, cy);
      x.closePath();
      if ((j + k) % 2) {
        x.fillStyle = rgba([ink[0] + 10, ink[1] + 10, ink[2] + 8], 0.55);
        x.fill();
      } else {
        x.strokeStyle = rgba([ink[0] + 10, ink[1] + 10, ink[2] + 8], 0.6);
        x.lineWidth = 1.8;
        x.stroke();
      }
    }
  }
  grain(x, S, S, 26000, 0.08, R, [shade(v.wall, 0.65), shade(v.wall, 1.15), shade(v.wall, 0.5)]);
  x.fillStyle = "rgba(255,245,200,.35)";
  x.fillRect(0, 0, 2, S);
  x.fillStyle = "rgba(90,70,20,.35)";
  x.fillRect(2, 0, 1, S);
  return tex(c);
}

/** 地面：0.9 m 一张。地毯 = 短绒斑驳 + 簇绒行；瓷砖 = 30 cm 方砖；油毡 = 60 cm 大块 */
export function floorTex(v: Venue) {
  const S = 512;
  const c = cv(S, S);
  const x = c.getContext("2d")!;
  const R = mulberry(23);
  x.fillStyle = v.floor;
  x.fillRect(0, 0, S, S);
  if (v.floorKind === "carpet") {
    grain(x, S, S, 90000, 0.22, R, [shade(v.floor, 0.78), shade(v.floor, 1.2), shade(v.floor, 0.9), shade(v.floor, 1.3), shade(v.floor, 0.66)]);
    for (let j = 0; j < S; j += 3) {
      x.fillStyle = `rgba(60,48,20,${0.05 + R() * 0.05})`;
      x.fillRect(0, j, S, 1);
    }
  } else {
    const n = v.floorKind === "tile" ? 3 : 2;
    const cw = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        x.fillStyle = shade(v.floor, 0.92 + R() * 0.14);
        x.fillRect(i * cw, j * cw, cw, cw);
      }
    grain(x, S, S, 30000, 0.1, R, [shade(v.floor, 0.8), shade(v.floor, 1.15)]);
    x.fillStyle = v.floorKind === "tile" ? "rgba(240,245,240,.8)" : "rgba(60,50,35,.35)";
    for (let i = 0; i <= n; i++) {
      x.fillRect(i * cw - 2, 0, 4, S);
      x.fillRect(0, i * cw - 2, S, 4);
    }
  }
  return tex(c);
}

/** 吊顶矿棉板：贴图覆盖 1.2 × 1.2 m（两块 0.6 × 1.2），T 形龙骨画在边上 */
export function ceilingTex(v: Venue) {
  const S = 512;
  const c = cv(S, S);
  const x = c.getContext("2d")!;
  const R = mulberry(31);
  x.fillStyle = v.ceiling;
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++) {
    x.fillStyle = `rgba(110,100,70,${0.18 + R() * 0.3})`;
    x.fillRect(R() * S, R() * S, 1 + R() * 2.5, 1 + R() * 1.2);
  }
  grain(x, S, S, 20000, 0.1, R, ["#a79f82", "#eee8d0"]);
  x.fillStyle = "#e6e1cf";
  x.fillRect(0, 0, S, 5);
  x.fillRect(0, S - 5, S, 5);
  x.fillRect(0, 0, 5, S);
  x.fillRect(S - 5, 0, 5, S);
  x.fillRect(S / 2 - 5, 0, 10, S);
  x.fillStyle = "rgba(70,60,40,.6)";
  x.fillRect(0, 5, S, 1);
  x.fillRect(0, S - 6, S, 1);
  x.fillRect(5, 0, 1, S);
  x.fillRect(S - 6, 0, 1, S);
  x.fillRect(S / 2 - 6, 0, 1, S);
  x.fillRect(S / 2 + 5, 0, 1, S);
  return tex(c);
}

/** 日光灯格栅（棱镜扩散板）0.6 × 1.2 m：金属边框、细网格、两根灯管、扩散板里几只死虫的影子 */
export function trofferTex() {
  const W = 128;
  const H = 256;
  const c = cv(W, H);
  const x = c.getContext("2d")!;
  const R = mulberry(41);
  x.fillStyle = "#9a9786";
  x.fillRect(0, 0, W, H);
  x.fillStyle = "#fbfaf0";
  x.fillRect(7, 7, W - 14, H - 14);
  for (let i = 7; i < W - 7; i += 4) {
    x.fillStyle = "rgba(180,180,160,.25)";
    x.fillRect(i, 7, 1, H - 14);
  }
  for (let j = 7; j < H - 7; j += 4) {
    x.fillStyle = "rgba(180,180,160,.25)";
    x.fillRect(7, j, W - 14, 1);
  }
  const g1 = x.createLinearGradient(7, 0, W - 7, 0);
  g1.addColorStop(0, "rgba(255,255,255,0)");
  g1.addColorStop(0.3, "rgba(255,255,255,.5)");
  g1.addColorStop(0.36, "rgba(255,255,255,0)");
  g1.addColorStop(0.64, "rgba(255,255,255,0)");
  g1.addColorStop(0.7, "rgba(255,255,255,.5)");
  g1.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g1;
  x.fillRect(7, 7, W - 14, H - 14);
  for (let i = 0; i < 3; i++) {
    x.fillStyle = "rgba(60,55,40,.35)";
    x.beginPath();
    x.ellipse(15 + R() * (W - 30), 20 + R() * (H - 40), 2 + R() * 3, 1 + R() * 2, R() * 3, 0, 7);
    x.fill();
  }
  return tex(c, { repeat: false });
}

/** 告示纸的内容。全部是你自己写的文字（不要用任何真实机构、logo） */
export type NoticeText = {
  /** 页眉左：小号粗体，如"楼层员工 · 请阅读" */
  header?: string;
  /** 页眉右：表单号和修订号，如"表 NS-01（第 9 版）" */
  form?: string;
  /** 大标题，一行一项（2 行以内，每行 ≤ 7 个汉字） */
  title: string[];
  /** 标题下的灰色副标题 */
  sub?: string;
  /** 编号条目（每条 ≤ 26 个汉字；4～6 条） */
  rules: string[];
  /** 条目从几号开始编（续页用） */
  startNo?: number;
  /** 条目大字号（只有 1～2 条时用，近景特写） */
  big?: boolean;
  /** 页脚：客气的结束语和落款，如 ["感谢您的配合。", "管理处"] */
  footer?: string[];
};

function wrapCn(x: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = [];
  let cur = "";
  for (const ch of text) {
    const t = cur + ch;
    if (x.measureText(t).width > maxW && cur) {
      // 标点不放行首
      if ("，。、；：？！）》”".includes(ch)) {
        lines.push(t);
        cur = "";
        continue;
      }
      lines.push(cur);
      cur = ch;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** 告示纸：纵向 0.34 × 0.46 m，1020 × 1380 px。age 0～1 = 发黄程度 */
export function noticeTex(n: NoticeText, { age = 0.6, seed = 5 } = {}) {
  const W = 1020;
  const H = 1380;
  const c = cv(W, H);
  const x = c.getContext("2d")!;
  const R = mulberry(seed);
  x.fillStyle = age > 0.5 ? "#ece4c6" : "#f2eedd";
  x.fillRect(0, 0, W, H);
  const eg = x.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  eg.addColorStop(0, "rgba(0,0,0,0)");
  eg.addColorStop(1, `rgba(150,120,50,${0.18 + age * 0.2})`);
  x.fillStyle = eg;
  x.fillRect(0, 0, W, H);
  grain(x, W, H, 30000, 0.06, R, ["#8c7c55", "#fff9e6"]);
  const ink = "#1d1b17";
  const M = 80;
  x.fillStyle = ink;
  x.textBaseline = "alphabetic";
  x.font = cn(32, 700);
  if (n.header) x.fillText(n.header, M, 118);
  if (n.form) x.fillText(n.form, W - M - x.measureText(n.form).width, 118);
  x.fillRect(M, 136, W - 2 * M, 5);
  x.font = cn(92, 900);
  n.title.slice(0, 2).forEach((t, i) => x.fillText(t, M, 252 + i * 104));
  const ty = 252 + (Math.min(2, n.title.length) - 1) * 104;
  x.font = cn(34, 400);
  x.fillStyle = "#3a362d";
  if (n.sub) x.fillText(n.sub, M, ty + 64);
  x.fillStyle = ink;
  x.fillRect(M, ty + 96, W - 2 * M, 2);
  let y = ty + 180;
  const fs = n.big ? 76 : 44;
  const lh = n.big ? 100 : 60;
  const ind = n.big ? 120 : 76;
  n.rules.forEach((r, i) => {
    x.font = cn(fs, 900);
    x.fillText(`${(n.startNo ?? 1) + i}.`, M, y);
    x.font = cn(fs, 700);
    for (const ln of wrapCn(x, r, W - 2 * M - ind)) {
      x.fillText(ln, M + ind, y);
      y += lh;
    }
    y += n.big ? 40 : 28;
  });
  x.fillRect(M, H - 170, W - 2 * M, 2);
  x.font = cn(32, 400);
  x.fillStyle = "#3a362d";
  (n.footer ?? []).slice(0, 2).forEach((f, i) => x.fillText(f, M, H - 112 + i * 44));
  // 复印机灰点、一道折痕
  for (let i = 0; i < 90; i++) {
    x.fillStyle = `rgba(30,30,30,${R() * 0.25})`;
    x.fillRect(R() * W, R() * H, 1 + R() * 3, 1 + R() * 2);
  }
  x.fillStyle = "rgba(0,0,0,.05)";
  x.fillRect(0, H * 0.52, W, 3);
  x.fillStyle = "rgba(255,255,255,.25)";
  x.fillRect(0, H * 0.52 + 3, W, 2);
  return tex(c, { repeat: false, aniso: 16 });
}

/** 软木板 */
export function corkTex() {
  const S = 256;
  const c = cv(S, S);
  const x = c.getContext("2d")!;
  const R = mulberry(51);
  x.fillStyle = "#a07a4a";
  x.fillRect(0, 0, S, S);
  grain(x, S, S, 16000, 0.45, R, ["#6e4f2a", "#c49a62", "#8a6436", "#d8b07a"]);
  return tex(c);
}

/** 信号灯牌：深底 + 信号色大字 + 两侧箭头（text 例："EXIT"、"出口"、"安全出口"） */
export function signTex(text: string, color: string, arrows = true) {
  const W = 512;
  const H = 256;
  const c = cv(W, H);
  const x = c.getContext("2d")!;
  x.fillStyle = "#1a1512";
  x.fillRect(0, 0, W, H);
  x.fillStyle = color;
  const fsz = Math.min(150, (arrows ? 330 : 440) / Math.max(1, [...text].length * (/[⺀-￿]/.test(text) ? 1 : 0.62)));
  x.font = cn(fsz, 900);
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text, W / 2, H / 2 + 6);
  if (arrows) {
    x.beginPath();
    x.moveTo(40, H / 2);
    x.lineTo(80, H / 2 - 34);
    x.lineTo(80, H / 2 + 34);
    x.closePath();
    x.fill();
    x.beginPath();
    x.moveTo(W - 40, H / 2);
    x.lineTo(W - 80, H / 2 - 34);
    x.lineTo(W - 80, H / 2 + 34);
    x.closePath();
    x.fill();
  }
  return tex(c, { repeat: false });
}

/** 电源插座面板 */
export function outletTex() {
  const W = 64;
  const H = 112;
  const c = cv(W, H);
  const x = c.getContext("2d")!;
  x.fillStyle = "#e8e2cc";
  x.fillRect(0, 0, W, H);
  x.strokeStyle = "rgba(0,0,0,.25)";
  x.lineWidth = 2;
  x.strokeRect(1, 1, W - 2, H - 2);
  for (const cy of [32, 80]) {
    x.fillStyle = "#d7d0b8";
    x.beginPath();
    x.ellipse(W / 2, cy, 17, 20, 0, 0, 7);
    x.fill();
    x.fillStyle = "#2a2620";
    x.fillRect(W / 2 - 9, cy - 9, 3, 10);
    x.fillRect(W / 2 + 6, cy - 9, 3, 10);
    x.beginPath();
    x.arc(W / 2, cy + 9, 3, 0, 7);
    x.fill();
  }
  return tex(c, { repeat: false });
}
