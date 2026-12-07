// 木刻版画组件库 · 版面：纸边、相机、印一帧 / 木版一帧、墨辊、木刷子（baren）、透背、揭纸
import { lerp, seg, eo, eio, mulberry, canvas } from "./lib";
import { makePrinter, PrintOpts } from "./print";
import { curl, peelState } from "./trans";
import { PAPER } from "./carve";
import { SAFE, safeCenterX } from "../../slate/captions";

/** 版面：纸边里的印刷图幅 IMG；底边宽纸边放字幕 */
export type Layout = {
  W: number; H: number; portrait: boolean;
  /** 1080p 的倍数（min(W,H)/1080），刀宽、字号都乘它 */
  k: number;
  /** 印刷图幅（屏幕 px）。横屏 36,36,1848×912；竖屏 36,36,1008×(H-36-260) */
  IMG: { x: number; y: number; w: number; h: number };
  /** 字幕：基线中心 y 和字号 */
  cap: { y: number; size: number };
};
export function layoutOf(W: number, H: number): Layout {
  const portrait = H > W, k = Math.min(W, H) / 1080, m = Math.round(36 * k);
  const bottom = Math.round((portrait ? 260 : 132) * k);
  const IMG = { x: m, y: m, w: W - 2 * m, h: H - m - bottom };
  return { W, H, portrait, k, IMG, cap: { y: IMG.y + IMG.h + (H - IMG.y - IMG.h) / 2 + 2 * k, size: Math.round((portrait ? 46 : 42) * k) } };
}

/** 相机：看版面上 (x,y)（版面坐标，默认版面中心），缩放 z，旋转 r（弧度） */
export type Cam = { x?: number; y?: number; z?: number; r?: number };
export function camMatrix(cam: Cam, L: Layout, pw: number, ph: number, full = false): [number, number, number, number, number, number] {
  const z = cam.z ?? 1, r = cam.r ?? 0, cs = Math.cos(r) * z, sn = Math.sin(r) * z;
  const ox = full ? L.W / 2 : L.IMG.x + L.IMG.w / 2, oy = full ? L.H / 2 : L.IMG.y + L.IMG.h / 2;
  const x = cam.x ?? pw / 2, y = cam.y ?? ph / 2;
  return [cs, sn, -sn, cs, ox - (cs * x - sn * y), oy - (sn * x + cs * y)];
}

/** 硬切 = 新的一次印刷：头两帧（24fps 计）整版错位 [5,-3] → [-2,1] → 归位。lt = 镜头内秒数 */
export const jolt = (lt: number): [number, number] => (lt < 1 / 24 ? [5, -3] : lt < 2 / 24 ? [-2, 1] : [0, 0]);
/** 硬切时色版的套色错位：[10,-6] → [6,1] → 固定 [3,2] */
export const regJolt = (lt: number): [number, number] => (lt < 1 / 24 ? [10, -6] : lt < 2 / 24 ? [6, 1] : [3, 2]);
/** 角色动作"一拍二"：时间量化到 12 fps */
export const onTwos = (t: number): number => Math.floor(t * 12) / 12;

export type Caption = { text: string; startMs: number; endMs: number };
/** 字幕在时间 t（秒）的文字和浓度：墨 0.1 秒压上（不滑动），0.15 秒褪去 */
export function captionAt(list: Caption[] | undefined, t: number): { text: string; a: number } | null {
  if (!list) return null;
  for (const s of list) {
    const t0 = s.startMs / 1000, t1 = s.endMs / 1000;
    if (t >= t0 && t < t1) return { text: s.text, a: Math.min(seg(t, t0, t0 + 0.1), 1 - seg(t, t1 - 0.15, t1)) };
  }
  return null;
}

export type Draw = (m: CanvasRenderingContext2D, c: CanvasRenderingContext2D) => void;

/** 一台"印刷工作台"：刻版蒙版 M、色版 C、几块缓冲。每个画面组件一台（useMemo），每帧整版重画，不留跨帧状态 */
export class Press {
  L: Layout; W: number; H: number;
  M: HTMLCanvasElement; m: CanvasRenderingContext2D;
  C: HTMLCanvasElement; c: CanvasRenderingContext2D;
  bufs: [HTMLCanvasElement, CanvasRenderingContext2D][];
  private tableCv: HTMLCanvasElement | null = null;
  private paperCv: HTMLCanvasElement | null = null;
  constructor(W: number, H: number) {
    this.W = W; this.H = H; this.L = layoutOf(W, H);
    [this.M, this.m] = canvas(W, H); [this.C, this.c] = canvas(W, H);
    this.bufs = [canvas(W, H), canvas(W, H), canvas(W, H), canvas(W, H)];
  }
  get printer() { return makePrinter(this.W, this.H); }

  private begin(cam: Cam, pw: number, ph: number, full: boolean, mirror: boolean) {
    const { m, c, W, H, L } = this;
    m.setTransform(1, 0, 0, 1, 0, 0); c.setTransform(1, 0, 0, 1, 0, 0);
    m.fillStyle = "#fff"; m.fillRect(0, 0, W, H); c.clearRect(0, 0, W, H);
    for (const g of [m, c]) {
      g.save();
      if (!full) { g.beginPath(); g.rect(L.IMG.x, L.IMG.y, L.IMG.w, L.IMG.h); g.clip(); }
      if (mirror) g.transform(-1, 0, 0, 1, W, 0);
      g.transform(...camMatrix(cam, L, pw, ph, full));
    }
    m.fillStyle = "#000"; m.fillRect(-8000, -8000, 24000, 24000);
  }
  private end() { this.m.restore(); this.c.restore(); this.m.setTransform(1, 0, 0, 1, 0, 0); this.c.setTransform(1, 0, 0, 1, 0, 0); }

  /** 字幕：用墨印在底边纸边里（画进蒙版，一起过印刷），Noto Sans CJK SC 500 */
  caption(text: string, a = 1) {
    if (!text || a <= 0) return;
    const { m, L } = this;
    m.save(); m.setTransform(1, 0, 0, 1, 0, 0);
    m.font = `500 ${L.cap.size}px "Noto Sans CJK SC"`; m.textAlign = "center"; m.textBaseline = "middle";
    m.fillStyle = `rgba(0,0,0,${a})`;
    // Inside a short-video app's safe zone when one is set (centred in it, narrower, lifted above the bottom UI)
    const maxW = Math.min(L.W - 2 * L.IMG.x - 80 * L.k, SAFE.left + SAFE.right ? L.W - SAFE.left - SAFE.right - 24 * L.k : Infinity);
    wrapText(m, text, safeCenterX(L.W), L.cap.y, maxW, L.cap.size * 1.3, SAFE.bottom ? L.H - SAFE.bottom - 24 * L.k - L.cap.size / 2 : Infinity);
    m.restore();
  }

  /**
   * 印好的一帧（纸面模式）：纸边 + 图幅里的木刻画面。draw 在版面坐标里往 m（蒙版）和 c（色版）上画。
   * o.pw/ph 版面大小（默认 = 图幅大小）；o.full = 满版出血不留纸边；o.mirror = 左右镜像（还没揭纸时的反字）
   */
  printTo(g: CanvasRenderingContext2D, draw: Draw, o: PrintOpts & { cam?: Cam; pw?: number; ph?: number; full?: boolean; mirror?: boolean; caption?: { text: string; a: number } | null; jolt?: [number, number] } = {}) {
    const { L } = this;
    this.begin(o.cam || {}, o.pw ?? L.IMG.w, o.ph ?? L.IMG.h, !!o.full, !!o.mirror);
    draw(this.m, this.c);
    this.end();
    if (o.caption) this.caption(o.caption.text, o.caption.a);
    const out = this.printer.render(this.M, this.C, { seed: 3, inkSeed: 3, ...o, mode: "print" });
    const j = o.jolt || [0, 0];
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (j[0] || j[1]) { g.fillStyle = PAPER; g.fillRect(0, 0, this.W, this.H); }
    g.drawImage(out, j[0] * L.k, j[1] * L.k);
  }

  /**
   * 上了墨的木版本身（木版模式），放在深色木桌上。画面是镜像的（木版是反的）。
   * cam 在版面坐标里（镜像后），版面 pw×ph 默认 = 图幅大小。
   */
  blockTo(g: CanvasRenderingContext2D, draw: Draw, o: { cam?: Cam; pw?: number; ph?: number; sheen?: number; wetX?: number; mirror?: boolean; grainAng?: number } = {}) {
    const { m, c, W, H, L } = this;
    const pw = o.pw ?? L.IMG.w, ph = o.ph ?? L.IMG.h;
    m.setTransform(1, 0, 0, 1, 0, 0); c.setTransform(1, 0, 0, 1, 0, 0);
    m.fillStyle = "#000"; m.fillRect(0, 0, W, H); c.clearRect(0, 0, W, H);
    const k = camMatrix(o.cam || {}, L, pw, ph, false);
    m.save(); m.setTransform(...k); m.beginPath(); m.rect(0, 0, pw, ph); m.clip();
    if (o.mirror !== false) m.transform(-1, 0, 0, 1, pw, 0);
    draw(m, c);
    m.restore();
    const out = this.printer.render(this.M, this.C, { mode: "block", sheen: o.sheen ?? 0.14, wetX: o.wetX ?? -1, grainAng: o.grainAng ?? 0.02 });
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(out, 0, 0);
    this.table(g, k, pw, ph);
  }

  /** 木版外面的深色胡桃木桌面（程序画的木纹），木版投下阴影，上缘一道亮倒角 */
  private table(g: CanvasRenderingContext2D, k: number[], pw: number, ph: number) {
    const { W, H } = this;
    const tex = this.tableTex();
    g.save();
    g.beginPath(); g.rect(-10, -10, W + 20, H + 20);
    const P = [[0, 0], [pw, 0], [pw, ph], [0, ph]].map(([x, y]) => [k[0] * x + k[2] * y + k[4], k[1] * x + k[3] * y + k[5]]);
    g.moveTo(P[0][0], P[0][1]); for (const p of P.slice(1)) g.lineTo(p[0], p[1]); g.closePath();
    g.clip("evenodd");
    g.drawImage(tex, 0, 0);
    g.strokeStyle = "rgba(0,0,0,.6)"; g.lineWidth = 18 * Math.abs(k[0]); g.filter = `blur(${10 * Math.abs(k[0])}px)`;
    g.beginPath(); g.moveTo(P[0][0] + 10, P[0][1] + 10); for (const p of P.slice(1)) g.lineTo(p[0] + 10, p[1] + 10); g.closePath(); g.stroke();
    g.filter = "none"; g.restore();
    g.strokeStyle = "rgba(216,194,156,.35)"; g.lineWidth = Math.max(1, 3 * Math.abs(k[0]));
    g.beginPath(); g.moveTo(P[3][0], P[3][1]); g.lineTo(P[0][0], P[0][1]); g.lineTo(P[1][0], P[1][1]); g.stroke();
  }
  tableTex(): HTMLCanvasElement {
    if (this.tableCv) return this.tableCv;
    const { W, H } = this, [cv, q] = canvas(W, H), r = mulberry(29);
    q.fillStyle = "#2a1c12"; q.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      const y = r() * H, a = 0.04 + r() * 0.08, w = 1 + r() * 6;
      q.strokeStyle = r() < 0.5 ? `rgba(90,60,36,${a})` : `rgba(8,5,3,${a * 1.4})`; q.lineWidth = w;
      q.beginPath(); q.moveTo(-20, y);
      for (let x = 0; x <= W + 40; x += 40) q.lineTo(x, y + Math.sin(x * 0.004 + i) * 8 + Math.sin(x * 0.0013 + i * 2) * 14);
      q.stroke();
    }
    const gr = q.createRadialGradient(W * 0.4, H * 0.35, 0, W * 0.5, H * 0.5, W * 0.75);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.55)");
    q.fillStyle = gr; q.fillRect(0, 0, W, H);
    this.tableCv = cv;
    return cv;
  }
  /** 一张白纸（什么都没刻的印刷） */
  paperTex(): HTMLCanvasElement {
    if (this.paperCv) return this.paperCv;
    const { m, c, W, H } = this;
    m.setTransform(1, 0, 0, 1, 0, 0); m.fillStyle = "#fff"; m.fillRect(0, 0, W, H); c.clearRect(0, 0, W, H);
    const out = this.printer.render(this.M, this.C, { seed: 11 });
    const [cv, q] = canvas(W, H); q.drawImage(out, 0, 0);
    this.paperCv = cv;
    return cv;
  }
}

/** 中文按宽度折行（字幕最多两行） */
function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y0: number, maxW: number, lh: number, maxY = Infinity) {
  const lines: string[] = [];
  let cur = "";
  for (const ch of text) { if (g.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch; }
  if (cur) lines.push(cur);
  const n = Math.min(2, lines.length);
  const y = Math.min(y0, maxY - ((n - 1) / 2) * lh);
  for (let i = 0; i < n; i++) g.fillText(lines[i], x, y + (i - (n - 1) / 2) * lh);
}

// ---------------------------------------------------------------- 印刷的道具：墨辊、木刷子
/** 墨辊（滚筒竖着、从左往右滚），x = 滚筒中心 */
export function brayer(g: CanvasRenderingContext2D, x: number, H: number, k = 1) {
  g.save();
  g.fillStyle = "rgba(0,0,0,.45)"; g.filter = `blur(${16 * k}px)`; g.fillRect(x + 30 * k, 30 * k, 70 * k, H - 40 * k); g.filter = "none";
  const gr = g.createLinearGradient(x - 38 * k, 0, x + 38 * k, 0);
  gr.addColorStop(0, "#050505"); gr.addColorStop(0.35, "#3a3a3a"); gr.addColorStop(0.5, "#8d8d8d"); gr.addColorStop(0.62, "#2a2a2a"); gr.addColorStop(1, "#040404");
  g.fillStyle = gr; g.fillRect(x - 38 * k, 16 * k, 76 * k, H - 60 * k);
  g.fillStyle = "#5a3d22"; g.fillRect(x - 10 * k, -40 * k, 20 * k, 70 * k); g.fillRect(x - 46 * k, 6 * k, 92 * k, 14 * k);
  g.restore();
}
/** 木刷子（baren）：圆垫在纸背上打圈 */
export function baren(g: CanvasRenderingContext2D, x: number, y: number, rot: number, k = 1) {
  g.save(); g.translate(x, y); g.scale(k, k);
  g.fillStyle = "rgba(0,0,0,.35)"; g.filter = "blur(14px)"; g.beginPath(); g.ellipse(18, 22, 118, 112, 0, 0, Math.PI * 2); g.fill(); g.filter = "none";
  const gr = g.createRadialGradient(-30, -30, 10, 0, 0, 120);
  gr.addColorStop(0, "#6b5238"); gr.addColorStop(0.8, "#3b2a1a"); gr.addColorStop(1, "#22170e");
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 112, 0, Math.PI * 2); g.fill();
  g.rotate(rot); g.strokeStyle = "rgba(255,230,190,.12)"; g.lineWidth = 2;
  for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(0, 0, 18 + i * 16, 0, Math.PI * 1.6); g.stroke(); }
  g.fillStyle = "#2a1d12"; g.fillRect(-16, -128, 32, 60);
  g.restore();
}

/**
 * 揭印的全过程（木版 → 印张），u 是镜头内秒数，相对 0：
 *  0.00–0.60 墨辊滚过（湿亮带扫过木版）· 0.667–0.98 纸落下（easeOut）· 1.00–1.50 木刷子由外向内打圈、图透过纸背 ·
 *  1.50–2.00 纸从右边揭起翻向镜头（先重后快），露出印好的正像；2.00 之后就是印张本身。
 * drawBlock 画木版（版面坐标、未镜像的正像内容；木版模式会自动镜像），frontCv = 印好的那一张（printTo 画好的画布）。
 */
export const PULL = { ink: [0, 0.6], lay: [0.667, 0.98], rub: [1.0, 1.5], peel: [1.5, 2.0], dur: 2.0 } as const;
export function pullTo(press: Press, g: CanvasRenderingContext2D, lt: number, drawBlock: Draw, frontCv: HTMLCanvasElement, o: { cam?: Cam; sheen?: number } = {}) {
  const { W, H, L } = press, k = L.k;
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (lt < PULL.peel[0]) {
    const wetX = lt < PULL.ink[1] + 0.02 ? lerp(-60 * k, W + 60 * k, seg(lt, PULL.ink[0], PULL.ink[1])) : W + 200 * k;
    press.blockTo(g, drawBlock, { cam: o.cam, sheen: o.sheen ?? 0.16, wetX });
    if (lt < PULL.ink[1] + 0.02) brayer(g, wetX, H, k);
    if (lt >= PULL.lay[0]) {
      const u = eo(seg(lt, PULL.lay[0], PULL.lay[1])), ye = H * u;
      const [pb, pq] = press.bufs[0];
      paperBack(press, pq, frontCv, lt);
      g.save(); g.beginPath(); g.rect(0, 0, W, ye); g.clip(); g.drawImage(pb, 0, 0); g.restore();
      if (u < 1) {
        const gr = g.createLinearGradient(0, ye, 0, ye + 90 * k);
        gr.addColorStop(0, "rgba(0,0,0,.5)"); gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr; g.fillRect(0, ye, W, 90 * k);
        g.fillStyle = "rgba(255,250,236,.8)"; g.fillRect(0, ye - 4 * k, W, 4 * k);
      }
      if (lt >= PULL.rub[0] && lt < PULL.rub[1]) { const [bx, by] = barenPath(lt, W, H); baren(g, bx, by, lt * 9, k); }
    }
  } else if (lt < PULL.peel[1]) {
    const u = seg(lt, PULL.peel[0], PULL.peel[1]), { xf, r } = peelState(u, W, 230 * k);
    // 纸和木版一起往右让开，翻过来的纸（印好的正面）落在画面里
    const offX = W * eio(seg(lt, PULL.peel[0] + 0.06, PULL.peel[1]));
    const [bb, bq] = press.bufs[1];
    press.blockTo(bq, drawBlock, { cam: o.cam, sheen: 0.1 });
    g.drawImage(bb, offX, 0);
    g.save(); g.beginPath(); g.rect(offX - W, 0, W, H); g.clip(); g.drawImage(press.tableTex(), offX - W, 0); g.restore();
    const [pb, pq] = press.bufs[0];
    paperBack(press, pq, frontCv, lt, true);
    curl(g, pb, frontCv, xf, r, { offX, F: 1900 * k });
  } else {
    g.drawImage(frontCv, 0, 0);
  }
}
function barenPath(t: number, W: number, H: number): [number, number] {
  const u = seg(t, PULL.rub[0], PULL.rub[1]), a = u * Math.PI * 5 - Math.PI / 2, kk = 1 - 0.88 * u, w = u * Math.PI * 38;
  return [W / 2 + Math.cos(a) * W * 0.4 * kk + Math.cos(w) * 40, H * 0.46 + Math.sin(a) * H * 0.35 * kk + Math.sin(w) * 40];
}
/** 纸背：白纸上透出镜像的图，木刷子刷过的地方透得多 */
export function paperBack(press: Press, tg: CanvasRenderingContext2D, frontCv: HTMLCanvasElement, lt: number, full = false) {
  const { W, H } = press;
  tg.setTransform(1, 0, 0, 1, 0, 0);
  tg.globalCompositeOperation = "source-over"; tg.globalAlpha = 1;
  tg.drawImage(press.paperTex(), 0, 0);
  const [sb, sq] = press.bufs[2];
  sq.setTransform(1, 0, 0, 1, 0, 0);
  sq.globalCompositeOperation = "source-over"; sq.clearRect(0, 0, W, H);
  sq.save(); sq.setTransform(-1, 0, 0, 1, W, 0); sq.drawImage(frontCv, 0, 0); sq.restore();
  if (!full) {
    const [rb, rq] = press.bufs[3];
    rq.setTransform(1, 0, 0, 1, 0, 0); rq.clearRect(0, 0, W, H);
    rq.fillStyle = `rgba(0,0,0,${0.22 + 0.1 * seg(lt, PULL.lay[0], PULL.rub[0])})`; rq.fillRect(0, 0, W, H);
    const R = 180 * press.L.k;
    const N = 260, n = Math.floor(seg(lt, PULL.rub[0], PULL.rub[1]) * N);
    for (let i = 0; i < n; i++) {
      const [x, y] = barenPath(PULL.rub[0] + i / N * (PULL.rub[1] - PULL.rub[0]), W, H);
      const gr = rq.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, "rgba(0,0,0,.34)"); gr.addColorStop(0.6, "rgba(0,0,0,.2)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      rq.fillStyle = gr; rq.fillRect(x - R, y - R, 2 * R, 2 * R);
    }
    sq.globalCompositeOperation = "destination-in"; sq.drawImage(rb, 0, 0); sq.globalCompositeOperation = "source-over";
  }
  tg.save(); tg.globalCompositeOperation = "multiply"; tg.globalAlpha = 0.42; tg.drawImage(sb, 0, 0); tg.restore();
}

/**
 * 两张印张之间的揭纸转场：上一张 A（已经画好的画布）从右边揭起翻走，露出下面的 B。u 0..1，时长建议 0.5–0.8 秒。
 * A 的背面是透背的镜像图。用于"一种状态印在另一种上"：前后对比、承诺兑现、几代人。
 */
export function peelTo(press: Press, g: CanvasRenderingContext2D, u: number, aCv: HTMLCanvasElement, bCv: HTMLCanvasElement) {
  const { W, L } = press;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(bCv, 0, 0);
  // A 的背面：白纸透出 A 的图（curl 翻面时会再镜像一次，所以这里放正像）
  const [pb, pq] = press.bufs[0];
  pq.setTransform(1, 0, 0, 1, 0, 0); pq.globalCompositeOperation = "source-over"; pq.globalAlpha = 1;
  pq.drawImage(press.paperTex(), 0, 0);
  pq.globalCompositeOperation = "multiply"; pq.globalAlpha = 0.42; pq.drawImage(aCv, 0, 0);
  pq.globalCompositeOperation = "source-over"; pq.globalAlpha = 1;
  const { xf, r } = peelState(u, W, 230 * L.k);
  curl(g, aCv, pb, xf, r, { F: 1900 * L.k });
}

