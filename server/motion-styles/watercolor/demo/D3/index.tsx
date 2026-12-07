// 示范 D3（宣传）：锁定的标本页。茶渍色平涂晕开 → 两株花草一笔笔画出 → 手写标注和引线 → 品名刷出、朱红印章盖下。
import React from "react";
import {
  WatercolorShot, PaintCanvas, usePainted, useStrokes, useFrameInfo, drawThing, drawRegion, drawSeal, drawSwatch,
  flower, tussock, Note, HandNote, Label, seg, ss, eo, PLANT, type Pt,
} from "../../kit/watercolor";

export default function D3() {
  const F = useFrameInfo();
  const { t, Wd, Hd, portrait } = F;
  const daisy = usePainted(31, () => flower(1.5, "#e0b54a", 9));
  const lav = usePainted(32, () => flower(1.35, "#9a8fc0", 7));
  const grass = usePainted(33, () => tussock(1.4, PLANT.sage, 18));
  // 茶渍：一个略不规则的圆
  const stain = useStrokes(34, () => Array.from({ length: 48 }, (_, i): Pt => { const a = (i / 48) * Math.PI * 2, r = 300 * (1 + 0.05 * Math.sin(a * 3) + 0.03 * Math.sin(a * 7)); return [Math.cos(a) * r, Math.sin(a) * r * 0.92]; }));
  const cx = Wd * (portrait ? 0.5 : 0.36), cy = Hd * (portrait ? 0.42 : 0.52);
  const g1: [number, number] = [cx - 120, cy + 230], g2: [number, number] = [cx + 130, cy + 240];
  const tx = portrait ? Wd * 0.5 : Wd * 0.75, ty = portrait ? Hd * 0.78 : Hd * 0.44;
  return (
    <WatercolorShot>
      <PaintCanvas draw={(c, f) => {
        c.scale(f.u, f.u);
        drawRegion(c, stain.map(([x, y]): Pt => [cx + x, cy + y]), "#d9b98a", { a: 0.32, reveal: eo(seg(t, 0, 1.4)), center: [cx, cy] });
        drawThing(c, grass, g1[0] + 110, g1[1], seg(t, 0.4, 1.6), { u: f.u, t, sway: 0.02 });
        drawThing(c, daisy, g1[0], g1[1], seg(t, 0.5, 2.6), { u: f.u, t, sway: 0.01 });
        drawThing(c, lav, g2[0], g2[1], seg(t, 1.1, 3.1), { u: f.u, t, sway: 0.01, ph: 2 });
        drawSwatch(c, tx - 235, ty + 66, 470, 7, "#7f9a6c", seg(t, 3.5, 4.3), 35);
        drawSeal(c, tx + 292, ty - 4, 34, seg(t, 4.4, 5.0));
      }} />
      <Note t0={2.2} t1={6.5} ax={g1[0] + (daisy.head as Pt)[0]} ay={g1[1] + (daisy.head as Pt)[1] - 20} lx={g1[0] - 300} ly={g1[1] + (daisy.head as Pt)[1] - 110} text="洋甘菊 · 安神" />
      <Note t0={2.8} t1={6.5} ax={g2[0] + (lav.head as Pt)[0] + 10} ay={g2[1] + (lav.head as Pt)[1] - 10} lx={g2[0] - 10} ly={g2[1] + (lav.head as Pt)[1] - 200} text="薰衣草 · 留香" bend={-14} />
      <div style={{ position: "absolute", left: 0, width: "100%", top: 0, height: "100%", opacity: ss(seg(t, 3.0, 3.6)) }}>
        <div style={{ position: "absolute", left: tx * F.u, top: ty * F.u, transform: "translate(-50%, -50%)", fontWeight: 300, fontSize: 84 * F.u, letterSpacing: 8 * F.u, whiteSpace: "nowrap", clipPath: `inset(-20% ${(1 - eo(seg(t, 3.0, 4.4))) * 100}% -20% 0)` }}>午后花草茶</div>
      </div>
      <HandNote text="一杯，慢一点的下午" x={tx} y={ty + 118} p={seg(t, 4.0, 5.0)} size={34} align="center" />
      <Label text="NO. 07  ·  HERBAL BLEND" x={tx} y={ty - 78} size={15} align="center" opacity={0.7 * ss(seg(t, 3.4, 4.0))} />
    </WatercolorShot>
  );
}
