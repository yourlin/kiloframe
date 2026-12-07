// 旧示范片《City Lights》的两个镜头函数（磁带插入、眼睛大特写），按 116 BPM 的旧时间轴写；只用来学写法。
import { W, H, TAU, LWK, rgba, mix, vgrad, airbrush, hash, rng, poly, path, cel, line, canvas, PAL, head80, hand, HER, rain, splashes, speedLines, flare, lamp, trail, celLayer, drawLoop, riderSide, LAMPS, NEON, titleBackdrop, chromeTitle, q12, q8, f12, seg, clamp, ease, beatGrid } from "../../kit/cel-anime-80s";

const G = beatGrid(116);
const T = { eyesOpen: 7.75, rev: [G.at(4, 1), G.at(4, 2.5)] };
const LINE_G1 = 8.05;   // 台词"我会赶在太阳之前"开始的时刻（口型）

// —— 磁带（通用画法）——
export function cassette(g, P, o: any = {}) {
  const ra = o.reel || 0;
  // 外壳（烟灰色半透明塑料）
  cel(g, poly([[0, 12], [12, 0], [388, 0], [400, 12], [400, 244], [388, 256], [12, 256], [0, 244]]), { f: '#2c2a3a', s: '#1a1824', so: [0, -18], h: '#5a5670', ho: [0, 4], l: '#0a0a12', lw: 3 });
  // 标签
  const lab = new Path2D(); lab.roundRect(22, 18, 356, 160, 8);
  cel(g, lab, { f: '#f4ead0', s: '#d8c9a4', so: [0, -10], l: '#6a5a40', lw: 2 });
  g.fillStyle = '#ff6a3c'; g.fillRect(22, 30, 356, 10); g.fillStyle = '#ffb33c'; g.fillRect(22, 44, 356, 6); g.fillStyle = '#35b8c8'; g.fillRect(22, 54, 356, 4);
  // 手写字
  g.save(); g.fillStyle = '#23306a'; g.font = 'italic 600 40px "Noto Sans CJK SC"'; g.textBaseline = 'middle'; g.translate(78, 84); g.rotate(-.04); g.fillText('CITY LIGHTS', 0, 0);
  g.font = 'italic 600 20px "Noto Sans CJK SC"'; g.fillText('for the pilot — play at T-0 ♪', 4, 30); g.restore();
  g.strokeStyle = '#23306a'; g.lineWidth = 3; g.beginPath(); g.arc(50, 84, 17, 0, TAU); g.stroke();
  g.fillStyle = '#23306a'; g.font = '700 24px "Noto Sans CJK SC"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('A', 50, 85); g.textAlign = 'left';
  // 窗 + 磁带卷
  const win = new Path2D(); win.roundRect(118, 118, 164, 50, 22);
  g.fillStyle = '#120f1a'; g.fill(win);
  g.save(); g.clip(win);
  g.fillStyle = '#5a3424'; g.beginPath(); g.arc(158, 143, 38, 0, TAU); g.fill(); g.beginPath(); g.arc(242, 143, 24, 0, TAU); g.fill();
  g.restore();
  g.strokeStyle = '#6a6680'; g.lineWidth = 2.5; g.stroke(win);
  for (const [x, a] of [[158, ra], [242, ra * 1.4]]) {
    g.fillStyle = '#eeeef4'; g.beginPath(); g.arc(x, 143, 15, 0, TAU); g.fill();
    g.fillStyle = '#2c2a3a'; g.beginPath(); g.arc(x, 143, 7, 0, TAU); g.fill();
    g.fillStyle = '#eeeef4'; for (let k = 0; k < 6; k++) { const aa = a + k * TAU / 6; g.fillRect(x + Math.cos(aa) * 6 - 1.5, 143 + Math.sin(aa) * 6 - 1.5, 3, 3); }
  }
  // 底部磁头区
  cel(g, poly([[92, 256], [116, 196], [284, 196], [308, 256]]), { f: '#26242f', l: '#0a0a12', lw: 2 });
  g.fillStyle = '#0a0a12'; for (const x of [140, 176, 224, 260]) { g.beginPath(); g.arc(x, 226, 7, 0, TAU); g.fill(); }
  g.fillStyle = '#8a8698'; for (const [x, y] of [[14, 14], [386, 14], [14, 242], [386, 242], [200, 188]]) { g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); g.strokeStyle = '#2a2838'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x + 3, y); g.stroke(); }
  // 塑料上的硬边高光（光带随时间滑过）
  if (o.shine != null) {
    g.save(); g.beginPath(); g.rect(0, 0, 400, 256); g.clip();
    const x = -200 + o.shine * 900;
    g.fillStyle = rgba('#ffffff', .22); g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 70, 0); g.lineTo(x - 30, 256); g.lineTo(x - 100, 256); g.fill();
    g.fillStyle = rgba(o.shineCol || '#ff8ad8', .28); g.beginPath(); g.moveTo(x + 90, 0); g.lineTo(x + 110, 0); g.lineTo(x + 10, 256); g.lineTo(x - 10, 256); g.fill();
    g.restore();
  }
}
// 戴手套的手（从下方托住磁带）：拇指压在左下角，指尖从右边缘露出
export function gloveHold(g, P, part) {
  if (part === 'back') {   // 手掌与手腕（在磁带后）
    cel(g, [[-60, 300], [30, 200], [150, 220], [330, 214], [420, 240], [430, 290], [300, 330], [120, 420], [-40, 520]], { f: P.glove.f, s: P.glove.s, so: [0, -20], h: P.glove.h, ho: [0, 8], l: P.glove.l, lw: 3 });
    cel(g, poly([[-120, 420], [40, 330], [100, 440], [-60, 560]]), { f: P.cuff.f, s: P.cuff.s, so: [0, -14], l: P.cuff.l, lw: 3 });
    cel(g, poly([[-300, 560], [-110, 420], [-40, 560], [-200, 700]]), { f: P.jacket.f, s: P.jacket.s, so: [0, -30], l: P.jacket.l, lw: 3 });
  } else {   // 拇指 + 右侧指尖（在磁带前）
    cel(g, [[40, 250], [70, 196], [110, 176], [138, 190], [120, 226], [96, 262]], { f: P.glove.f, s: P.glove.s, so: [-6, -8], h: P.glove.h, ho: [4, 4], l: P.glove.l, lw: 3 });
    for (let k = 0; k < 3; k++) cel(g, [[394, 150 + k * 34], [420, 146 + k * 34], [430, 170 + k * 34], [398, 178 + k * 34]], { f: P.glove.f, s: P.glove.s, so: [-4, -4], l: P.glove.l, lw: 2.5 });
  }
}

export function tape(S) {
  const { g, e, t, lt, u } = S, P = PAL.night;
  // 背景：霓虹散景（圆形光斑）
  vgrad(g, 0, 0, W, H, [[0, '#120a26'], [1, '#2a1030']]);
  const R = rng(77);
  for (let i = 0; i < 38; i++) {
    const x = R() * W, y = R() * H, r = 30 + R() * 90, col = ['#ff3fa4', '#35e7ff', '#ffd23f', '#b36bff', '#ff5a3c'][i % 5];
    const dx = -lt * (10 + r * .2);
    for (const [ctx, a] of [[g, .18], [e, .25]]) { ctx.fillStyle = rgba(col, a); ctx.beginPath(); ctx.arc(x + dx, y, r, 0, TAU); ctx.fill(); ctx.strokeStyle = rgba(col, a * 1.4); ctx.lineWidth = 3; ctx.stroke(); }
  }
  // 手 + 磁带：12fps 步进的轻微晃动；最后 0.6 秒收进夹克（向下滑出）
  const tq = q12(t), exitU = seg(tq, 6.55, 7.2), bob = Math.sin(tq * 3.1) * 4;
  const x = 700, y = 330 + bob + exitU * exitU * 900, rot = -.08 + Math.sin(tq * 1.7) * .012 + exitU * .3;
  celLayer(S, c => {
    c.translate(x, y); c.rotate(rot); c.scale(1.35, 1.35);
    c.save(); c.translate(70, 205); c.rotate(-.62); hand(c, HER(P), 'back'); c.restore();
    cassette(c, P, { reel: 0, shine: seg(t, 4.3, 6.3), shineCol: '#ff8ad8' });
    c.save(); c.translate(70, 205); c.rotate(-.62); hand(c, HER(P), 'front'); c.restore();
  });
  // 塑料壳上的反光也进发光层（透过光的一丝）
  rain(g, e, f12(t), { n: 60, ang: .1, len: [50, 120], a: .18, w: 1.2, seed: 9 });
}

// —— 3 眼睛大特写 ——
export function eyes(S) {
  const { g, e, t, lt, u } = S, P = PAL.night;
  vgrad(g, 0, 0, W, H, [[0, '#1a0c2e'], [1, '#2a1238']]);
  for (let i = 0; i < 12; i++) { const R = hash(i * 7.3); airbrush(g, R * W, hash(i * 3.1) * H, 160, 160, ['#ff3fa4', '#35e7ff', '#b36bff'][i % 3], .25); }
  // 表演（8fps）：先垂眼听无线电 → 一次快速眨眼（闭眼只停 1 张 = 3 帧）→ 抬眼，眼神变锐利；说台词时口型开合
  const tq = q8(t), k = Math.floor((tq - T.eyesOpen) * 8);
  const E = k < 0 ? { open: .62, lid: .42, look: [.1, .55], expr: 'neutral' } : k === 0 ? { open: 0, expr: 'closed' } : { open: .95, lid: Math.min(.36, .12 + k * .06), look: [.3, 0], expr: 'determined' };
  const talking = tq >= LINE_G1 && tq < LINE_G1 + 1.5;
  const mouth = talking ? ['talk', 'oh', 'talk', 'set'][Math.floor((tq - LINE_G1) * 8) % 4] : 'set';
  const rev = seg(t, T.rev[0], T.rev[0] + .1) * (1 - seg(t, T.rev[0] + .2, T.rev[0] + .6)) + seg(t, T.rev[1], T.rev[1] + .1) * (1 - seg(t, T.rev[1] + .2, T.rev[1] + .8));
  const shx = (hash(Math.floor(t * 24)) - .5) * 10 * rev, shy = (hash(Math.floor(t * 24) + 5) - .5) * 8 * rev;
  const s = 4.6 + lt * .06;
  LWK.k = .5;
  celLayer(S, c => {
    c.translate(960 - 7 * s + shx, 520 - 21 * s + shy); c.scale(s, s);
    head80(c, P, { view: 'q', expr: E.expr, open: E.open, lid: E.lid, look: E.look, mouth, ph: (f12(t) % 4) / 4, wind: .5, reflect: '#ff5fc8', detail: true, rim: { c: '#ff6ad0', d: [1.2, .8] } });
    // 霓虹光带从脸上扫过（只照亮赛璐璐）
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop';
    const bx = -600 + ((lt * 900) % 2800);
    const gr = c.createLinearGradient(bx, 0, bx + 500, 300); gr.addColorStop(0, rgba('#35e7ff', 0)); gr.addColorStop(.5, rgba('#35e7ff', .22)); gr.addColorStop(1, rgba('#35e7ff', 0));
    c.fillStyle = gr; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over';
  });
  LWK.k = 1;
  // 眼神一亮（キラッ）：睁眼后第二次轰油时，瞳孔高光处闪出星芒
  const gl = seg(t, T.rev[1] - .05, T.rev[1] + .45), ga = Math.sin(gl * Math.PI);
  if (ga > 0) { const ix = 960 - 7 * s + (-21 - .34 * 11) * s, iy = 520 - 21 * s + (22 + 3 - .34 * 17) * s;
    flare(e, ix, iy, .45 * ga, '#ffffff', { ghosts: false, streak: 500, spikes: 4, rot: .78 }); }
}

