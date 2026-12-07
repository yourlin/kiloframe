// 示范 D2（6 秒）：同一个广场，更近的机位。拱门里飘出颜料带，一拍一个，把灰色人群的黑伞依次点成满彩。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  ImpastoShot, Painter, usePlate, LOOK, NEVER, adaptCam, walker, rain, splashes, ribbon, paintBurst, pat, Pattern,
  lerp, clamp, seg, bez, Pt,
} from "../../kit/impasto";
import { buildSquare, WW, WH, HZ, ARCH, figScale } from "../D1/square";

const BEAT = 60 / 132;
const T0 = 0.9; // 第一把伞撑开的拍点
const CROWD: { x: number; y: number; cols: Pattern; f: number; coat: string }[] = [
  { x: 420, y: 820, cols: pat("yellow"), f: 1, coat: "#34303e" }, { x: 760, y: 700, cols: pat("cobalt", "cream"), f: 1, coat: "#2c3238" },
  { x: 1010, y: 900, cols: pat("viridian"), f: 1, coat: "#3a2e30" }, { x: 260, y: 1000, cols: pat("magenta"), f: 1, coat: "#30303a" },
  { x: 1250, y: 760, cols: pat("orange", "yellow"), f: -1, coat: "#2e2a34" }, { x: 600, y: 1080, cols: pat("turq"), f: 1, coat: "#26242c" },
  { x: 1380, y: 1060, cols: pat("violet", "cream"), f: -1, coat: "#3a3440" }, { x: 1120, y: 640, cols: pat("lime"), f: 1, coat: "#2a3036" },
  { x: 880, y: 1120, cols: pat("red", "cream"), f: 1, coat: "#382c34" },
];

const D2: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const dur = durationInFrames / fps;
  const square = usePlate("demo-square", buildSquare);
  const cam = adaptCam({ x: lerp(1180, 1230, t / dur), y: 700, zoom: lerp(1.2, 1.24, t / dur) }, W, H, WW, WH);
  const p = new Painter(W, H);
  p.plate(square, { t, cam, grey: 1, reveal: NEVER });
  // 颜料带：提前一拍出发，正好在拍点碰到伞尖
  CROWD.forEach((c, i) => {
    const pop = T0 + i * BEAT;
    const H0 = 260 * figScale(c.y);
    const a0: Pt = [ARCH.x - 120, ARCH.y - 200];
    const tip: Pt = [c.x + c.f * H0 * 0.12, c.y - H0 * 1.3];
    ribbon(p.dyn, (u) => bez(a0, [a0[0] - 200, a0[1] - 380], [tip[0] + 240, tip[1] - 300], tip, u), t, pop - BEAT, BEAT, { cols: [c.cols[0][0], "#ffe08a", c.cols[0][1]], wid: 16, n: 20, life: 2.4, seed: 60 + i });
  });
  p.flush({ t, cam, grey: 0 });
  CROWD.forEach((c, i) => {
    const pop = T0 + i * BEAT;
    const H0 = 260 * figScale(c.y);
    const isPop = t >= pop;
    const pk = isPop ? clamp((t - pop) / 0.14) : 0;
    const walking = t < pop - 0.2;
    const x = c.x - (walking ? (pop - 0.2 - t) * 60 * c.f : 0);
    const bounce = isPop ? 1 + 0.18 * Math.sin(Math.PI * clamp((t - pop) / 0.3)) : 1;
    const sway = !walking ? Math.sin(((t - pop) / BEAT / 3) * Math.PI * 2) * 0.5 : 0;
    walker(p.dyn, x, c.y, H0, { phase: walking ? t * 5 : 0, stride: walking ? 1 : 0, f: c.f, coat: c.coat, seed: 100 + i * 7, sway, umb: { open: 1, r: 0.34 * bounce, cols: isPop && pk > 0.5 ? c.cols : pat("black"), tilt: c.f * 0.08 + sway * 0.1 }, rev: NEVER });
    paintBurst(p.dyn, x + c.f * H0 * 0.12, c.y - H0 * 1.25, t - pop, { size: H0 * 0.09, n: 10, speed: H0 * 3, gravity: H0 * 4, life: 0.5, cols: [c.cols[0][0]], seed: i * 30 });
  });
  p.flush({ t, cam, grey: 0, run: 0.25 });
  splashes(p.dyn, t, { x0: 0, x1: WW, y0: HZ + 30, y1: WH, n: 70, fs: (y) => figScale(y) + 0.15, alpha: 0.45 });
  p.flush({ t, cam, grey: 1, reveal: NEVER });
  rain(p.dyn, t, { W, H, n: Math.round(200 * (W * H) / (1920 * 1080)), alpha: 0.45, seed: 7 });
  p.flush({ t, cam: p.screen, grey: 1, reveal: NEVER, hgt: 0.4 });
  return <ImpastoShot layers={p.layers} post={LOOK.grey} />;
};
export default D2;
