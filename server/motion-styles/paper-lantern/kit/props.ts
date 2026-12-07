// 室内道具剪纸（正视）：圆窗窗棂、蒸笼、灶、罐、碗、茶壶、吊灯、桌椅、礼盒、字条。颜色由调用方先设 fillStyle。
import { Pen } from "./pen";
import { TAU, mulberry } from "./theme";

/** 圆窗：在墙层里先挖圆洞，再画冰裂纹（ice）或方格（grid）窗棂，bar = 窗棂粗细 */
export function roundWindow(x: Pen, cx: number, cy: number, r: number, bar: number, style: "ice" | "grid" = "ice") {
  x.cut(() => { x.beginPath(); x.circle(cx, cy, r); x.fill(); });
  x.save(); x.beginPath(); x.circle(cx, cy, r); x.clip();
  x.strokeStyle = x.fillStyle; x.lineWidth = bar; x.lineCap = "square";
  if (style === "ice") {
    const R = mulberry(9), pts: [number, number][] = [];
    for (let i = 0; i < 14; i++) { const a = R() * TAU, rr = Math.sqrt(R()) * r * 0.9; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
    for (const p of pts) {
      const q = pts.map((o) => [o, Math.hypot(o[0] - p[0], o[1] - p[1])] as const).sort((a, b) => a[1] - b[1]).slice(1, 4);
      for (const [o] of q) { x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(o[0], o[1]); x.stroke(); }
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.2;
      const p = pts.map((o) => [o, Math.hypot(o[0] - cx - Math.cos(a) * r, o[1] - cy - Math.sin(a) * r)] as const).sort((u, v) => u[1] - v[1])[0][0];
      x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(cx + Math.cos(a) * r * 1.1, cy + Math.sin(a) * r * 1.1); x.stroke();
    }
  } else {
    const n = 6;
    for (let i = -n; i <= n; i++) {
      x.beginPath(); x.moveTo(cx + ((i * r) / n) * 1.1, cy - r); x.lineTo(cx + ((i * r) / n) * 1.1, cy + r); x.stroke();
      x.beginPath(); x.moveTo(cx - r, cy + ((i * r) / n) * 1.1); x.lineTo(cx + r, cy + ((i * r) / n) * 1.1); x.stroke();
    }
  }
  x.restore();
  x.lineWidth = bar * 2.2; x.strokeStyle = x.fillStyle; x.beginPath(); x.circle(cx, cy, r); x.stroke();
}

const roundRect = (x: Pen, l: number, b: number, w: number, h: number, r: number) => {
  x.beginPath(); x.moveTo(l + r, b); x.lineTo(l + w - r, b); x.quadraticCurveTo(l + w, b, l + w, b + r); x.lineTo(l + w, b + h - r);
  x.quadraticCurveTo(l + w, b + h, l + w - r, b + h); x.lineTo(l + r, b + h); x.quadraticCurveTo(l, b + h, l, b + h - r); x.lineTo(l, b + r); x.quadraticCurveTo(l, b, l + r, b); x.closePath();
};
const strokeRect = (x: Pen, l: number, b: number, w: number, h: number) => { x.beginPath(); x.rect(l, b, w, h); x.stroke(); };

/** 蒸笼叠：n 层，band 是箍的颜色 */
export function steamers(x: Pen, cx: number, by: number, w: number, n: number, col: string, band: string) {
  const h = w * 0.28;
  for (let i = 0; i < n; i++) {
    const y = by + i * h * 0.92;
    x.fillStyle = col; roundRect(x, cx - w / 2, y, w, h, h * 0.2); x.fill();
    x.fillStyle = band; x.fillRect(cx - w / 2, y + h * 0.38, w, h * 0.1);
    for (let k = 1; k < 8; k++) x.fillRect(cx - w / 2 + (k * w) / 8, y + h * 0.12, w * 0.006, h * 0.7);
  }
  const y = by + n * h * 0.92;
  x.fillStyle = col; x.beginPath(); x.moveTo(cx - w / 2, y); x.quadraticCurveTo(cx, y + h * 1.1, cx + w / 2, y); x.closePath(); x.fill();
  x.beginPath(); x.circle(cx, y + h * 0.58, w * 0.05); x.fill();
}
/** 灶台：mouth 是灶口颜色（可以在 glowDraw 里同位置画白色让火光发亮） */
export function stove(x: Pen, cx: number, by: number, w: number, h: number, col: string, mouth: string) {
  x.fillStyle = col; x.fillRect(cx - w / 2, by, w, h); x.fillRect(cx - w * 0.55, by + h, w * 1.1, h * 0.08);
  x.fillStyle = mouth; x.beginPath(); x.moveTo(cx - w * 0.14, by); x.lineTo(cx - w * 0.14, by + h * 0.3); x.arc(cx, by + h * 0.3, w * 0.14, Math.PI, 0, true); x.lineTo(cx + w * 0.14, by); x.closePath(); x.fill();
}
export function jar(x: Pen, cx: number, by: number, w: number, h: number) {
  x.beginPath(); x.moveTo(cx - w * 0.3, by); x.bezierCurveTo(cx - w * 0.6, by + h * 0.3, cx - w * 0.55, by + h * 0.8, cx - w * 0.25, by + h * 0.88); x.lineTo(cx - w * 0.22, by + h); x.lineTo(cx + w * 0.22, by + h); x.lineTo(cx + w * 0.25, by + h * 0.88);
  x.bezierCurveTo(cx + w * 0.55, by + h * 0.8, cx + w * 0.6, by + h * 0.3, cx + w * 0.3, by); x.closePath(); x.fill();
}
export function bowl(x: Pen, cx: number, by: number, w: number, h: number) {
  x.beginPath(); x.moveTo(cx - w / 2, by + h); x.quadraticCurveTo(cx - w * 0.45, by + h * 0.1, cx - w * 0.15, by + h * 0.08); x.lineTo(cx - w * 0.15, by); x.lineTo(cx + w * 0.15, by); x.lineTo(cx + w * 0.15, by + h * 0.08); x.quadraticCurveTo(cx + w * 0.45, by + h * 0.1, cx + w / 2, by + h); x.closePath(); x.fill();
}
export function teapot(x: Pen, cx: number, by: number, s: number) {
  x.beginPath(); x.ellipse(cx, by + s * 0.4, s * 0.5, s * 0.4, 0, 0, TAU); x.fill();
  x.fillRect(cx - s * 0.15, by + s * 0.75, s * 0.3, s * 0.12); x.beginPath(); x.circle(cx, by + s * 0.92, s * 0.07); x.fill();
  x.beginPath(); x.moveTo(cx + s * 0.4, by + s * 0.45); x.quadraticCurveTo(cx + s * 0.75, by + s * 0.5, cx + s * 0.8, by + s * 0.8); x.lineTo(cx + s * 0.72, by + s * 0.8); x.quadraticCurveTo(cx + s * 0.65, by + s * 0.6, cx + s * 0.4, by + s * 0.3); x.fill();
  x.lineWidth = s * 0.08; x.strokeStyle = x.fillStyle; x.beginPath(); x.arc(cx - s * 0.55, by + s * 0.45, s * 0.2, Math.PI * 0.4, Math.PI * 1.6); x.stroke();
}
/** 吊灯：x 画灯罩和灯泡，g 给了只画发光的灯泡 */
export function pendant(x: Pen | null, cx: number, cy: number, s: number, col: string, g?: Pen) {
  if (g) { g.fillStyle = "#fff"; g.beginPath(); g.ellipse(cx, cy - s * 0.02, s * 0.25, s * 0.1, 0, 0, TAU); g.fill(); return; }
  if (!x) return;
  x.fillStyle = col; x.fillRect(cx - s * 0.02, cy + s * 0.4, s * 0.04, 1);
  x.beginPath(); x.moveTo(cx - s * 0.08, cy + s * 0.4); x.lineTo(cx + s * 0.08, cy + s * 0.4); x.lineTo(cx + s * 0.5, cy); x.lineTo(cx - s * 0.5, cy); x.closePath(); x.fill();
  x.fillStyle = "#ffe2a8"; x.beginPath(); x.ellipse(cx, cy - s * 0.02, s * 0.25, s * 0.1, 0, 0, TAU); x.fill();
  x.fillStyle = col;
}
/** 桌（正视）：ty 是桌面高度 */
export function table(x: Pen, cx: number, ty: number, w: number, h: number, top = 0.012) {
  x.fillRect(cx - w / 2, ty - top, w, top); x.fillRect(cx - w / 2 + w * 0.02, ty - top * 2, w * 0.96, top);
  x.fillRect(cx - w / 2 + w * 0.05, ty - h, w * 0.03, h); x.fillRect(cx + w / 2 - w * 0.08, ty - h, w * 0.03, h);
  x.fillRect(cx - w / 2 + w * 0.05, ty - h * 0.7, w * 0.9, top * 0.5);
}
/** 椅（侧视）：dir = 1 椅背在左（人面朝右） */
export function chair(x: Pen, cx: number, by: number, s: number, dir = 1) {
  const bx = cx - dir * s * 0.22;
  x.fillRect(bx - s * 0.025, by, s * 0.05, s * 1.0);
  x.fillRect(cx + dir * s * 0.2 - s * 0.025, by, s * 0.05, s * 0.45);
  x.fillRect(cx - s * 0.26, by + s * 0.43, s * 0.52, s * 0.05);
  x.fillRect(Math.min(bx, bx + dir * s * 0.02) - s * 0.02, by + s * 0.98, s * 0.09, s * 0.04);
}
/** 礼盒（正视）：盒身 + 回纹金边 */
export function boxFront(x: Pen, cx: number, by: number, w: number, h: number, col: string, gold: string) {
  x.fillStyle = col; x.fillRect(cx - w / 2, by, w, h);
  x.strokeStyle = gold; x.lineWidth = h * 0.035; strokeRect(x, cx - w / 2 + h * 0.08, by + h * 0.08, w - h * 0.16, h * 0.84);
  x.lineWidth = h * 0.015; strokeRect(x, cx - w / 2 + h * 0.14, by + h * 0.14, w - h * 0.28, h * 0.72);
  for (const sx of [-1, 1]) for (const sy of [0, 1]) {
    const px = cx + sx * (w / 2 - h * 0.14), py = by + (sy ? h - h * 0.14 : h * 0.14), k = sy ? -1 : 1;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px - sx * h * 0.12, py); x.lineTo(px - sx * h * 0.12, py + k * h * 0.12); x.lineTo(px - sx * h * 0.05, py + k * h * 0.12); x.lineTo(px - sx * h * 0.05, py + k * h * 0.05); x.stroke();
  }
}
/** 字条 / 标签：lines = [[文字, 相对中心的 y, 字高]] */
export function label(x: Pen, cx: number, cy: number, w: number, h: number, lines: [string, number, number][], o: { rot?: number; paper?: string; line?: string; ink?: string } = {}) {
  x.save(); x.translate(cx, cy); x.rotate(o.rot || 0);
  x.fillStyle = o.paper || "#f4ecd8"; x.fillRect(-w / 2, -h / 2, w, h);
  x.fillStyle = o.line || "#c0392b"; x.fillRect(-w / 2, h / 2 - h * 0.16, w, h * 0.05);
  for (const [s, dy, size] of lines) x.text(s, 0, dy, size, { fill: o.ink || "#2a1a12", weight: 500 });
  x.restore();
}
