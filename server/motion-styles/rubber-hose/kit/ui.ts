// 字和"胶片是个实物"的手法：胖字片名、播音员字卡（字幕）、话筒图标、旋转放射光芒、片名卡卷帘、iris、波浪边标牌、跳跳球。
// 这些函数在"屏幕坐标"里画：先 s.screen()，坐标单位是片门里的虚拟像素（横屏 1440×1080，竖屏 1080×1440）。
import { P, BG } from "./theme";
import { TAU, hash } from "./lib";
import { Toon } from "./toon";

const FAM = '"Noto Sans CJK SC"';
const setM = (T: Toon) => { const M = T.M; T.g.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]); };

/** 胖字片名：白字面 + 墨描边（字高的 14%）+ 右下墨投影；bounce(i) 返回第 i 个字的上下偏移（逐字跳） */
export function fatTitle(T: Toon, text: string, cx: number, cy: number, size: number, o: { bounce?: (i: number) => number; face?: string; track?: number; weight?: number } = {}) {
  const g = T.g; g.save(); setM(T);
  g.font = `${o.weight ?? 900} ${size}px ${FAM}`; g.textBaseline = "alphabetic"; g.textAlign = "left"; g.lineJoin = "round";
  const track = o.track ?? size * 0.02, chars = [...text];
  const ws = chars.map((c) => g.measureText(c).width + track), total = ws.reduce((a, b) => a + b, 0) - track;
  let x = cx - total / 2;
  const glyphs = chars.map((c, i) => { const r = { c, x, dy: o.bounce ? o.bounce(i) : 0 }; x += ws[i]; return r; });
  const base = cy + size * 0.36;
  for (const L of glyphs) { g.fillStyle = P.ink; g.strokeStyle = P.ink; g.lineWidth = size * 0.16; g.strokeText(L.c, L.x + size * 0.06, base + L.dy + size * 0.07); g.fillText(L.c, L.x + size * 0.06, base + L.dy + size * 0.07); }
  for (const L of glyphs) { g.strokeStyle = P.ink; g.lineWidth = size * 0.14; g.strokeText(L.c, L.x, base + L.dy); }
  for (const L of glyphs) { g.fillStyle = o.face ?? P.white; g.fillText(L.c, L.x, base + L.dy); }
  g.restore();
  return total;
}
/** 逐字波浪跳：每拍一跳，第 i 个字晚 lag 拍；h = 跳高（虚拟像素）。beats = 拍两格后的拍数 */
export const waveHop = (beats: number, h = 26, lag = 0.12, offset = 0) => (i: number) => -Math.pow(Math.max(0, Math.cos((beats - (i + offset) * lag) * Math.PI)), 6) * h;

/** 细字副标题（墨色、字距加宽，旧版 Limelight 大写的替代） */
export function subLine(T: Toon, text: string, cx: number, cy: number, size = 40, col: string = P.ink) {
  const g = T.g; g.save(); setM(T);
  g.font = `700 ${size}px ${FAM}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = col;
  g.letterSpacing = `${size * 0.25}px`;
  g.fillText(text, cx, cy); g.restore();
}

/** 30 年代丝带话筒小图标 */
export function mic(T: Toon, x: number, y: number, s: number, col: string = P.paper) {
  const g = T.g; g.save(); setM(T); g.translate(x, y); g.scale(s, s);
  g.strokeStyle = col; g.lineWidth = 2.4; g.lineCap = "round";
  g.beginPath(); g.roundRect(-9, -22, 18, 28, 9); g.stroke();
  for (const yy of [-15, -9, -3, 3]) { g.beginPath(); g.moveTo(-5, yy); g.lineTo(5, yy); g.stroke(); }
  g.beginPath(); g.arc(0, -8, 14, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  g.beginPath(); g.moveTo(0, 6); g.lineTo(0, 16); g.moveTo(-8, 16); g.lineTo(8, 16); g.stroke();
  g.restore();
}

/** 播音员字卡：近黑牌（92%）+ 白色双线框 + 四角点环花饰 + 话筒图标，纸白字。w 固定时字卡不随字变宽 */
export function captionPlate(T: Toon, lines: string[], cx: number, cy: number, o: { size?: number; w?: number; icon?: boolean } = {}) {
  const g = T.g, size = o.size ?? 38; g.save(); setM(T);
  g.font = `500 ${size}px ${FAM}`; g.textAlign = "center"; g.textBaseline = "middle";
  const tw = Math.max(0, ...lines.map((l) => g.measureText(l).width)), padX = size * 1.0, micW = o.icon === false ? 0 : size * 1.05;
  const w = o.w ?? tw + padX * 2 + micW, lh = size * 1.32, h = size * 1.9 + (lines.length - 1) * lh, x0 = cx - w / 2, y0 = cy - h / 2;
  g.fillStyle = "rgba(12,11,10,.92)"; g.beginPath(); g.roundRect(x0, y0, w, h, size * 0.22); g.fill();
  g.strokeStyle = P.paper; g.lineWidth = 2.2; g.beginPath(); g.roundRect(x0 + 7, y0 + 7, w - 14, h - 14, size * 0.16); g.stroke();
  g.lineWidth = 1; g.beginPath(); g.roundRect(x0 + 12, y0 + 12, w - 24, h - 24, size * 0.12); g.stroke();
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const ax = sx > 0 ? x0 + 12 : x0 + w - 12, ay = sy > 0 ? y0 + 12 : y0 + h - 12;
    g.fillStyle = P.paper; g.beginPath(); g.arc(ax + sx * 7, ay + sy * 7, 3.2, 0, 7); g.fill();
    g.lineWidth = 1.4; g.beginPath(); g.arc(ax + sx * 7, ay + sy * 7, 7.5, 0, 7); g.stroke();
  }
  g.restore();
  if (micW) mic(T, x0 + padX * 0.55 + micW * 0.45, cy + 2, (size / 38) * 1.05);
  g.save(); setM(T); g.font = `500 ${size}px ${FAM}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = P.paper;
  lines.forEach((l, i) => g.fillText(l, cx + micW / 2, cy + size * 0.04 + (i - (lines.length - 1) / 2) * lh));
  g.restore();
  return { x0, y0, w, h };
}
/** 量字宽（字卡定宽用） */
export function textWidth(T: Toon, text: string, size: number, weight = 500) {
  const g = T.g; g.save(); g.font = `${weight} ${size}px ${FAM}`; const w = g.measureText(text).width; g.restore(); return w;
}

/** 旋转放射光芒：24 瓣两灰交替，0.22 弧度/秒（片名卡、片尾卡、亮相） */
export function sunburst(T: Toon, cx: number, cy: number, t: number, o: { n?: number; speed?: number; a?: string; b?: string; r?: number } = {}) {
  const g = T.g, n = o.n ?? 24; g.save(); setM(T); g.translate(cx, cy); g.rotate(t * (o.speed ?? 0.22));
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? o.a ?? BG.sunA : o.b ?? BG.sunB; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, o.r ?? 1600, (i / n) * TAU, ((i + 1) / n) * TAU); g.fill(); }
  g.restore();
}

/** 奶白圆角牌：粗墨框 9 + 内细框 3；breath = 呼吸相位（牌随拍呼吸 ±1%） */
export function cardPlate(T: Toon, cx: number, cy: number, w: number, h: number, breath = 0, o: { wavy?: boolean } = {}) {
  const g = T.g; g.save(); setM(T);
  g.translate(cx, cy); g.scale(1 - breath * 0.008, 1 + breath * 0.012);
  g.fillStyle = BG.card; g.strokeStyle = P.ink; g.lineWidth = 9; g.beginPath();
  if (o.wavy) {
    const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
    g.moveTo(x0, y0);
    for (let x = x0; x <= x1; x += 10) g.lineTo(x, y0 + Math.sin(((x - x0) / w) * TAU * 3) * 14);
    for (let x = x1; x >= x0; x -= 10) g.lineTo(x, y1 + Math.sin(((x - x0) / w) * TAU * 3 + Math.PI) * 14);
    g.closePath(); g.fill(); g.stroke();
  } else {
    g.roundRect(-w / 2, -h / 2, w, h, 60); g.fill(); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.roundRect(-w / 2 + 23, -h / 2 + 23, w - 46, h - 46, 44); g.stroke();
  }
  g.restore();
}

/**
 * 片名卡：旋转光芒 + 奶白牌 + 胖字标题逐字跳 + 副标题；roll 0..1 时整张卡像卷帘一样往上卷走，
 * 下沿带一根深灰卷轴（卷走后露出下面已经画好的场景）。VW/VH = 片门虚拟尺寸。
 */
export function titleCard(T: Toon, o: { VW: number; VH: number; t: number; beats: number; breath: number; title: string[]; sub?: string; roll?: number; size?: number }) {
  const { VW, VH } = o, roll = o.roll ?? 0;
  if (roll >= 1) return;
  const g = T.g, lift = roll * (VH + 100);
  const k = Math.min(1, (VW * 0.82) / 1060), cw = 1060 * k, ch = (o.title.length > 1 ? 490 : 400) * k;
  g.save(); setM(T); g.beginPath(); g.rect(-40, -100 - lift, VW + 80, VH + 100); g.clip();
  T.push(); T.translate(0, -lift);
  sunburst(T, VW / 2, VH / 2, o.t);
  cardPlate(T, VW / 2, VH / 2, cw, ch, o.breath);
  const size = (o.size ?? 150) * k, n = o.title.length;
  let off = 0;
  o.title.forEach((line, i) => { const y = VH / 2 - ch * 0.16 + (i - (n - 1) / 2) * size * 1.12 - (o.sub ? 0 : -ch * 0.08); fatTitle(T, line, VW / 2, y, size, { bounce: waveHop(o.beats, 26 * k, 0.12, off) }); off += [...line].length; });
  if (o.sub) subLine(T, o.sub, VW / 2, VH / 2 + ch * 0.36, 36 * k);
  T.pop();
  g.restore();
  if (roll > 0) {
    const y = VH - lift; g.save(); setM(T);
    g.fillStyle = BG.trim; g.strokeStyle = P.ink; g.lineWidth = 6; g.beginPath(); g.roundRect(-18, y - 14, VW + 36, 58, 29); g.fill(); g.stroke();
    g.fillStyle = "rgba(255,255,250,.35)"; g.fillRect(0, y - 2, VW, 8); g.restore();
  }
}

/** iris：圆外涂黑（#050505）。cx, cy, r 是屏幕虚拟坐标；r ≥ 片门对角线时等于全开 */
export function iris(T: Toon, cx: number, cy: number, r: number, VW: number, VH: number) {
  const g = T.g; g.save(); setM(T); g.fillStyle = "#050505"; g.beginPath(); g.rect(-60, -60, VW + 120, VH + 120); g.arc(cx, cy, Math.max(0, r), 0, TAU, true); g.fill("evenodd"); g.restore();
}
/** iris 全开所需半径 */
export const irisFull = (VW: number, VH: number) => Math.hypot(VW, VH) / 2 + 20;

/** 跳跳球（唱词卡）：words 是各词中心 x，ball 在词与词之间按拍抛物线跳（beats = 拍数，每拍一个词） */
export function bouncingBall(T: Toon, xs: number[], y: number, beats: number, r = 16, h = 70) {
  if (!xs.length) return;
  const i = Math.max(0, Math.min(xs.length - 1, Math.floor(beats))), u = Math.min(1, Math.max(0, beats - Math.floor(beats)));
  const a = xs[i], b = xs[Math.min(xs.length - 1, i + 1)], x = a + (b - a) * u, yy = y - 4 * h * u * (1 - u);
  const squash = u < 0.12 ? 1 - (0.12 - u) * 2 : 1;
  const g = T.g; g.save(); setM(T);
  g.fillStyle = P.white; g.strokeStyle = P.ink; g.lineWidth = 5; g.beginPath(); g.ellipse(x, yy - r * squash, r * (2 - squash), r * squash, 0, 0, TAU); g.fill(); g.stroke();
  g.restore();
}

/** 屏幕坐标里的一行纸白小字（片尾小字、招牌） */
export function smallText(T: Toon, text: string, cx: number, cy: number, size = 26, col: string = P.ink, weight = 500) {
  const g = T.g; g.save(); setM(T); g.font = `${weight} ${size}px ${FAM}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = col; g.fillText(text, cx, cy); g.restore();
}
/** 片子烧穿（"片子断了"式结尾）：p 0..1，从 (cx,cy) 起一圈焦黑边、中间烧成白 */
export function filmBurn(T: Toon, cx: number, cy: number, p: number, seed = 1) {
  const g = T.g; g.save(); setM(T);
  const R = p * 1000;
  const blob = (k: number, col: string) => {
    g.fillStyle = col; g.beginPath();
    for (let i = 0; i <= 48; i++) { const a = (i / 48) * TAU, rr = R * k * (0.82 + hash(i * 3.3 + seed) * 0.3); g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  };
  blob(1.1, P.ink); blob(1.0, P.dmid); blob(0.9, P.white);
  g.restore();
}
