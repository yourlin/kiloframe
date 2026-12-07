// D2 · 两扇窗，一个光（讲解类）：左边小镇的圆窗、右边城市高楼的一扇窗，中间同一个月亮；
// 两道虚线光从窗口长向月亮；镜头缓缓拉开；最后 1.2 秒近景祥云幕合上（转场）。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  LightBox, Sheet, SkyPanel, Moon, LightArcs, CloudCurtain, LADDERS, TRANS, ACCENT, Pen,
  karst, ridge, xiangyun, waves, waterTop, osmanthus, reeds, jiangnanHouse, towers, elderSit, youthSit, arm,
  eio, seg, lerp, clamp, ss, mulberry, TAU,
} from "../../kit/paper-lantern";

const N = LADDERS.night, CI = LADDERS.city;
const MM: [number, number] = [0, 0.07];

const leftSet = (x: Pen | null, g: Pen | null) => {
  if (x) {
    x.fillStyle = "#1d2a52"; ridge(x, { x0: -0.28, x1: -0.05, base: -0.1, amp: 0.004, seed: 2, freq: 20 }); x.fillRect(-0.28, -0.2, 0.23, 0.1);
    osmanthus(x, { cx: -0.24, by: -0.1, h: 0.1, flowers: ACCENT.osmanthus, seed: 5, leaves: 40, nFlowers: 30 });
    jiangnanHouse(x, { cx: -0.14, by: -0.1, w: 0.1, h: 0.055, windows: [], wall: "#4a5f96", tile: N.storyDark });
  }
  const wx = -0.13, wy = -0.1 + 0.0275, wr = 0.016;
  if (g) {
    g.fillStyle = "#fff"; g.beginPath(); g.circle(wx, wy, wr); g.fill();
    g.fillStyle = "#000"; g.save(); g.translate(wx - 0.004, wy - wr); elderSit(g, 0.04); g.restore();
    return;
  }
  if (!x) return;
  x.fillStyle = "#f4c46e"; x.beginPath(); x.circle(wx, wy, wr); x.fill();
  x.save(); x.beginPath(); x.circle(wx, wy, wr); x.clip();
  x.fillStyle = "#3a1d10"; x.translate(wx - 0.004, wy - wr); elderSit(x, 0.04); x.translate(0, 0.04 * 0.29); arm(x, 0.04, 1.0, -0.2, { sleeve: 1.2 });
  x.restore();
  x.strokeStyle = N.storyDark; x.lineWidth = 0.0015; x.beginPath(); x.circle(wx, wy, wr); x.stroke();
};

const rightSet = (x: Pen | null, g: Pen | null) => {
  const bx = 0.15, by = -0.1, bw = 0.07, bh = 0.14;
  const tw = { x0: 0.05, x1: 0.28, by: -0.1, col: CI.story, win: CI.window, dark: "#231e4a", seed: 21, hmin: 0.04, hmax: 0.09, wmin: 0.02, wmax: 0.035, cell: 0.004, lit: 0.25, gap: 0.004 };
  if (x) { x.fillStyle = CI.storyDark; x.fillRect(0.05, -0.2, 0.23, 0.1); towers(x, null, tw); x.fillStyle = CI.storyDark; x.fillRect(bx - bw / 2, by, bw, bh); x.fillRect(bx - bw * 0.3, by + bh, bw * 0.6, 0.01); }
  else if (g) towers(null, g, tw);
  const wx = bx - 0.012, wy = by + bh * 0.62, ww = 0.028, wh = 0.022;
  if (g) {
    g.fillStyle = "#fff"; g.fillRect(wx - ww / 2, wy - wh / 2, ww, wh);
    g.fillStyle = "#000"; g.save(); g.translate(wx + 0.004, wy - wh / 2); g.scale(-1, 1); youthSit(g, 0.04); g.restore();
    return;
  }
  if (!x) return;
  x.fillStyle = "#f7d38f"; x.fillRect(wx - ww / 2, wy - wh / 2, ww, wh);
  x.save(); x.beginPath(); x.rect(wx - ww / 2, wy - wh / 2, ww, wh); x.clip();
  x.fillStyle = "#2a1d3a"; x.translate(wx + 0.004, wy - wh / 2); x.scale(-1, 1); youthSit(x, 0.04); x.translate(0, 0.04 * 0.275); arm(x, 0.04, 1.0, -0.2);
  x.restore();
  for (let i = 0; i < 18; i++) { const R = mulberry(40 + i); if (R() < 0.6) continue; x.fillStyle = CI.window; x.fillRect(bx - bw / 2 + 0.006 + (i % 3) * 0.022, by + 0.01 + Math.floor(i / 3) * 0.02, 0.012, 0.008); }
};

const D2: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps, dur = durationInFrames / fps;
  const u = eio(clamp(t / dur));
  const cam = { x: 0, y: lerp(0.05, 0.0, u), z: lerp(0.3, 0.5, u), tx: 0, ty: lerp(0.055, 0.0, u), tz: -0.08 };
  const k = eio(seg(t, 0.8, 3.4));
  const trail = (c: Pen, col: string) => { c.fillStyle = col; const R = mulberry(3); c.beginPath(); for (let i = 0; i < 30; i++) { const w = 0.02 * (0.3 + R() * 0.8); c.newSub(); c.ellipse((R() - 0.5) * 0.01, -0.058 - i * 0.0025, w / 2, 0.0004, 0, 0, TAU); c.closePath(); } c.fill(); };
  return (
    <LightBox cam={cam} light={MM} lightR={0.16} lightCol={N.light} keyLight={0.9} focusZ={-0.065} aper={12}>
      <SkyPanel z={-0.14} stops={["#0a1330", "#1a2c5c", "#34487c", "#4a5a86"]} stars={240} starMinY={-0.03} />
      <Moon x={MM[0]} y={MM[1]} z={-0.13} r={0.045} k={1 + 0.15 * ss(seg(t, 3.2, 4.2))} />
      <Sheet z={-0.115} trans={0.85} draw={(x) => { x.fillStyle = N.back; xiangyun(x, -0.075, 0.045, 0.009, 1, { tail: 3 }); xiangyun(x, 0.08, 0.1, 0.007, -1, { tail: 2.4 }); xiangyun(x, 0.2, 0.03, 0.0055, -1); xiangyun(x, -0.21, 0.11, 0.006, 1); }} />
      <Sheet z={-0.1} trans={TRANS.far} draw={(x) => { x.fillStyle = N.far; karst(x, { x0: -0.28, x1: 0.28, base: -0.03, peaks: [[-0.2, 0.04, 0.025], [-0.12, 0.06, 0.025], [-0.04, 0.035, 0.02], [0.05, 0.05, 0.025], [0.13, 0.065, 0.025], [0.21, 0.04, 0.022]], carve: 0.0005 }); }} />
      <Sheet z={-0.085} trans={0.4} glow={1} glowCol="#ffe0a6"
        draw={(x) => {
          x.fillStyle = N.water; waterTop(x, { x0: -0.28, x1: 0.28, base: -0.05, amp: 0.001, len: 0.05, ph: t * 0.8 });
          x.save(); x.beginPath(); x.rect(-0.28, -0.2, 0.56, 0.145); x.clip(); waves(x, { x0: -0.28, x1: 0.28, y0: -0.057, y1: -0.2, r: 0.006, fill: N.water, line: N.waterLine, lw: 0.0006 }); x.restore();
          trail(x, N.trail);
        }}
        glowDraw={(g) => trail(g, "#fff")} />
      <LightArcs z={-0.07} center={MM} k={k} arcs={[
        { from: [-0.13, -0.07], ctrl: [-0.1, 0.06], to: [MM[0] - 0.03, MM[1] - 0.01] },
        { from: [0.138, -0.013], ctrl: [0.11, 0.07], to: [MM[0] + 0.03, MM[1] - 0.01] },
      ]} />
      <Sheet z={-0.06} trans={0.2} glow={2.2} glowCol={N.window} draw={(x) => leftSet(x, null)} glowDraw={(g) => leftSet(null, g)} />
      <Sheet z={-0.06} trans={0.2} glow={2.2} glowCol="#ffd08a" draw={(x) => rightSet(x, null)} glowDraw={(g) => rightSet(null, g)} />
      <Sheet z={-0.03} trans={TRANS.front} draw={(x) => { x.fillStyle = N.front; ridge(x, { x0: -0.28, x1: 0.28, base: -0.14, amp: 0.006, seed: 3, freq: 14 }); reeds(x, { x0: -0.05, x1: 0.05, by: -0.14, h: 0.03, n: 20, seed: 8, sway: 0.04 * Math.sin(t) }); }} />
      <CloudCurtain close={eio(seg(t, dur - 1.2, dur))} />
    </LightBox>
  );
};
export default D2;
