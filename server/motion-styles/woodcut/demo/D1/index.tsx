// 示范 D1（讲解类）：一座灯塔重新点亮。锁定版面 → 灯室刻出一圈放射光 → 唯一的颜色（铜橙）从灯铺到光束和海面 → 收回到灯芯一点
import React, { useMemo } from "react";
import {
  WoodcutPrint, useWoodcut, shape, rays, hatch, Region, cutAlong, drawStrokes, plate, ellipse, rect, light, sky, flecks,
  clamp, seg, eio, eo, lerp, mulberry, COPPER, Poly,
} from "../../kit/woodcut";

export default function D1() {
  const { L } = useWoodcut();
  const pw = L.IMG.w, ph = L.IMG.h;
  const S = useMemo(() => {
    const hor = ph * 0.64, lx = pw * 0.64, lampY = ph * 0.25;
    const moon = light(-0.6, -0.55, 0.45);
    const night = sky(-200, pw + 200, -200, hor, { sp: 13, glow: 3.2, seed: 4 });
    // 海：横刀，近处疏而粗、远处密而细
    const seaReg = new Region([rect(-200, hor, pw + 400, ph - hor + 200)], { res: 4 });
    const sea = hatch(seaReg, { dir: (x, y) => 0.02 * Math.sin(x * 0.01 + y * 0.05), tone: (x, y) => clamp(0.32 + 0.25 * Math.sin(x * 0.013 + y * 0.09) * clamp((y - hor) / 200)), sp: 9, lo: 0.2, hi: 1, seg: [30, 120], gap: [6, 30], seed: 5 });
    // 海面上的光路：灯下方一条竖带，从近灯处往外刻出
    const pathReg = new Region([[[lx - 40, hor + 4], [lx + 40, hor + 4], [lx + 260, ph + 40], [lx - 260, ph + 40]]], { res: 3 });
    const glint = hatch(pathReg, { dir: () => 0, tone: (x, y) => clamp(1 - Math.abs(x - lx) / (40 + (y - hor) * 0.9)) * 0.9 + 0.1, sp: 8, wmax: 9, lo: 0.25, hi: 0.95, seg: [20, 90], gap: [8, 30], seed: 6, kind: "u", reveal: { t0: 1.9, t1: 3.2, key: (x, y) => clamp((y - hor) / (ph - hor)), speed: 900 } });
    // 礁崖
    const cliffP: Poly = [[pw * 0.45, ph + 50], [pw * 0.5, hor + 10], [pw * 0.56, hor - 30], [pw * 0.6, hor - 50], [pw * 0.7, hor - 46], [pw * 0.76, hor - 10], [pw * 0.83, hor + 30], [pw * 0.92, ph + 50]];
    const cliff = shape([cliffP], { light: moon, R: 70, sp: 8, lo: 0.32, hi: 0.95, halo: 5, seed: 7, seg: [16, 60], dir: (x, y) => (x < pw * 0.66 ? Math.PI - 0.9 : 0.8) + 0.2 * Math.sin(y * 0.03) });
    // 塔身：左边受月光（排线只在亮边 3–6 刀），右边实黑
    const tw0 = pw * 0.034, tw1 = pw * 0.022, tb = hor - 44, tt = lampY + ph * 0.06;
    const towerP: Poly = [[lx - tw0, tb], [lx - tw1, tt], [lx + tw1, tt], [lx + tw0, tb]];
    const tower = shape([towerP], { tone: () => (x) => clamp(0.95 - (x - (lx - tw0)) / (tw0 * 0.9)), sp: 6, lo: 0.3, hi: 0.9, dir: Math.PI / 2, halo: 6, seed: 8, seg: [30, 90] });
    const bands = [0.3, 0.55, 0.8].map((u, i) => { const y = lerp(tt, tb, u); return cutAlong([[lx - lerp(tw1, tw0, u) - 2, y], [lx + lerp(tw1, tw0, u) + 2, y]], { w: 4, kind: "k", seg: [200, 300], seed: 20 + i }); }).flat();
    const lampRoom = rect(lx - tw1 * 1.25, lampY - ph * 0.01, tw1 * 2.5, ph * 0.07);
    const roofP: Poly = [[lx - tw1 * 1.7, lampY - ph * 0.01], [lx, lampY - ph * 0.08], [lx + tw1 * 1.7, lampY - ph * 0.01]];
    const roof = shape([roofP], { white: true, tone: () => (x) => (x < lx ? 0.9 : 0.35), sp: 4, lo: 0.2, dir: (x) => (x < lx ? -1.1 : 1.1), seed: 9, seg: [10, 30] });
    const gallery = cutAlong([[lx - tw1 * 1.9, lampY + ph * 0.062], [lx + tw1 * 1.9, lampY + ph * 0.062]], { w: 5, kind: "k", seg: [300, 400], seed: 30 });
    const lampC = [lx, lampY + ph * 0.025] as [number, number];
    const burst = rays(lampC[0], lampC[1], { n: 34, r0: tw1 * 2.2, r1: [pw * 0.16, pw * 0.36], w: 12, seed: 3, jit: 0.5, bend: 0.14, reveal: { t0: 1.2, t1: 2.0, jit: 0.35 } });
    // 一道主光束：往左上扫出的宽刀
    const beam = rays(lampC[0], lampC[1], { n: 9, r0: tw1 * 2, r1: [pw * 0.6, pw * 0.75], w: 24, a0: Math.PI + 0.05, a1: Math.PI + 0.32, jit: 0.2, bend: 0.1, seed: 11, reveal: { t0: 1.5, t1: 2.3, jit: 0.2 } });
    const r = mulberry(17);
    const stars = flecks(Array.from({ length: 34 }, () => [r() * pw, r() * hor * 0.55, 2 + r() * 2.5] as [number, number, number]), { seed: 2 });
    return { hor, lx, lampY, lampC, night, sea, glint, cliff, tower, bands, lampRoom, roof, gallery, burst, beam, stars, tw1 };
  }, [pw, ph]);

  return (
    <WoodcutPrint
      plate={COPPER}
      seed={5}
      cam={(t) => ({ x: lerp(pw / 2, pw * 0.57, eio(seg(t, 0, 7))), y: lerp(ph / 2, ph * 0.45, eio(seg(t, 0, 7))), z: lerp(1, 1.1, eio(seg(t, 0, 7))) })}
      draw={(m, c, t) => {
        S.night.draw(m);
        drawStrokes(m, S.stars);
        drawStrokes(m, S.sea);
        drawStrokes(m, S.glint, { t });
        // 光从塔后发出：先刻光，再压上礁崖和塔身的黑剪影，主体始终读得出来
        drawStrokes(m, S.burst, { t }); drawStrokes(m, S.beam, { t });
        S.cliff.draw(m);
        S.tower.draw(m); drawStrokes(m, S.bands);
        // 灯室：灯亮前是黑的，1.0 秒起刻白
        m.fillStyle = "#000"; m.beginPath(); m.rect(S.lampRoom[0][0], S.lampRoom[0][1], S.lampRoom[1][0] - S.lampRoom[0][0], S.lampRoom[2][1] - S.lampRoom[0][1]); m.fill();
        const lit = eo(seg(t, 1.0, 1.3));
        if (lit > 0) { m.fillStyle = "#fff"; m.beginPath(); m.ellipse(S.lampC[0], S.lampC[1], S.tw1 * 0.9 * lit, S.tw1 * 0.75 * lit, 0, 0, Math.PI * 2); m.fill(); }
        S.roof.draw(m); drawStrokes(m, S.gallery);
        // 唯一的颜色只印在"带光"的刀口上：灯芯 → 2.0–3.4 秒顺着光束和海面光路铺开 → 4.4–5.6 秒收回到灯芯一点
        const R = lerp(S.tw1 * 1.2, pw * 0.8, eio(seg(t, 2.0, 3.4))), back = eio(seg(t, 4.4, 5.6));
        const rr = lerp(R, S.tw1 * 0.2, back);
        plate(c, [ellipse(S.lampC[0], S.lampC[1], S.tw1 * 0.95, S.tw1 * 0.8)], seg(t, 1.0, 1.3));
        if (rr > S.tw1) {
          c.save(); c.beginPath(); c.arc(S.lampC[0], S.lampC[1], rr, 0, Math.PI * 2); c.clip();
          drawStrokes(c, S.burst, { t, color: "#000" }); drawStrokes(c, S.beam, { t, color: "#000" }); drawStrokes(c, S.glint, { t, color: "#000" });
          c.restore();
          // 礁崖和塔身上的刻纹不带色：把它们的剪影从色版上擦掉
          c.save(); c.globalCompositeOperation = "destination-out";
          for (const P of [...S.cliff.polys, ...S.tower.polys]) { c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (const q of P.slice(1)) c.lineTo(q[0], q[1]); c.closePath(); c.fill(); }
          c.restore();
        }
      }}
    />
  );
}
