// 示范 D3（讲解类）：雪停之后。夜里的小城下着刺点雪 → 硬切推近（新的一次印刷，两帧错位）→ 揭纸换版 → 雪一粒粒被墨补回，只剩一扇窗亮着（冷蓝色版）
import React from "react";
import {
  WoodcutCanvas, shape, sky, flecks, snowField, drawStrokes, plate, rect, light, cutAlong, canvas, peelTo, jolt, regJolt,
  clamp, seg, mulberry, PLATES, Poly, Stroke,
} from "../../kit/woodcut";

const CUT = 1.0, PEEL = 2.2, PEEL_DUR = 0.7;

export default function D3() {
  return (
    <WoodcutCanvas paint={({ press, g, t, L }) => {
      const pw = L.IMG.w, ph = L.IMG.h;
      const city = build(pw, ph);
      const snowA = (q: number) => flecks(city.snow(q), { seed: 3 });
      // 第一版：下雪的城
      const plateA = (m: CanvasRenderingContext2D, tt: number) => { city.draw(m); drawStrokes(m, snowA(tt)); };
      // 第二版：雪停住，然后一粒粒补回墨（color '#000' = 退墨），一扇窗亮起
      const frozen = city.frozen;
      const plateB = (m: CanvasRenderingContext2D, c: CanvasRenderingContext2D, bt: number) => {
        city.draw(m);
        drawStrokes(m, frozen);
        const gone = frozen.map((s) => ({ ...s, kind: "stab" as const, t0: 0.2 + city.order(s) * 1.2, dur: 0.06 }));
        drawStrokes(m, gone, { t: bt, color: "#000" });
        const on = seg(bt, 1.45, 1.6);
        if (on > 0) { m.fillStyle = "#fff"; m.beginPath(); const w = city.win; m.rect(w[0][0], w[0][1], w[1][0] - w[0][0], w[2][1] - w[0][1]); m.fill(); plate(c, [city.win], on); }
      };
      const camA = { z: 1 }, camB = { x: pw * 0.42, y: ph * 0.6, z: 1.45 };
      if (t < CUT) { press.printTo(g, (m) => plateA(m, t), { cam: camA, jolt: jolt(t), reg: regJolt(t), plate: PLATES.prussian }); return; }
      if (t < PEEL) { const lt = t - CUT; press.printTo(g, (m) => plateA(m, t), { cam: camB, jolt: jolt(lt), reg: regJolt(lt), inkSeed: 4, plate: PLATES.prussian }); return; }
      const bt = Math.max(0, t - PEEL - PEEL_DUR);
      const [bc, bq] = bufB(L.W, L.H);
      press.printTo(bq, (m, c) => plateB(m, c, bt), { cam: camB, inkSeed: 6, seed: 6, plate: PLATES.prussian });
      if (t >= PEEL + PEEL_DUR) { g.drawImage(bc, 0, 0); return; }
      const [ac, aq] = bufA(L.W, L.H);
      press.printTo(aq, (m) => plateA(m, PEEL), { cam: camB, inkSeed: 4, plate: PLATES.prussian });
      peelTo(press, g, (t - PEEL) / PEEL_DUR, ac, bc);
    }} />
  );
}

// 离屏缓冲和城市几何：按尺寸建一次（纯函数，结果只取决于参数）
const BUF = new Map<string, [HTMLCanvasElement, CanvasRenderingContext2D]>();
const bufA = (W: number, H: number) => { const k = `A${W}x${H}`; if (!BUF.has(k)) BUF.set(k, canvas(W, H)); return BUF.get(k)!; };
const bufB = (W: number, H: number) => { const k = `B${W}x${H}`; if (!BUF.has(k)) BUF.set(k, canvas(W, H)); return BUF.get(k)!; };
const CITY = new Map<string, ReturnType<typeof makeCity>>();
function build(pw: number, ph: number) { const k = `${pw}x${ph}`; if (!CITY.has(k)) CITY.set(k, makeCity(pw, ph)); return CITY.get(k)!; }

function makeCity(pw: number, ph: number) {
  const base = ph * 0.86, r = mulberry(41), Lm = light(-0.6, -0.5, 0.35);
  const heaven = sky(-300, pw + 300, -300, base, { sp: 14, glow: 3.6, seed: 9 });
  const blds: { draw: (m: CanvasRenderingContext2D) => void }[] = [];
  const wins: Poly[] = [];
  let x = -40;
  while (x < pw + 40) {
    const w = pw * (0.06 + r() * 0.07), h = ph * (0.22 + r() * 0.36), top = base - h;
    const roofType = r();
    const P: Poly = roofType < 0.4 ? [[x, base], [x, top], [x + w / 2, top - w * 0.45], [x + w, top], [x + w, base]] : [[x, base], [x, top], [x + w, top], [x + w, base]];
    const s = shape([P], { light: Lm, R: 26, amb: 0, sp: 6, lo: 0.4, hi: 0.95, dir: Math.PI / 2, halo: 5, seed: 100 + blds.length, seg: [20, 60], res: 2 });
    const cap: Stroke[] = cutAlong(P.slice(1, -1), { w: 9, kind: "u", seg: [30, 90], seed: 200 + blds.length });
    for (let yy = top + ph * 0.04; yy < base - ph * 0.06; yy += ph * 0.075) for (let xx = x + w * 0.2; xx < x + w * 0.75; xx += w * 0.32) if (r() < 0.35) wins.push(rect(xx, yy, w * 0.14, ph * 0.035));
    blds.push({ draw: (m) => { s.draw(m); drawStrokes(m, cap); } });
    x += w + pw * 0.004;
  }
  // 那一扇亮着的窗：离画面中心最近的一扇
  let win = wins[0], bd = 1e9;
  for (const w of wins) { const d = Math.hypot(w[0][0] - pw * 0.42, w[0][1] - ph * 0.6); if (d < bd) { bd = d; win = w; } }
  { const cx0 = (win[0][0] + win[1][0]) / 2, cy0 = (win[0][1] + win[2][1]) / 2, ww = (win[1][0] - win[0][0]) * 1.5, hh = (win[2][1] - win[0][1]) * 1.6; win = rect(cx0 - ww / 2, cy0 - hh / 2, ww, hh); }
  const ground: Poly = [[-300, base - 2], [pw + 300, base - 2], [pw + 300, ph + 300], [-300, ph + 300]];
  const snowBank = shape([ground], { white: true, tone: () => (xx, yy) => clamp(0.95 - (yy - base) / (ph * 0.3)), sp: 9, lo: 0.3, dir: 0.03, seed: 7, seg: [40, 160], res: 4 });
  const snow = snowField(380, pw, base);
  const frozenPts = snow(PEEL);
  const big = (p: [number, number, number][]) => p.filter(([, b]) => b < base - 12).map(([a, b, rr]) => [a, b, rr * 1.7] as [number, number, number]);
  const frozen = flecks(big(frozenPts), { seed: 3 });
  const cx = pw * 0.42, cy = ph * 0.52;
  return {
    win, snow: (q: number) => big(snow(q)), frozen,
    order: (s: Stroke) => clamp(1 - Math.hypot((s.x ?? 0) - cx, (s.y ?? 0) - cy) / (pw * 0.55)),
    draw(m: CanvasRenderingContext2D) {
      heaven.draw(m);
      for (const b of blds) b.draw(m);
      m.fillStyle = "#000"; m.beginPath(); for (const w of wins) { m.moveTo(w[0][0], w[0][1]); for (const q of w.slice(1)) m.lineTo(q[0], q[1]); m.closePath(); } m.rect(win[0][0], win[0][1], win[1][0] - win[0][0], win[2][1] - win[0][1]); m.fill();
      snowBank.draw(m);
    },
  };
}
