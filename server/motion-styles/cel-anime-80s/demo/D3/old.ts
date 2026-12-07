// 旧示范片《City Lights》的两个镜头函数（胸像 + 光带、高架桥俯瞰夜湾）；只用来学写法。
import { W, H, TAU, LWK, rgba, mix, vgrad, airbrush, hash, rng, poly, path, cel, line, canvas, PAL, head80, hand, HER, rain, splashes, speedLines, flare, lamp, trail, celLayer, drawLoop, riderSide, LAMPS, NEON, titleBackdrop, chromeTitle, q12, q8, f12, seg, clamp, ease, beatGrid } from "../../kit/cel-anime-80s";

export function bustShot(S, o: any = {}) {
  const { g, e, t, lt } = S, P = PAL.night;
  vgrad(g, 0, 0, W, H, [[0, '#0e0824'], [1, '#2a1034']]);
  // 背景：横向拉长的霓虹光条（速度感）
  const R = rng(61);
  for (let i = 0; i < 34; i++) {
    const y = R() * H, h = 6 + R() * 40, L = 400 + R() * 900, v = 2400 + R() * 2400, col = NEON[i % NEON.length];
    const x = ((R() * 4000 - lt * v) % 4400 + 4400) % 4400 - 1200;
    for (const [ctx, a] of [[g, .3], [e, .35]]) { const gr = ctx.createLinearGradient(x, 0, x + L, 0); gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(.5, rgba(col, a)); gr.addColorStop(1, rgba(col, 0)); ctx.fillStyle = gr; ctx.fillRect(x, y, L, h); }
  }
  const fr = f12(t), shx = (hash(fr * 2.1) - .5) * 4, shy = (hash(fr * 3.3) - .5) * 4;
  const s = 2.55, narrow = o.narrow ?? .35;
  celLayer(S, c => {
    c.translate(870 + shx, 470 + shy); c.scale(s, s);
    const blink = Math.floor(q8(t) * 8) === Math.floor((S.t - lt + 1.25) * 8);   // 一次快速眨眼（1 张）
    head80(c, P, { view: 'q', expr: blink ? 'closed' : 'determined', ph: (fr % 4) / 4, wind: 1, look: [.35, 0], reflect: '#35e7ff', rim: { c: '#ff6ad0', d: [1.6, 1.2] } });
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop';
    for (let k = 0; k < 3; k++) {   // 光带：从右往左扫过（她向右骑）
      const col = ['#ff3fa4', '#35e7ff', '#ffd23f'][k], x = W + 300 - ((lt * 1500 + k * 700) % 2600);
      const gr = c.createLinearGradient(x - 160, 0, x + 160, 0); gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(.5, rgba(col, k === 0 ? .2 : .3)); gr.addColorStop(1, rgba(col, 0));
      c.fillStyle = gr; c.beginPath(); c.moveTo(x - 160, 0); c.lineTo(x + 160, 0); c.lineTo(x + 40, H); c.lineTo(x - 280, H); c.fill();
    }
    if (o.flash) { c.fillStyle = rgba('#ff2030', o.flash); c.fillRect(0, 0, W, H); }
    c.globalCompositeOperation = 'source-over';
  });
  rain(g, e, fr, { n: 90, ang: -.9, len: [60, 150], a: .3, w: 1.8, seed: 12 });
}


export function highwayPlate() {
  const [c, g] = canvas(2200, 1200), [ec, e] = canvas(2200, 1200), R = rng(71);
  e.fillStyle = '#000'; e.fillRect(0, 0, 2200, 1200);
  vgrad(g, 0, 0, 2200, 420, [[0, '#070520'], [.7, '#24124a'], [1, '#5a2a6a']]);
  // 海湾
  vgrad(g, 0, 400, 2200, 800, [[0, '#2a1640'], [1, '#0a0618']]);
  // 对岸：低矮城市灯带 + 发射场
  for (let x = 0; x < 2200; x += 6) { const h = 8 + R() * 30; g.fillStyle = '#140c28'; g.fillRect(x, 400 - h, 6, h); if (R() < .35) { const cc = R() < .6 ? '#ffd28a' : '#ff8ad0'; g.fillStyle = cc; g.fillRect(x + 1, 398 - R() * h, 2, 2); e.fillStyle = rgba(cc, .6); e.fillRect(x, 396 - R() * h, 4, 4); } }
  // 火箭与发射塔（远、小）
  const rx = 1640, ry = 400;
  g.fillStyle = '#1a1030'; g.fillRect(rx - 40, ry - 170, 18, 170); for (let y = ry - 170; y < ry; y += 14) { g.strokeStyle = '#2a1a48'; g.lineWidth = 2; g.beginPath(); g.moveTo(rx - 40, y); g.lineTo(rx - 22, y + 14); g.stroke(); }
  g.fillStyle = '#f0ecff'; g.fillRect(rx - 10, ry - 150, 20, 150); g.beginPath(); g.moveTo(rx - 10, ry - 150); g.lineTo(rx, ry - 190); g.lineTo(rx + 10, ry - 150); g.fill();
  g.fillStyle = '#ff7a3c'; g.fillRect(rx - 10, ry - 110, 20, 8); g.fillStyle = '#1fc4b2'; g.fillRect(rx - 10, ry - 60, 20, 6);
  e.fillStyle = rgba('#ffffff', .45); e.fillRect(rx - 10, ry - 150, 20, 150);
  // 探照灯光柱
  for (const [bx, a] of [[rx - 160, -.35], [rx + 180, .3], [rx - 60, -.1]]) {
    e.save(); e.translate(bx, ry); e.rotate(a); const gr = e.createLinearGradient(0, 0, 0, -800); gr.addColorStop(0, rgba('#bfe8ff', .5)); gr.addColorStop(1, rgba('#bfe8ff', 0));
    e.fillStyle = gr; e.beginPath(); e.moveTo(-8, 0); e.lineTo(-90, -800); e.lineTo(90, -800); e.lineTo(8, 0); e.fill(); e.restore();
    g.save(); g.translate(bx, ry); g.rotate(a); const g2 = g.createLinearGradient(0, 0, 0, -800); g2.addColorStop(0, rgba('#bfe8ff', .25)); g2.addColorStop(1, rgba('#bfe8ff', 0));
    g.fillStyle = g2; g.beginPath(); g.moveTo(-8, 0); g.lineTo(-90, -800); g.lineTo(90, -800); g.lineTo(8, 0); g.fill(); g.restore();
  }
  // 水面倒影（对岸灯光的竖条）
  g.save(); g.globalAlpha = .5; g.filter = 'blur(3px)'; g.translate(0, 800); g.scale(1, -1); g.drawImage(c, 0, 250, 2200, 150, 0, 250, 2200, 150); g.restore();
  e.save(); e.globalAlpha = .5; e.filter = 'blur(3px)'; e.translate(0, 800); e.scale(1, -1); e.drawImage(ec, 0, 250, 2200, 150, 0, 250, 2200, 150); e.restore();
  // 近岸城市：楼顶（左下大片）
  for (let i = 0; i < 520; i++) {
    const x = R() * 2200, y = 520 + R() * 700; if (y < 560 + (x - 700) * .5 && x > 700) continue;
    const w = 20 + R() * 70, h = 20 + R() * 50;
    g.fillStyle = ['#1a1234', '#22183e', '#2c1e4a'][Math.floor(R() * 3)]; g.fillRect(x, y, w, h);
    g.fillStyle = rgba('#8a6ad0', .3); g.fillRect(x, y, w, 3);
    for (let k = 0; k < 4; k++) if (R() < .5) { const cc = R() < .7 ? '#ffcf80' : '#8fdcff'; g.fillStyle = cc; g.fillRect(x + 4 + R() * (w - 8), y + 6 + R() * (h - 10), 3, 3); e.fillStyle = rgba(cc, .5); e.fillRect(x + 3 + R() * (w - 8), y + 6 + R() * (h - 10), 5, 5); }
  }
  return { c, e: ec, w: 2200, h: 1200 };
}
// 背景画只画一次（模块级缓存），逐帧只平移
let HPC: { c: HTMLCanvasElement; e: HTMLCanvasElement } | null = null;
const plate = () => (HPC ??= highwayPlate());
// 高架曲线
const HW = [[-100, 1250], [520, 760], [1150, 640], [2300, 560]];
function bez(u) { const [a, b, c2, d] = HW, m = 1 - u; return [0, 1].map(i => m * m * m * a[i] + 3 * m * m * u * b[i] + 3 * m * u * u * c2[i] + u * u * u * d[i]); }
export function highway(S) {
  const { g, e, t, lt, u, A } = S;
  const pan = -80 - u * 120, zoom = 1 + u * .04;
  g.save(); e.save(); for (const x of [g, e]) { x.translate(W / 2, H / 2); x.scale(zoom, zoom); x.translate(-W / 2 + pan, -H / 2 - 60); }
  const HP = plate(); g.drawImage(HP.c, 0, 0); e.drawImage(HP.e, 0, 0);
  // 高架路面（带状）+ 路灯
  const pts = []; for (let k = 0; k <= 60; k++) pts.push(bez(k / 60));
  g.strokeStyle = '#0c0818'; g.lineWidth = 70; g.lineCap = 'round'; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1] + 30)); g.stroke();
  g.strokeStyle = '#2a2040'; g.lineWidth = 56; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.stroke();
  g.strokeStyle = '#4a3a70'; g.lineWidth = 3; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1] - 26)); g.stroke();
  for (let k = 0; k <= 40; k++) { const p = bez(k / 40), s2 = 1.4 - k / 40; lamp(g, e, p[0], p[1] - 34 * s2, 5 * s2 + 2, '#ffb060', .8); }
  // 其他车辆的灯
  for (let k = 0; k < 6; k++) { const uu = ((k * .17 + lt * .05) % 1); const p = bez(uu); lamp(null, e, p[0], p[1] + 8, 4, k % 2 ? '#ff3040' : '#fff0c0', .6); }
  // 她：一粒车灯 + 红色光轨
  const ub = .18 + u * .33, tr = []; for (let k = 0; k < 20; k++) { const p = bez(Math.max(0, ub - k * .008)); tr.push([p[0], p[1] - 4]); }
  trail(g, e, tr, '#ff2a40', 5);
  const pb = bez(ub); lamp(g, e, pb[0] + 6, pb[1] - 6, 9, '#fff4d0'); flare(e, pb[0] + 6, pb[1] - 6, .18, '#fff0c0', { ghosts: false, streak: 400 });
  g.restore(); e.restore();
  rain(g, e, f12(t), { n: 120, ang: .12, len: [30, 60], a: .18, w: 1, seed: 17 });
}
