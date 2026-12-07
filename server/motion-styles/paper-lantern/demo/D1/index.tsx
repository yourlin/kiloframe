// D1 · 开灯（宣传类片头）：暗房里的纸雕灯盒 → 开灯（月亮、天幕、逐层透光、顶灯、窗、灯笼）→ 推进盒内 → 纸字片名长出。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  LightBox, RoomBox, Sheet, SkyPanel, Moon, PaperTitle, lampOn, LADDERS, TRANS, DEPTH, ACCENT,
  karst, ridge, xiangyun, waves, waterTop, osmanthus, reeds, jiangnanHouse, pavilion, lantern, moonTrail,
  eio, seg, lerp, ss, House,
} from "../../kit/paper-lantern";

const C = LADDERS.night;
const MOON: [number, number] = [-0.05, 0.05];

const houses: House[] = [[-0.07, -0.071, 0.038, 0.018], [-0.02, -0.07, 0.046, 0.02], [0.034, -0.068, 0.036, 0.024], [0.083, -0.071, 0.05, 0.019], [0.138, -0.067, 0.034, 0.023], [0.185, -0.071, 0.044, 0.019]].map(
  ([cx, by, w, h], i) => ({
    cx, by, w, h, wall: C.story, tile: C.storyDark,
    windows: i % 2 ? [[w * 0.16, h * 0.35, w * 0.14, h * 0.3], [w * 0.7, h * 0.35, w * 0.14, h * 0.3]] : [[w * 0.2, h * 0.35, w * 0.15, h * 0.3]],
  }),
);

const D1: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const Lo = lampOn(t, -0.3, 1.45);
  // 镜头：房间里看灯盒 → 1.2–5.6 s 推进框内 → 缓推
  const a = eio(seg(t, 1.2, 5.6)), b = eio(seg(t, 5.6, 8));
  const camZ = lerp(lerp(1.3, 0.56, a), 0.52, b);
  const cam = { x: lerp(0, 0.005, a) - 0.006 * b, y: lerp(0.1, -0.004, a) + 0.006 * b, z: camZ, tx: lerp(0, -0.004, a), ty: lerp(-0.03, 0.002, a) + 0.008 * b, tz: -0.07 };
  const focusZ = lerp(0.014, -0.062, ss(seg(t, 3.5, 5.8)));
  return (
    <LightBox cam={cam} light={MOON} lightR={0.15} lightCol={C.light} lit={Lo.lit} keyLight={Lo.key} amb={Lo.amb}
      focusZ={focusZ} aper={lerp(20, 14, a)} grade={{ expo: 1.08, vig: 0.42, sat: 1.05, contrast: 0.1 }}>
      <RoomBox spill={ss(seg(t, 0.4, 3.2)) * (1 + 0.03 * Math.sin(t * 5.3))} />
      <SkyPanel stops={C.sky} stars={260} starMinY={-0.02} gain={Lo.sky} />
      <Moon x={MOON[0]} y={MOON[1]} r={0.04} k={Lo.moon} />
      <Sheet z={DEPTH.back} x={t * 0.0005} trans={TRANS.back} lit={Lo.layer(0)} finish={{ rim: 0.5 }} draw={(x) => {
        x.fillStyle = C.back;
        xiangyun(x, -0.092, 0.02, 0.0105, 1, { tail: 3 }); xiangyun(x, 0.065, 0.1, 0.0075, -1, { tail: 2.4 });
        xiangyun(x, 0.22, 0.035, 0.006, 1); xiangyun(x, -0.22, 0.1, 0.0065, 1);
      }} />
      <Sheet z={DEPTH.far} trans={TRANS.far} lit={Lo.layer(1)} draw={(x) => {
        x.fillStyle = C.far;
        karst(x, { x0: -0.28, x1: 0.28, base: -0.035, peaks: [[-0.31, 0.05, 0.026], [-0.25, 0.04, 0.022], [-0.15, 0.068, 0.026], [-0.07, 0.035, 0.018], [0.05, 0.075, 0.03], [0.12, 0.05, 0.022], [0.22, 0.065, 0.026], [0.31, 0.046, 0.026]], rough: 0.0005, carve: 0.0005 });
      }} />
      <Sheet z={DEPTH.mid} trans={TRANS.mid} lit={Lo.layer(2)} draw={(x) => {
        x.fillStyle = C.mid;
        karst(x, { x0: -0.28, x1: 0.28, base: -0.05, peaks: [[-0.34, 0.045, 0.035], [-0.22, 0.055, 0.03], [-0.12, 0.032, 0.026], [0.17, 0.052, 0.026], [0.265, 0.068, 0.028], [0.35, 0.04, 0.026]], rough: 0.0004, seed: 4, carve: 0.0006 });
        ridge(x, { x0: -0.28, x1: 0.28, base: -0.056, amp: 0.005, seed: 9, freq: 30 });
      }} />
      <Sheet z={DEPTH.story} trans={TRANS.story} lit={Lo.layer(3)} glow={2.2} glowCol={C.window} glowLit={Lo.windows}
        draw={(x) => {
          x.fillStyle = C.storyDark; ridge(x, { x0: -0.28, x1: 0.28, base: -0.07, amp: 0.003, seed: 2, freq: 20 });
          houses.forEach((hs) => jiangnanHouse(x, hs));
          x.fillStyle = C.storyDark; pavilion(x, { cx: 0.245, by: -0.073, w: 0.026, h: 0.04 });
        }}
        glowDraw={(g) => houses.forEach((hs) => jiangnanHouse(null, hs, g))} />
      <Sheet z={DEPTH.water} trans={TRANS.water} lit={Lo.layer(4)} glow={1.2} glowCol="#ffe0a6" glowLit={Lo.moon * (0.85 + 0.15 * Math.sin(t * 2.1))}
        draw={(x) => {
          x.fillStyle = C.water; waterTop(x, { x0: -0.28, x1: 0.28, base: -0.07, amp: 0.001, len: 0.05, ph: t * 0.8 });
          x.save(); x.beginPath(); x.rect(-0.28, -0.2, 0.56, 0.126); x.clip();
          waves(x, { x0: -0.28, x1: 0.28, y0: -0.076, y1: -0.2, r: 0.006, fill: C.water, line: C.waterLine, lw: 0.0006 });
          x.restore();
          x.fillStyle = C.trail; moonTrail(x, { cx: MOON[0] * 0.9, top: -0.075 });
        }}
        glowDraw={(g) => { g.fillStyle = "#fff"; moonTrail(g, { cx: MOON[0] * 0.9, top: -0.075 }); }} />
      <Sheet z={DEPTH.near} trans={TRANS.near} lit={Lo.layer(5)} glow={0.55} glowCol="#ffc766" glowLit={Lo.small}
        draw={(x) => {
          x.fillStyle = C.near; osmanthus(x, { cx: -0.215, by: -0.115, h: 0.16, flowers: ACCENT.osmanthus, seed: 5, leaves: 80, nFlowers: 60 });
          x.fillStyle = C.near;
          x.beginPath(); x.moveTo(0, -0.086); x.quadraticCurveTo(0.07, -0.05, 0.14, -0.086); x.lineTo(0.14, -0.092); x.lineTo(0, -0.092); x.closePath(); x.fill();
          x.cut(() => { x.beginPath(); x.ellipse(0.07, -0.093, 0.03, 0.026, 0, 0, Math.PI); x.fill(); });
          for (let i = 0; i < 9; i++) { const u = (i + 0.5) / 9; x.fillRect(0.012 + u * 0.116, -0.08 + Math.sin(u * Math.PI) * 0.026 - 0.003, 0.0012, 0.007); }
          x.lineWidth = 0.0009; x.strokeStyle = C.near; x.beginPath(); x.moveTo(0.01, -0.083); x.quadraticCurveTo(0.07, -0.043, 0.13, -0.083); x.stroke();
        }}
        glowDraw={(g) => { g.fillStyle = "#000"; osmanthus(g, { cx: -0.215, by: -0.115, h: 0.16, flowers: "#fff", seed: 5, leaves: 80, nFlowers: 60 }); }} />
      <Sheet z={DEPTH.front} trans={TRANS.front} lit={Lo.layer(6)} draw={(x) => {
        x.fillStyle = C.front;
        ridge(x, { x0: -0.28, x1: 0.28, base: -0.112, amp: 0.006, seed: 3, freq: 14 });
        reeds(x, { x0: 0.08, x1: 0.32, by: -0.116, h: 0.05, n: 40, seed: 8, sway: 0.04 * Math.sin(t * 0.9) });
        reeds(x, { x0: -0.34, x1: -0.14, by: -0.116, h: 0.038, n: 26, seed: 12, sway: 0.04 * Math.sin(t * 0.9 + 1) });
      }} />
      <Sheet z={DEPTH.hang} x={0.19} y={0.1} w={0.2} h={0.3} ay={0.13} rot={0.03 * Math.sin(t * 0.9) + 0.012 * Math.sin(t * 2.3)}
        trans={TRANS.front} lit={Lo.layer(7)} shadow={false} glow={1.25} glowCol={ACCENT.lanternGlow} glowLit={Lo.lanterns}
        draw={(x) => { x.fillStyle = "#0d1328"; lantern(x, { cx: -0.012, cy: -0.02, r: 0.013, stringLen: 0.2 }); lantern(x, { cx: 0.022, cy: 0.012, r: 0.01, stringLen: 0.2 }); }}
        glowDraw={(g) => { const o = { col: "#000", rib: "#000", cap: "#000", string: false, tassel: false }; lantern(null, { ...o, cx: -0.012, cy: -0.02, r: 0.013 }, g); lantern(null, { ...o, cx: 0.022, cy: 0.012, r: 0.01 }, g); }} />
      <PaperTitle lines={["灯下", "团圆"]} x={0.142} y={0.105} z={-0.104} size={0.02} t={t} at={[5.0, 5.5]}
        seal={{ text: "中秋", at: 6.4 }} lit={Lo.lit} />
    </LightBox>
  );
};
export default D1;
