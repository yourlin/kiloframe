// 舞台：前台木框（雕花横楣 + 立柱 + 台口）、前排小观众后脑剪影、前景立柱（转场）、片名 / 片尾镂空皮影牌
import { Piece, piece, drawPiece, fill, cut, cutLine, ink, within, smooth, poly, cloud, beads, beadLine, plum, lattice, coin, meander, DYE, canvas } from './carve';
import { Mat } from './lib';
import { FONT } from './theme';

/** 戏台木框（画在前景层）：rect = 布在幕布坐标里的范围 [x0,y0,x1,y1]（横屏默认 0,0,1920,1080，竖屏 0,0,1080,1920）；
 *  横楣（金色云头卷 + 金线）、两根立柱（金线内框）、台口；spill = 布透出来的光照在木框内沿上的强度 0～2 */
export function drawFrame(g: CanvasRenderingContext2D, Cam: Mat, spill = 1, rect: number[] = [0, 0, 1920, 1080]) {
  const [X0, Y0, X1, Y1] = rect, W = X1 - X0;
  g.save(); g.setTransform(Cam[0], Cam[1], Cam[2], Cam[3], Cam[4], Cam[5]);
  const lac = '#2a0d08', lac2 = '#46140c', gold = '#8a6430';
  // 横楣
  g.fillStyle = lac; g.fillRect(X0 - 900, Y0 - 900, W + 1800, 900);
  g.fillStyle = lac2; g.fillRect(X0 - 300, Y0 - 200, W + 600, 170);
  // 横楣雕花：一排云头卷 + 回纹金线
  g.strokeStyle = gold; g.lineWidth = 3;
  for (let x = X0 - 260; x < X1 + 280; x += 120) { g.beginPath(); for (let i = 0; i <= 30; i++) { const a = i / 30 * Math.PI * 2.1, r = 34 * (1 - i / 30 * .75); const px = x + 60 + Math.cos(a) * r, py = Y0 - 115 + Math.sin(a) * r * .7; if (i) g.lineTo(px, py); else g.moveTo(px, py); } g.stroke(); }
  g.beginPath(); g.moveTo(X0 - 300, Y0 - 200); g.lineTo(X1 + 300, Y0 - 200); g.moveTo(X0 - 300, Y0 - 30); g.lineTo(X1 + 300, Y0 - 30); g.stroke();
  g.fillStyle = '#6a1a10'; g.fillRect(X0 - 300, Y0 - 30, W + 600, 30);
  // 立柱
  for (const x of [X0 - 230, X1]) {
    const gr = g.createLinearGradient(x, 0, x + 230, 0); gr.addColorStop(0, '#1a0806'); gr.addColorStop(.5, '#3e110a'); gr.addColorStop(1, '#1a0806');
    g.fillStyle = gr; g.fillRect(x, Y0 - 900, 230, Y1 - Y0 + 1800);
    g.strokeStyle = gold; g.lineWidth = 2.5; g.strokeRect(x + 24, Y0 + 60, 182, Y1 - Y0 - 180);
  }
  g.fillStyle = '#0c0403'; g.fillRect(X0 - 1400, Y0 - 900, 1170, Y1 - Y0 + 1800); g.fillRect(X1 + 230, Y0 - 900, 1170, Y1 - Y0 + 1800);
  // 台口（下沿）
  g.fillStyle = lac; g.fillRect(X0 - 900, Y1, W + 1800, 900);
  g.fillStyle = '#5a170d'; g.fillRect(X0 - 300, Y1, W + 600, 46);
  g.strokeStyle = gold; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X0 - 300, Y1 + 46); g.lineTo(X1 + 300, Y1 + 46); g.stroke();
  // 内沿受光（布透出来的暖光照在木头上）
  g.globalCompositeOperation = 'lighter';
  const sp = (x0: number, y0: number, x1: number, y1: number, gx0: number, gy0: number, gx1: number, gy1: number) => { const gr = g.createLinearGradient(gx0, gy0, gx1, gy1); gr.addColorStop(0, `rgba(255,170,90,${.32 * spill})`); gr.addColorStop(1, 'rgba(255,150,70,0)'); g.fillStyle = gr; g.fillRect(x0, y0, x1 - x0, y1 - y0); };
  sp(X0 - 300, Y0 - 120, X1 + 300, Y0, 0, Y0, 0, Y0 - 120); sp(X0 - 300, Y1, X1 + 300, Y1 + 120, 0, Y1, 0, Y1 + 120); sp(X0 - 160, Y0 - 30, X0, Y1 + 30, X0, 0, X0 - 160, 0); sp(X1, Y0 - 30, X1 + 160, Y1 + 30, X1, 0, X1 + 160, 0);
  g.restore();
}
/** 前排小观众后脑剪影（视口坐标，按画面宽高排在底边）：a 不透明度，t 秒（轻微晃动） */
export function drawAudience(g: CanvasRenderingContext2D, a = 1, t = 0) {
  if (a <= 0) return;
  const W = g.canvas.width, H = g.canvas.height, k = Math.min(W, H) / 1080;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = a; g.fillStyle = '#080404'; g.filter = `blur(${3 * k}px)`;
  const heads = [[.135, -70, 95, 1], [.29, -40, 110, 0], [.46, -20, 90, 1], [.69, -50, 105, 0], [.855, -30, 95, 1]];
  heads.forEach(([fx, dy, r0, bun], i) => {
    const x = fx * W, y = H + dy * k, r = r0 * k * (W < H ? .8 : 1);
    const bob = Math.sin(t * 1.3 + i * 2) * 3 * k;
    g.beginPath(); g.ellipse(x, y + bob, r * .78, r, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(x, y + r * 1.25 + bob, r * 1.8, r * .9, 0, 0, 7); g.fill();
    if (bun) { g.beginPath(); g.arc(x + r * .1, y - r * .95 + bob, r * .32, 0, 7); g.fill(); }
  });
  g.restore();
}
/** 前景立柱（转场遮挡，视口坐标）：x = 立柱中心像素；从画面右外侧移到中间就是一次擦过（宽约 0.78 个画面宽） */
export function drawPillar(g: CanvasRenderingContext2D, x: number) {
  const W = g.canvas.width, H = g.canvas.height, k = Math.min(W, H) / 1080;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = `blur(${14 * k}px)`;
  const w = W * .78, gr = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  gr.addColorStop(0, 'rgba(12,4,3,0)'); gr.addColorStop(.08, '#120604'); gr.addColorStop(.45, '#3a1009'); gr.addColorStop(.55, '#2a0b07'); gr.addColorStop(.92, '#0e0503'); gr.addColorStop(1, 'rgba(12,4,3,0)');
  g.fillStyle = gr; g.fillRect(x - w / 2, -40, w, H + 80);
  g.globalCompositeOperation = 'lighter'; const rg = g.createLinearGradient(x - w / 2, 0, x - w / 2 + 160 * k, 0); rg.addColorStop(0, 'rgba(255,160,80,0)'); rg.addColorStop(.6, 'rgba(255,160,80,.16)'); rg.addColorStop(1, 'rgba(255,160,80,0)'); g.fillStyle = rg; g.fillRect(x - w / 2, -40, 200 * k, H + 80);
  g.restore();
}
// —— 镂空字皮影牌 ——
export type PlaqueLine = { text: string; size: number; y: number; weight?: number; ls?: number; x?: number; bars?: number };
/** 镂空字皮影牌：w×h 幕布单位，lines 每行字（字号、行中心 y、字重、字距），seal = 右上角朱印里镂空的字（2～4 字，可省） */
export function plaquePiece(w: number, h: number, lines: PlaqueLine[], seal?: string, seedN = 0): Piece {
  return piece([-w / 2 - 30, -h / 2 - 30, w / 2 + 30, h / 2 + 30], g => {
    const outer = (q: CanvasRenderingContext2D) => { const r = 26; q.moveTo(-w / 2 + r, -h / 2); q.lineTo(w / 2 - r, -h / 2); q.quadraticCurveTo(w / 2 + 14, -h / 2 - 14, w / 2, -h / 2 + r); q.lineTo(w / 2, h / 2 - r); q.quadraticCurveTo(w / 2 + 14, h / 2 + 14, w / 2 - r, h / 2); q.lineTo(-w / 2 + r, h / 2); q.quadraticCurveTo(-w / 2 - 14, h / 2 + 14, -w / 2, h / 2 - r); q.lineTo(-w / 2, -h / 2 + r); q.quadraticCurveTo(-w / 2 - 14, -h / 2 - 14, -w / 2 + r, -h / 2); q.closePath(); };
    fill(g, '#3a1a10', outer);
    // 边框：红 + 绿角花，回纹
    const band = (q: CanvasRenderingContext2D) => { outer(q); q.rect(-w / 2 + 26, -h / 2 + 26, w - 52, h - 52); };
    fill(g, DYE.red, band);
    within(g, band, () => { meander(g, -w / 2 + 30, -h / 2 + 20, w / 2 - 30, 5, 1.6); meander(g, -w / 2 + 30, h / 2 - 7, w / 2 - 30, 5, 1.6); for (let y = -h / 2 + 40; y < h / 2 - 30; y += 22) { coin(g, -w / 2 + 13, y, 6); coin(g, w / 2 - 13, y, 6); } });
    for (const [x, y] of [[-w / 2 + 13, -h / 2 + 13], [w / 2 - 13, -h / 2 + 13], [-w / 2 + 13, h / 2 - 13], [w / 2 - 13, h / 2 - 13]]) { fill(g, DYE.green, q => q.arc(x, y, 20, 0, 7)); cloud(g, x, y, 12, 0, 2, 1); ink(g, 2, q => q.arc(x, y, 20, 0, 7)); }
    ink(g, 2.5, outer); ink(g, 1.8, q => q.rect(-w / 2 + 26, -h / 2 + 26, w - 52, h - 52));
    // 镂空字
    g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const L of lines) { g.font = `${L.weight ?? 900} ${L.size}px ${FONT.cjk}`; g.letterSpacing = (L.ls || 0) + 'px'; g.fillText(L.text, L.x || 0, L.y); }
    g.restore();
    // 字里留几道皮筋（刻字的连筋，镂空字的做法）
    for (const L of lines) if (L.bars) for (let k = 0; k < L.bars; k++) { const x = -w / 2 + 60 + (k + .5) * (w - 120) / L.bars; ink(g, 2.4, q => { q.moveTo(x, L.y - L.size * .45); q.lineTo(x + 6, L.y + L.size * .45); }, '#3a1a10'); }
    // 朱印（字镂空）
    if (seal) { const sx = w / 2 - 150, sy = -h / 2 + 50, n = [...seal].length, half = Math.ceil(n / 2); fill(g, '#b3261b', q => q.rect(sx, sy, 90, 90)); g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.font = `900 ${n > 2 ? 34 : 40}px ${FONT.cjk}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '0px';
      const chars = [...seal]; if (n <= 2) g.fillText(seal, sx + 45, sy + 46); else { g.fillText(chars.slice(0, half).join(''), sx + 45, sy + 26); g.fillText(chars.slice(half).join(''), sx + 45, sy + 66); } g.restore(); ink(g, 2, q => q.rect(sx, sy, 90, 90)); }
  }, { ss: 2, seed: 50 + seedN });
}
const PCACHE = new Map<string, Piece>();
/** 带缓存的 plaquePiece：同样的参数只刻一次 */
export function plaque(w: number, h: number, lines: PlaqueLine[], seal?: string): Piece {
  const key = JSON.stringify([w, h, lines, seal]);
  if (!PCACHE.has(key)) PCACHE.set(key, plaquePiece(w, h, lines, seal, PCACHE.size));
  return PCACHE.get(key);
}
