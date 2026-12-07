// 剪纸母题：全部在纸面米制坐标里画（原点纸中心、y 向上），颜色由调用方先设 fillStyle。
// 带 g 参数的母题：g 是发光画笔（白 = 光、黑 = 遮住），用在 Sheet 的 glowDraw 里。
import { Pen } from "./pen";
import { TAU, lerp, mulberry } from "./theme";

type Peak = [number, number, number]; // [中心 x, 高, 宽]

/** 喀斯特圆峰（平滑取最大），carve>0 时刻出等高细缝（镂空，透出后层的光） */
export function karst(x: Pen, o: { x0: number; x1: number; base: number; bottom?: number; peaks: Peak[]; step?: number; rough?: number; seed?: number; carve?: number }) {
  const { x0, x1, base, peaks, step = 0.002, rough = 0, seed = 1 } = o;
  const bottom = o.bottom ?? base - 1;
  const R = mulberry(seed), ph = R() * 100;
  x.beginPath(); x.moveTo(x0, bottom);
  for (let u = x0; u <= x1 + step; u += step) {
    let y = 0;
    for (const [cx, h, w] of peaks) { const d = (u - cx) / w; y += Math.pow(Math.max(0, h * Math.exp(-d * d * 2.2)), 4); }
    y = Math.pow(y, 0.25);
    y += rough * (Math.sin(u * 91 + ph) * 0.5 + Math.sin(u * 237 + ph * 2) * 0.3 + Math.sin(u * 511) * 0.2);
    x.lineTo(u, base + y);
  }
  x.lineTo(x1, bottom); x.closePath(); x.fill();
  if (o.carve) {
    const lw = o.carve;
    x.cut(() => {
      x.lineCap = "round"; x.lineWidth = lw;
      for (const [cx, h, w] of peaks) for (const [f, d] of [[0.78, 0.14], [0.55, 0.3], [0.34, 0.46]]) {
        if (h * f < 0.012) continue;
        x.beginPath(); let started = false;
        for (let u = cx - w * 1.1; u <= cx + w * 1.1; u += step) {
          const dd = (u - cx) / (w * f), yy = base + h * f * Math.exp(-dd * dd * 2.2) - h * d * 0.35;
          const inside = Math.exp(-dd * dd * 2.2) > 0.22;
          if (inside) { if (started) x.lineTo(u, yy); else x.moveTo(u, yy); started = true; } else started = false;
        }
        x.stroke();
      }
    });
  }
}

/** 噪声山脊 / 地面 */
export function ridge(x: Pen, o: { x0: number; x1: number; base: number; amp: number; bottom?: number; seed?: number; freq?: number; step?: number }) {
  const { x0, x1, base, amp, seed = 1, freq = 12, step = 0.002 } = o;
  const bottom = o.bottom ?? base - 1;
  const R = mulberry(seed), ph = [R() * 9, R() * 9, R() * 9];
  x.beginPath(); x.moveTo(x0, bottom);
  for (let u = x0; u <= x1 + step; u += step) {
    const y = amp * (0.55 * Math.sin(u * freq + ph[0]) + 0.3 * Math.sin(u * freq * 2.3 + ph[1]) + 0.15 * Math.sin(u * freq * 5.1 + ph[2]));
    x.lineTo(u, base + y);
  }
  x.lineTo(x1, bottom); x.closePath(); x.fill();
}

/** 祥云：一团旋涡云头 + 拖尾，s = 尺度（米，主云头半径），dir = ±1 拖尾方向 */
export function xiangyun(x: Pen, cx: number, cy: number, s: number, dir = 1, o: { heads?: Peak[]; tail?: number; spin?: number } = {}) {
  const heads = o.heads || [[0, 0, 1], [1.05 * dir, -0.12, 0.72], [-0.9 * dir, -0.18, 0.62], [0.35 * dir, 0.72, 0.58]];
  x.save(); x.translate(cx, cy);
  x.beginPath();
  for (const [hx, hy, r] of heads) x.circle(hx * s, hy * s, r * s);
  const L = (o.tail ?? 2.6) * s, d = dir;
  x.moveTo(-0.2 * s * d, -0.55 * s);
  x.bezierCurveTo(0.8 * d * s, -1.05 * s, 1.8 * d * s, -0.55 * s, 1.6 * d * s + L * 0.3 * d, -0.75 * s);
  x.bezierCurveTo(1.8 * d * s + L * 0.5 * d, -0.9 * s, 1.6 * d * s + L * 0.9 * d, -0.62 * s, 1.4 * d * s + L * d, -0.78 * s);
  x.bezierCurveTo(1.4 * d * s + L * 0.7 * d, -0.98 * s, 1.2 * d * s + L * 0.2 * d, -1.02 * s, 0.3 * d * s, -0.98 * s);
  x.closePath();
  x.fill();
  x.cut(() => {
    x.lineCap = "round";
    for (const [hx, hy, r] of heads) {
      x.lineWidth = r * s * 0.16; x.beginPath();
      for (let i = 0; i <= 40; i++) {
        const u = i / 40, th = (o.spin ?? 1) * d * (u * 1.75 * TAU) + 1.2, rr = r * s * (0.12 + 0.62 * u);
        const px = hx * s + Math.cos(th) * rr, py = hy * s + Math.sin(th) * rr;
        if (i) x.lineTo(px, py); else x.moveTo(px, py);
      }
      x.stroke();
    }
  });
  x.restore();
}

/** 鱼鳞水波：先铺水色，再画两道弧 */
export function waves(x: Pen, o: { x0: number; x1: number; y0: number; y1: number; r: number; fill: string; line: string; lw: number }) {
  const { x0, x1, y0, y1, r, fill, line, lw } = o;
  x.fillStyle = fill; x.fillRect(x0, y1, x1 - x0, y0 - y1);
  x.strokeStyle = line; x.lineWidth = lw;
  let row = 0;
  for (let y = y0; y > y1; y -= r * 0.55, row++) {
    for (let u = x0 + (row % 2) * r; u < x1 + r; u += r * 2) {
      x.beginPath(); x.arc(u, y, r, Math.PI * 1.08, Math.PI * 1.92); x.stroke();
      x.beginPath(); x.arc(u, y, r * 0.62, Math.PI * 1.12, Math.PI * 1.88); x.stroke();
    }
  }
}

/** 波浪顶边的水面（ph 随时间变就是水在动） */
export function waterTop(x: Pen, o: { x0: number; x1: number; base: number; amp: number; len: number; bottom?: number; ph?: number }) {
  const { x0, x1, base, amp, len, ph = 0 } = o;
  const bottom = o.bottom ?? base - 1;
  x.beginPath(); x.moveTo(x0, bottom);
  for (let u = x0; u <= x1; u += 0.002) x.lineTo(u, base + amp * Math.sin((u / len) * TAU + ph) + amp * 0.4 * Math.sin((u / len) * TAU * 2.3 + ph * 1.7));
  x.lineTo(x1, bottom); x.closePath(); x.fill();
}

/** 一段枝干（两头粗细不同、微弯） */
export function limb(x: Pen, ax: number, ay: number, bx: number, by: number, w0: number, w1: number, bend = 0.15) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-6, nx = -dy / L, ny = dx / L;
  const mx = (ax + bx) / 2 + nx * L * bend, my = (ay + by) / 2 + ny * L * bend;
  x.beginPath();
  x.moveTo(ax + (nx * w0) / 2, ay + (ny * w0) / 2);
  x.quadraticCurveTo(mx + (nx * (w0 + w1)) / 4, my + (ny * (w0 + w1)) / 4, bx + (nx * w1) / 2, by + (ny * w1) / 2);
  x.lineTo(bx - (nx * w1) / 2, by - (ny * w1) / 2);
  x.quadraticCurveTo(mx - (nx * (w0 + w1)) / 4, my - (ny * (w0 + w1)) / 4, ax - (nx * w0) / 2, ay - (ny * w0) / 2);
  x.closePath(); x.fill();
}

/** 叶形（柳叶、镂空叶） */
export function leaf(x: Pen, px: number, py: number, L: number, a: number) {
  x.save(); x.translate(px, py); x.rotate(a);
  x.beginPath(); x.moveTo(-L / 2, 0); x.quadraticCurveTo(0, L * 0.38, L / 2, 0); x.quadraticCurveTo(0, -L * 0.38, -L / 2, 0); x.fill();
  x.restore();
}

/** 圆冠树（桂花）：云团冠 + 叶形镂空 + 花点（flowers 给颜色才画） */
export function osmanthus(x: Pen, o: { cx: number; by: number; h: number; seed?: number; flowers?: string; cut?: boolean; leaves?: number; nFlowers?: number; blobs?: Peak[] }) {
  const { cx, by, h, seed = 3, flowers } = o, R = mulberry(seed), s = h;
  const trunkTop = by + h * 0.45;
  limb(x, cx, by, cx - 0.02 * s, trunkTop, 0.09 * s, 0.05 * s, 0.12);
  limb(x, cx - 0.01 * s, by + h * 0.3, cx - 0.22 * s, by + h * 0.62, 0.04 * s, 0.018 * s, -0.1);
  limb(x, cx - 0.015 * s, by + h * 0.38, cx + 0.2 * s, by + h * 0.66, 0.035 * s, 0.016 * s, 0.12);
  const blobs: Peak[] = o.blobs || [[0, 0.72, 0.3], [-0.24, 0.64, 0.22], [0.24, 0.66, 0.22], [-0.12, 0.88, 0.2], [0.14, 0.9, 0.19], [-0.36, 0.52, 0.14], [0.36, 0.55, 0.14], [0, 1.0, 0.14]];
  x.beginPath();
  for (const [bx, byy, r] of blobs) {
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, k = 1 + 0.08 * Math.sin(a * 5 + bx * 20);
      const px = cx + bx * s + Math.cos(a) * r * s * k, py = by + byy * s + Math.sin(a) * r * s * k;
      if (i) x.lineTo(px, py); else x.moveTo(px, py);
    }
    x.closePath();
  }
  x.fill();
  if (o.cut !== false) {
    x.cut(() => {
      for (let i = 0; i < (o.leaves ?? 60); i++) {
        const [bx, byy, r] = blobs[Math.floor(R() * blobs.length)];
        const a = R() * TAU, rr = Math.sqrt(R()) * r * 0.78;
        leaf(x, cx + (bx + Math.cos(a) * rr) * s, by + (byy + Math.sin(a) * rr) * s, 0.035 * s * (0.6 + R() * 0.5), R() * TAU);
      }
    });
  }
  if (flowers) {
    x.fillStyle = flowers;
    for (let i = 0; i < (o.nFlowers ?? 70); i++) {
      const [bx, byy, r] = blobs[Math.floor(R() * blobs.length)];
      const a = R() * TAU, rr = Math.sqrt(R()) * r * 0.9;
      const px = cx + (bx + Math.cos(a) * rr) * s, py = by + (byy + Math.sin(a) * rr) * s, fr = 0.008 * s * (0.7 + R() * 0.6);
      x.beginPath();
      for (let k = 0; k < 4; k++) x.circle(px + Math.cos((k * TAU) / 4) * fr, py + Math.sin((k * TAU) / 4) * fr, fr * 0.8);
      x.fill();
    }
  }
}

/** 松：树干 + 层叠横向针叶团 */
export function pine(x: Pen, o: { cx: number; by: number; h: number; seed?: number; tiers?: [number, number][] }) {
  const { cx, by, h, seed = 2 } = o, R = mulberry(seed), s = h;
  limb(x, cx, by, cx + 0.06 * s, by + h * 0.9, 0.07 * s, 0.03 * s, 0.1);
  const tiers = o.tiers || [[0.95, 0.16], [0.78, 0.26], [0.6, 0.32], [0.42, 0.26]];
  for (const [ty, w] of tiers) {
    const px = cx + 0.05 * s * ty, py = by + ty * s;
    x.beginPath(); x.moveTo(px - w * s, py - 0.02 * s);
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const u = i / n, qx = px - w * s + u * 2 * w * s;
      x.quadraticCurveTo(qx - (w * s) / n, py + (0.05 + 0.03 * R()) * s * Math.sin(u * Math.PI) + 0.02 * s, qx, py + 0.03 * s * Math.sin(u * Math.PI));
    }
    x.quadraticCurveTo(px, py - 0.07 * s, px - w * s, py - 0.02 * s); x.fill();
  }
}

/** 柳：主干 + 下垂柳丝（phase 随时间变就是风吹） */
export function willow(x: Pen, o: { cx: number; by: number; h: number; seed?: number; strands?: number; phase?: number; sway?: number }) {
  const { cx, by, h, seed = 4, strands = 26, phase = 0 } = o, R = mulberry(seed), s = h;
  limb(x, cx, by, cx + 0.08 * s, by + h * 0.78, 0.08 * s, 0.04 * s, -0.12);
  limb(x, cx + 0.06 * s, by + h * 0.6, cx - 0.18 * s, by + h * 0.86, 0.035 * s, 0.015 * s, 0.15);
  limb(x, cx + 0.07 * s, by + h * 0.68, cx + 0.3 * s, by + h * 0.9, 0.03 * s, 0.012 * s, -0.15);
  x.lineCap = "round"; x.strokeStyle = x.fillStyle;
  for (let i = 0; i < strands; i++) {
    const sx = cx + (-0.3 + R() * 0.66) * s, sy = by + (0.8 + R() * 0.16) * s, L = (0.35 + R() * 0.45) * s, sway = (o.sway ?? 0.03) * s * Math.sin(phase + i);
    x.lineWidth = 0.006 * s; x.beginPath(); x.moveTo(sx, sy);
    x.bezierCurveTo(sx + 0.05 * s, sy + 0.02 * s, sx + 0.02 * s + sway * 0.5, sy - L * 0.5, sx + sway, sy - L); x.stroke();
    for (let k = 1; k < 7; k++) { const u = k / 7; leaf(x, sx + sway * u + 0.02 * s * (1 - u), sy - L * u, 0.03 * s, -Math.PI / 2 + (k % 2 ? 0.5 : -0.5)); }
  }
}

/** 芦苇 / 草丛（sway 随时间变就是风吹） */
export function reeds(x: Pen, o: { x0: number; x1: number; by: number; h: number; n?: number; seed?: number; sway?: number }) {
  const { x0, x1, by, h, n = 40, seed = 6, sway = 0 } = o, R = mulberry(seed);
  x.lineCap = "round"; x.strokeStyle = x.fillStyle;
  for (let i = 0; i < n; i++) {
    const px = lerp(x0, x1, R()), hh = h * (0.4 + R() * 0.6), lean = (R() - 0.5) * 0.3 + sway * (0.6 + R() * 0.4);
    x.lineWidth = h * 0.018; x.beginPath(); x.moveTo(px, by);
    x.quadraticCurveTo(px + lean * hh * 0.3, by + hh * 0.6, px + lean * hh, by + hh); x.stroke();
    if (R() < 0.45) leaf(x, px + lean * hh, by + hh + h * 0.04, h * 0.12, Math.PI / 2 + lean);
    else if (R() < 0.5) {
      x.save(); x.translate(px + lean * hh * 0.5, by + hh * 0.5); x.rotate(R() < 0.5 ? 0.6 : -0.6);
      x.beginPath(); x.ellipse(h * 0.06, 0, h * 0.08, h * 0.012, 0, 0, TAU); x.fill(); x.restore();
    }
  }
}

export type House = { cx: number; by: number; w: number; h: number; roof?: number; windows?: [number, number, number, number][]; win?: string; wall?: string; tile?: string; gables?: boolean };
/** 江南民居：白墙黛瓦马头墙；windows = [[dx, dy, w, h]] 相对墙左下角。g 给了就只画发光窗 */
export function jiangnanHouse(x: Pen | null, o: House, g?: Pen) {
  const { cx, by, w, h, windows = [], win = "#f4c46e", wall = "#3a4a74", tile = "#1e2848", gables = true } = o;
  const roof = o.roof ?? 0.3 * h;
  const L = cx - w / 2, top = by + h;
  if (g) { g.fillStyle = "#fff"; for (const [dx, dy, ww, hh] of windows) g.fillRect(L + dx, by + dy, ww, hh); return; }
  if (!x) return;
  x.fillStyle = wall; x.fillRect(L, by, w, h);
  x.fillStyle = tile; x.beginPath();
  x.moveTo(L - 0.06 * w, top); x.quadraticCurveTo(L + 0.05 * w, top + roof * 0.15, L + 0.08 * w, top + roof);
  x.lineTo(L + w - 0.08 * w, top + roof); x.quadraticCurveTo(L + w - 0.05 * w, top + roof * 0.15, L + w + 0.06 * w, top);
  x.lineTo(L + w + 0.07 * w, top + roof * 0.18); x.lineTo(L - 0.07 * w, top + roof * 0.18); x.closePath(); x.fill();
  x.fillRect(L - 0.06 * w, top - roof * 0.12, w * 1.12, roof * 0.14);
  if (gables) for (const side of [0, 1]) {
    const sw = 0.13 * w;
    for (const [off, k] of [[0, 1.55], [sw * 0.95, 1.15]]) {
      const gx = side ? L + w - off - sw : L + off, hh = h + roof * k;
      x.fillStyle = wall; x.fillRect(gx, by, sw, hh);
      x.fillStyle = tile; x.beginPath(); x.moveTo(gx - sw * 0.25, by + hh); x.lineTo(gx + sw * 1.25, by + hh); x.lineTo(gx + sw * 1.1, by + hh + roof * 0.22); x.lineTo(gx - sw * 0.1, by + hh + roof * 0.22); x.closePath(); x.fill();
    }
  }
  for (const [dx, dy, ww, hh] of windows) {
    x.fillStyle = win; x.fillRect(L + dx, by + dy, ww, hh);
    x.fillStyle = tile; for (let i = 1; i < 3; i++) { x.fillRect(L + dx + (ww * i) / 3 - ww * 0.04, by + dy, ww * 0.08, hh); x.fillRect(L + dx, by + dy + (hh * i) / 3 - hh * 0.04, ww, hh * 0.08); }
  }
  x.fillStyle = tile; x.fillRect(L + w * 0.44, by, w * 0.12, h * 0.55);
}

/** 亭子（飞檐） */
export function pavilion(x: Pen, o: { cx: number; by: number; w: number; h: number }) {
  const { cx, by, w, h } = o, s = w;
  x.fillRect(cx - s * 0.55, by, s * 1.1, s * 0.06);
  for (const u of [-0.42, -0.14, 0.14, 0.42]) x.fillRect(cx + u * s - s * 0.025, by + s * 0.06, s * 0.05, h * 0.55);
  x.fillRect(cx - s * 0.5, by + s * 0.06 + h * 0.18, s, s * 0.025);
  for (let i = 0; i < 9; i++) x.fillRect(cx - s * 0.48 + i * s * 0.12, by + s * 0.06, s * 0.012, h * 0.18);
  const ry = by + s * 0.06 + h * 0.55;
  x.fillRect(cx - s * 0.5, ry, s, s * 0.05);
  x.beginPath();
  x.moveTo(cx - s * 0.82, ry + s * 0.2);
  x.quadraticCurveTo(cx - s * 0.6, ry + s * 0.04, cx - s * 0.3, ry + s * 0.1);
  x.lineTo(cx + s * 0.3, ry + s * 0.1);
  x.quadraticCurveTo(cx + s * 0.6, ry + s * 0.04, cx + s * 0.82, ry + s * 0.2);
  x.quadraticCurveTo(cx + s * 0.5, ry + s * 0.2, cx + s * 0.1, ry + h * 0.38);
  x.lineTo(cx - s * 0.1, ry + h * 0.38);
  x.quadraticCurveTo(cx - s * 0.5, ry + s * 0.2, cx - s * 0.82, ry + s * 0.2);
  x.closePath(); x.fill();
  x.beginPath(); x.moveTo(cx, ry + h * 0.5); x.lineTo(cx + s * 0.04, ry + h * 0.37); x.lineTo(cx - s * 0.04, ry + h * 0.37); x.fill();
  x.beginPath(); x.circle(cx, ry + h * 0.5, s * 0.03); x.fill();
}

/** 灯笼。x 画纸面（col 等给颜色），g 给了另画发光（径向渐变白光） */
export function lantern(x: Pen | null, o: { cx: number; cy: number; r: number; col?: string; rib?: string; cap?: string; string?: boolean; tassel?: boolean; stringLen?: number }, g?: Pen) {
  const { cx, cy, r, col = "#c8352a", rib = "#7a1a14", cap = "#2b1a14", string = true, tassel = true } = o;
  if (x) {
    if (string) { x.fillStyle = cap; x.fillRect(cx - r * 0.03, cy + r * 0.9, r * 0.06, o.stringLen ?? r * 3); }
    x.fillStyle = cap; x.fillRect(cx - r * 0.45, cy + r * 0.72, r * 0.9, r * 0.2); x.fillRect(cx - r * 0.45, cy - r * 0.92, r * 0.9, r * 0.2);
    x.fillStyle = col; x.beginPath(); x.ellipse(cx, cy, r * 1.05, r * 0.85, 0, 0, TAU); x.fill();
    x.strokeStyle = rib; x.lineWidth = r * 0.06;
    for (const k of [-0.6, -0.25, 0.25, 0.6]) { x.beginPath(); x.ellipse(cx, cy, r * 1.05 * Math.abs(k), r * 0.85, 0, -Math.PI / 2, Math.PI / 2, k < 0); x.stroke(); }
    x.beginPath(); x.moveTo(cx, cy + r * 0.85); x.lineTo(cx, cy - r * 0.85); x.stroke();
    if (tassel) {
      x.fillStyle = cap; x.fillRect(cx - r * 0.04, cy - r * 1.3, r * 0.08, r * 0.4);
      x.fillStyle = col; x.beginPath(); x.moveTo(cx - r * 0.15, cy - r * 1.3); x.lineTo(cx + r * 0.15, cy - r * 1.3); x.lineTo(cx + r * 0.22, cy - r * 2.1); x.lineTo(cx - r * 0.22, cy - r * 2.1); x.closePath(); x.fill();
    }
  }
  if (g) {
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r * 1.05);
    gr.addColorStop(0, "#fff"); gr.addColorStop(0.7, "rgba(255,255,255,.75)"); gr.addColorStop(1, "rgba(255,255,255,.2)");
    g.fillStyle = gr; g.beginPath(); g.ellipse(cx, cy, r * 1.05, r * 0.85, 0, 0, TAU); g.fill();
  }
}

/** 花边圆饼（月饼一类的纹样圆盘）：char 给了就在中心写一个字 */
export function mooncake(x: Pen, o: { r: number; cx?: number; cy?: number; petals?: number; body?: string; light?: string; dark?: string; char?: string }) {
  const { r, petals = 14, body = "#c98a3a", light = "#e8b35c", dark = "#8a5520", char } = o;
  x.save(); x.translate(o.cx || 0, o.cy || 0);
  x.fillStyle = body; x.beginPath();
  for (let i = 0; i <= 200; i++) {
    const a = (i / 200) * TAU, k = 1 - 0.06 * Math.pow(Math.abs(Math.cos((a * petals) / 2)), 0.6);
    const px = Math.cos(a) * r * k, py = Math.sin(a) * r * k; if (i) x.lineTo(px, py); else x.moveTo(px, py);
  }
  x.closePath(); x.fill();
  x.strokeStyle = dark; x.lineWidth = r * 0.025; x.lineCap = "round";
  for (let i = 0; i < petals; i++) { const a = ((i + 0.5) / petals) * TAU; x.beginPath(); x.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72); x.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9); x.stroke(); }
  x.lineWidth = r * 0.03; x.beginPath(); x.arc(0, 0, r * 0.7, 0, TAU); x.stroke();
  x.fillStyle = light; x.beginPath(); x.arc(0, 0, r * 0.66, 0, TAU); x.fill();
  x.fillStyle = dark; x.beginPath(); for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; x.circle(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, r * 0.018); } x.fill();
  if (char) {
    x.lineWidth = r * 0.02; x.strokeStyle = dark; x.beginPath(); x.arc(0, 0, r * 0.47, 0, TAU); x.stroke();
    x.text(char, 0, 0, r * 0.62, { fill: dark, weight: 900 });
  }
  x.restore();
}

/** 城市楼群：x 画楼和暗窗，g 画亮窗（lit = 亮窗比例） */
export function towers(x: Pen | null, g: Pen | null, o: { x0: number; x1: number; by: number; col?: string; win?: string; dark?: string; seed?: number; hmin: number; hmax: number; wmin: number; wmax: number; cell: number; lit: number; gap: number }) {
  const R = mulberry(o.seed || 1);
  let px = o.x0;
  while (px < o.x1) {
    const w = o.wmin + R() * (o.wmax - o.wmin), h = o.hmin + R() * (o.hmax - o.hmin), top = o.by + h, kind = R();
    if (x) {
      x.fillStyle = o.col || "#2a2456"; x.fillRect(px, o.by - 0.2, w, h + 0.2);
      if (kind < 0.25) { x.fillRect(px + w * 0.2, top, w * 0.6, h * 0.06); x.fillRect(px + w * 0.47, top + h * 0.06, w * 0.06, h * 0.12); }
      else if (kind < 0.45) { x.beginPath(); x.moveTo(px, top); x.lineTo(px + w / 2, top + w * 0.5); x.lineTo(px + w, top); x.fill(); }
      else if (kind < 0.6) { x.fillRect(px + w * 0.15, top, w * 0.7, h * 0.05); x.fillRect(px + w * 0.3, top + h * 0.05, w * 0.4, h * 0.04); }
    }
    const cols = Math.max(2, Math.round(w / o.cell)), rows = Math.round(h / (o.cell * 1.4));
    for (let r = 1; r < rows; r++) for (let k = 0; k < cols; k++) {
      const lit = R() < o.lit, wx = px + ((k + 0.25) / cols) * w, wy = o.by + (r / rows) * h, ww = (w / cols) * 0.5, wh = o.cell * 0.6;
      const cool = R() < 0.15;
      if (g) { if (lit) { g.fillStyle = "#fff"; g.fillRect(wx, wy, ww, wh); } }
      else if (x) { x.fillStyle = lit ? (cool ? "#bfe6ff" : o.win || "#e8cc90") : o.dark || "#231e4a"; x.fillRect(wx, wy, ww, wh); }
    }
    px += w + o.gap * R();
  }
}

/** 夜空星点（画在天幕上） */
export function stars(x: Pen, o: { w: number; h: number; n: number; seed?: number; minY?: number; size?: number }) {
  const R = mulberry(o.seed || 5);
  for (let i = 0; i < o.n; i++) {
    const px = (R() - 0.5) * o.w, py = (R() - 0.5) * o.h, r = (0.4 + R() * R() * 1.6) * (o.size ?? 0.00022), a = 0.25 + R() * 0.6;
    if (py < (o.minY ?? -1)) continue;
    x.fillStyle = `rgba(255,246,220,${a.toFixed(3)})`; x.beginPath(); x.circle(px, py, r); x.fill();
  }
}

/** 水面上的月光倒影：一串横向小椭圆（cx 是光源 x） */
export function moonTrail(x: Pen, o: { cx: number; top: number; n?: number; w?: number; seed?: number }) {
  const R = mulberry(o.seed ?? 21);
  x.beginPath();
  for (let i = 0; i < (o.n ?? 40); i++) {
    const y = o.top - i * 0.0022 - R() * 0.001, w = ((o.w ?? 0.022) - i * 0.00035) * (0.2 + R() * 0.9), c = o.cx + (R() - 0.5) * 0.01;
    x.newSub(); x.ellipse(c, y, Math.max(0.0005, w / 2), 0.00035 + R() * 0.0004, 0, 0, TAU); x.closePath();
  }
  x.fill();
}
