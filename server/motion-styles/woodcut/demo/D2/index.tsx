// 示范 D2（宣传类）：山里的木工坊。一刀刻出地平线 → 拉远，山、屋、松、天空一层层刻出 → 反着的店名 → 揭印，正像读出来
import React, { useMemo } from "react";
import {
  PrintPull, useWoodcut, mkStroke, strokePath, chip, drawStrokes, flecks, peak, sky, ground, house, pine, carvedText, cutAlong,
  clamp, lerp, seg, ss, eio, mulberry, Cam,
} from "../../kit/woodcut";

const PULL_AT = 3.8;

export default function D2() {
  const { L } = useWoodcut();
  const pw = L.IMG.w, ph = L.IMG.h;
  const W = useMemo(() => {
    const hor = ph * 0.6;
    const rv = (t0: number, t1: number, key: (x: number, y: number) => number, speed = 1000) => ({ t0, t1, key, speed, jit: 0.12 });
    const dH = (x: number, y: number) => clamp(Math.hypot(x - pw * 0.5, (y - hor) * 1.6) / (pw * 0.6));
    // 第一刀：地平线（内容坐标里从右往左，木版镜像后在屏幕上从左往右）
    const pts: [number, number][] = [];
    for (let u = 12; u <= pw - 12; u += 6) pts.push([pw - u, hor + 9 + Math.sin((pw - u) * 0.004) * 6]);
    const line = mkStroke(pts, pts.map((_, i) => 7.5 + 1.5 * Math.sin(i * 0.07)), { kind: "v", seed: 5, chip: 0.12 });
    const tipAt = (p: number) => pts[clamp(Math.floor(p * (pts.length - 1)), 0, pts.length - 1)];
    const far = [[-0.03, 0.33, 0.2], [0.16, 0.27, 0.18], [0.38, 0.2, 0.21], [0.54, 0.33, 0.16], [0.75, 0.15, 0.22], [0.93, 0.25, 0.2]]
      .map(([x, y, w], i) => peak(x * pw, y * ph, w * pw, hor + 30, { lit: 0.95, dark: 0.1, sp: 7, seed: 300 + i, reveal: rv(1.6, 2.5, dH, 900), kind: "u" }));
    const near = [[0.05, 0.48, 0.16], [0.3, 0.52, 0.14], [0.85, 0.47, 0.17]]
      .map(([x, y, w], i) => peak(x * pw, y * ph, w * pw, hor + 90, { lit: 0.75, dark: 0.03, sp: 9, seed: 400 + i, reveal: rv(1.9, 2.7, dH, 900), kind: "u" }));
    const field = ground(-200, pw + 200, hor + 10, ph + 200, { reveal: rv(2.0, 3.0, (x, y) => clamp((y - hor) / 330) * 0.7 + 0.3 * clamp(Math.abs(x - pw / 2) / pw), 1400) });
    const shop = house(pw * 0.56, hor + 70, 190, 104, 86, { seed: 7, reveal: rv(2.3, 2.9, (x, y) => clamp((hor + 70 - y) / 120)) });
    const shed = house(pw * 0.66, hor + 56, 120, 76, 60, { seed: 9, flip: true, reveal: rv(2.4, 3.0, (x, y) => clamp((hor + 56 - y) / 120)) });
    const pines = [pine(pw * 0.06, ph * 0.98, ph * 0.42, { seed: 1, reveal: rv(2.5, 3.2, () => 0.5) }), pine(pw * 0.15, ph * 1.02, ph * 0.33, { seed: 2, reveal: rv(2.6, 3.3, () => 0.5) }),
      pine(pw * 0.94, ph * 1.0, ph * 0.46, { seed: 3, reveal: rv(2.5, 3.2, () => 0.5) })];
    const heaven = sky(-300, pw + 300, -400, hor, { reveal: rv(2.6, 3.4, (x, y) => clamp((hor - y) / (hor + 200)), 1600) });
    const title = carvedText("山里的木工坊", pw / 2, ph * 0.14, Math.round(ph * 0.1), { weight: 900, reveal: { t0: 3.0, t1: 3.55, key: (x) => clamp((x - pw * 0.2) / (pw * 0.6)), speed: 700, jit: 0.04 } });
    const rule = cutAlong([[pw * 0.36, ph * 0.21], [pw * 0.64, ph * 0.21]], { w: 4, kind: "v", seg: [900, 1000], seed: 9, reveal: { t0: 3.5, t1: 3.62, speed: 5000 } });
    // 烟囱的烟：刺点，一拍二往上飘
    const r = mulberry(13);
    const smoke = Array.from({ length: 26 }, () => [r(), r()]);
    return { hor, line, tipAt, far, near, field, shop, shed, pines, heaven, title, rule, smoke };
  }, [pw, ph]);

  const lineProg = (t: number) => { const u = seg(t, 0.3, 1.8); return u < 0.3 ? 0.05 * (u / 0.3) ** 1.5 : 0.05 + 0.95 * ss((u - 0.3) / 0.7) ** 0.85; };
  // 木版镜头：跟着刀尖走（4.2×），然后拉远到 0.9×，最后回到 1×
  const blockCam = (t: number): Cam => {
    const z = t < 0.4 ? 4.2 : t < 1.9 ? lerp(4.2, 1.9, eio(seg(t, 0.4, 1.9))) : t < 3.4 ? lerp(1.9, 0.92, eio(seg(t, 1.9, 3.4))) : lerp(0.92, 1, eio(seg(t, 3.4, 3.8)));
    const half = pw / 2 / z;
    const tipU = pw - W.tipAt(lineProg(t))[0];
    const fx = t < 0.3 ? 12 + half * 0.75 : clamp(tipU + half * 0.2, half * 0.9, pw - half * 0.9);
    const x = t < 1.9 ? fx : lerp(clamp(fx, 0, pw), pw / 2, eio(seg(t, 1.9, 3.2)));
    const y = t < 1.9 ? W.hor : lerp(W.hor, ph / 2, eio(seg(t, 1.9, 3.2)));
    return { x, y, z };
  };
  const world = (m: CanvasRenderingContext2D, t: number, printed: boolean) => {
    W.heaven.draw(m, t);
    for (const s of W.far) s.draw(m, t);
    for (const s of W.near) s.draw(m, t);
    W.field.draw(m, t);
    W.shop.draw(m, t); W.shed.draw(m, t);
    for (const p of W.pines) p.draw(m, t);
    const p = printed ? 1 : lineProg(t);
    if (p > 0) { m.fillStyle = "#fff"; m.beginPath(); strokePath(m, W.line, p); m.fill(); }
    if (printed) W.title.drawSolid(m); else W.title.drawCut(m, t);
    drawStrokes(m, W.rule, { t });
    if (!printed && p > 0 && p < 1) { const [x, y] = W.tipAt(p); chip(m, { x, y, a: Math.PI, w: 7 }, 1.2); }
  };
  return (
    <PrintPull
      at={PULL_AT}
      blockCam={blockCam}
      block={(m, _c, t) => world(m, t, false)}
      cam={(t) => ({ z: lerp(1, 1.04, eio(seg(t, 0.2, 0.8))) })}
      print={(m, _c, t) => {
        world(m, 99, true);
        // 印出来之后：烟囱冒烟（刺点，12 fps 跳格）
        const q = Math.floor(t * 12) / 12;
        const cx = pw * 0.56 + 150, cy = W.hor + 70 - 104 - 70;
        drawStrokes(m, flecks(W.smoke.map(([a, b]) => { const u = (a + q * 0.25) % 1; return [cx + Math.sin(u * 7 + b * 6) * 14 * (1 + u * 2) + u * 60, cy - u * 220, 3 + 3 * (1 - u)] as [number, number, number]; }), { seed: 4 }));
      }}
    />
  );
}
