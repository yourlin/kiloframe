// 示范 D1（6 秒）：灰色雨中广场。慢移 + 推，行人匆匆走过，拱门里飘出琥珀色的颜料音符（唯一的颜色），
// 片名用刀一笔笔铺上，再被雨带走。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  ImpastoShot, Painter, usePlate, buildTitlePlate, LOOK, NEVER, adaptCam, walker, rain, splashes, ribbon, pat,
  lerp, ss, seg, bez, mul, TR, SC, Pt,
} from "../../kit/impasto";
import { buildSquare, WW, WH, HZ, ARCH, figScale } from "./square";

const WALK = [
  { y: 760, x0: 260, x1: 900, f: 1, coat: "#34303e", seed: 1 }, { y: 850, x0: 1620, x1: 1120, f: -1, coat: "#2c3238", seed: 2, hat: "#1e1c22" },
  { y: 990, x0: -140, x1: 520, f: 1, coat: "#3a2e30", seed: 3 }, { y: 690, x0: 1330, x1: 1030, f: -1, coat: "#30303a", seed: 4 },
  { y: 640, x0: 640, x1: 840, f: 1, coat: "#2e2a34", seed: 5 }, { y: 720, x0: 470, x1: 700, f: 1, coat: "#3a3440", seed: 7 },
];
const NOTES = [0.5, 1.9, 3.3, 4.4];

const D1: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const dur = durationInFrames / fps;
  const square = usePlate("demo-square", buildSquare);
  const title = usePlate("demo-title-rain", () => buildTitlePlate("雨的颜色", { w: 1100, h: 300, size: 190, weight: 700 }));

  const k = ss(t / dur);
  const cam = adaptCam({ x: lerp(1030, 1090, t / dur), y: 600, zoom: lerp(0.93, 0.975, k) }, W, H, WW, WH);
  const p = new Painter(W, H);
  p.plate(square, { t, cam, grey: 1, reveal: NEVER });
  // 拱门里每个音符送出一小条琥珀色颜料带，雨把它冲下来
  NOTES.forEach((n, i) => {
    const a: Pt = [ARCH.x - 60, ARCH.y - 150];
    ribbon(p.dyn, (u) => bez(a, [a[0] - 200, a[1] - 150 - i * 12], [a[0] - 420, a[1] - 110], [a[0] - 600 - i * 30, a[1] - 230], u), t, n, 0.9, { cols: ["#f6c04a", "#eaa030", "#ffd870"], wid: 13, n: 16, life: 1.1, drip: 1, seed: 10 + i });
  });
  p.flush({ t, cam, grey: 0 });
  for (const w of WALK) {
    const H0 = 260 * figScale(w.y);
    const kk = seg(t, -0.6, dur + 0.4);
    const x = lerp(w.x0, w.x1, kk);
    const speed = Math.abs(w.x1 - w.x0) / (dur + 1);
    walker(p.dyn, x, w.y, H0, { phase: (t * speed) / (H0 * 0.55) * Math.PI, f: w.f, coat: w.coat, hat: w.hat, seed: w.seed * 10, umb: { open: 1, cols: pat("black"), r: 0.34, tilt: w.f * 0.08 }, rev: NEVER });
  }
  p.flush({ t, cam, grey: 1, reveal: NEVER, run: 0.3 });
  splashes(p.dyn, t, { x0: 0, x1: WW, y0: HZ + 30, y1: WH, n: 70, fs: (y) => figScale(y) + 0.15, alpha: 0.5 });
  p.flush({ t, cam, grey: 1, reveal: NEVER });
  // 片名：1.0 秒起刀铺 1.1 秒，4.2 秒起被雨带走
  if (t > 1.0) {
    const drift = Math.pow(seg(t, 4.2, 5.6), 2);
    const s = Math.min(1, (W * 0.78) / 1100);
    const M = mul(TR((W - 1100 * s) / 2, H * 0.13 + drift * 60), SC(s));
    p.plate(title, { t, cam: p.screen, M, grey: 0, appear: 1.0, appDur: 1.1, alpha: 1 - drift, noUnder: true });
  }
  rain(p.dyn, t, { W, H, n: Math.round(230 * (W * H) / (1920 * 1080)), alpha: 0.5, seed: 3 });
  p.flush({ t, cam: p.screen, grey: 1, reveal: NEVER, hgt: 0.4 });
  return <ImpastoShot layers={p.layers} post={LOOK.grey} />;
};
export default D1;
