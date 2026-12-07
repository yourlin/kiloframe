// 示范 D3（6 秒）：俯拍旋转升起。伞群跳圆舞，每把伞沿路径滴下自己的颜色，拉远后湿石板上出现一朵彩色图案。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  ImpastoShot, Painter, usePlate, buildPlate, LOOK, NEVER, umbrellaTop, pat, Pattern, hex, shade, KNIFE, DAB, LINE,
  P, E, rad, hash, lerp, clamp, eo, key, lin1,
} from "../../kit/impasto";

const TW = 3600;
const TH = 3600;
const TC = [1800, 1800];
const S = 250;
const BEAT = 60 / 132;
// 弧形铺地：刀痕顺着每一圈弧
const fanDir = (x: number, y: number) => {
  const row = Math.floor(y / S);
  const off = row % 2 ? S / 2 : 0;
  const cx = Math.floor((x + off) / S) * S + S / 2 - off;
  const cy = row * S + S * 1.15;
  return Math.atan2(y - cy, x - cx) + Math.PI / 2;
};
const buildTop = () =>
  buildPlate(TW, TH, 0.42, (R) => {
    R.fill(P([[0, 0], [TW, 0], [TW, TH], [0, TH]]), rad(TC[0] - 300, TC[1] - 400, 100, 2600, [[0, "#9a94a8"], [0.4, "#6e6878"], [1, "#403a4a"]]), { dir: { fn: fanDir }, group: "floor", maxR: 30, aj: 0.25, jit: 0.1 });
    for (let i = 0; i < 16; i++) {
      const x = hash(i * 3.1) * TW;
      const y = hash(i * 7.7) * TH;
      const rx = 120 + hash(i) * 260;
      R.tint(E(x, y, rx, rx * 0.45, hash(i * 2) * 3), rad(x, y, 5, rx, [[0, "rgba(200,200,225,.55)"], [1, "rgba(200,200,225,0)"]]));
    }
    const c = R.ctx;
    for (let row = 0; row < TH / S + 1; row++) {
      const off = row % 2 ? S / 2 : 0;
      for (let col = -1; col < TW / S + 1; col++) {
        const cx = col * S + S / 2 - off;
        const cy = row * S + S * 1.15;
        for (const rr of [S * 0.55, S * 0.85, S * 1.15]) {
          c.beginPath();
          c.arc(cx, cy, rr, Math.PI * 1.18, Math.PI * 1.82);
          c.strokeStyle = "rgba(40,34,48,.55)";
          c.lineWidth = 7;
          c.stroke();
        }
      }
    }
    R.line((cc) => { cc.moveTo(0, 3000); cc.lineTo(TW, 2960); }, "#2e2a36", 26, { dir: 0, group: "drain", maxR: 8 });
  }, { R: [30, 15, 7.5, 4], T: 11, seed: 13, app: (x, y) => (Math.hypot(x - TC[0], y - TC[1]) / 3000) * 0.45 });

interface Dancer { cols: Pattern; ring: number; k: number; n: number }
const DANCE: Dancer[] = (() => {
  const L: Dancer[] = [{ cols: pat("red"), ring: 0, k: 0, n: 1 }];
  ["yellow", "cobalt", "magenta", "viridian", "orange", "turq"].forEach((c, k) => L.push({ cols: k % 2 ? pat(c, "cream") : pat(c), ring: 1, k, n: 6 }));
  ["cream", "violet", "yellow", "red", "lime", "cobalt", "orange", "magenta", "turq", "viridian", "violet", "yellow"].forEach((c, k) => L.push({ cols: k % 3 === 0 ? pat(c, "cream") : pat(c), ring: 2, k, n: 12 }));
  return L;
})();
/** 圆舞的位置：tt 是开场后的秒数 → [x, y, 自转] */
function dancePos(u: Dancer, tt: number): [number, number, number] {
  const bar = BEAT * 3;
  const b = tt / bar;
  if (u.ring === 0) return [TC[0], TC[1], tt * 2.2];
  const base = (u.k / u.n) * Math.PI * 2 + (u.ring === 1 ? Math.PI / 6 : 0);
  const rr0 = u.ring === 1 ? 340 : 640;
  const enter = eo(clamp(b));
  const rStart = 1500 + (u.k % 3) * 200;
  const rot = u.ring === 1 ? (-Math.max(0, b - 1) * Math.PI) / 3 : (Math.max(0, b - 1) * Math.PI) / 4.5;
  let r = lerp(rStart, rr0, enter);
  const beatIn = (tt / BEAT) % 3;
  r += b > 1 ? Math.exp(-beatIn * 1.6) * 38 : 0; // 每个强拍圆圈"呼吸"一下
  if (u.ring === 2) r += Math.sin(Math.PI * clamp((b - 3) / 2)) * (u.k % 2 ? 190 : -110);
  if (u.ring === 1) r -= Math.sin(Math.PI * clamp((b - 3) / 2)) * 90;
  const th = base + rot + (1 - enter) * 0.9;
  return [TC[0] + Math.cos(th) * r, TC[1] + Math.sin(th) * r, tt * (u.k % 2 ? 2.6 : -2.6)];
}

const D3: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const dur = durationInFrames / fps;
  const top = usePlate("demo-top", buildTop);
  const fit = Math.max(W / 1920, H / 1080);
  const cam = { x: TC[0], y: TC[1], zoom: key(t, [[0, 1.32], [dur, 0.62]]) * fit, rot: key(t, [[0, 0, lin1], [dur, 0.55]]) };
  const p = new Painter(W, H);
  p.plate(top, { t, cam, grey: 1, reveal: NEVER });
  // 轨迹：每把伞沿路径滴下自己的颜色
  DANCE.forEach((u, i) => {
    const col = hex(u.cols[0][0]);
    for (let s = 0; s < t; s += 0.055) {
      if (u.ring === 0 && s > 0.2) break;
      const [x, y] = dancePos(u, s);
      const [x2, y2] = dancePos(u, s + 0.03);
      p.dyn.push({ x: x + (hash(i * 31 + s * 7) - 0.5) * 40, y: y + (hash(i * 17 + s * 5) - 0.5) * 40, ang: Math.atan2(y2 - y, x2 - x), len: 60 + hash(s + i) * 30, wid: 26 + hash(s * 3 + i) * 16, c: col, c2: shade(col, 0.85), seed: i * 1000 + s * 50, type: KNIFE, alpha: 0.9, hgt: 1 });
    }
  });
  p.flush({ t, cam, grey: 0, run: 0.6 });
  // 伞下的湿影
  DANCE.forEach((u, i) => {
    const [x, y] = dancePos(u, t);
    p.dyn.push({ x: x + 16, y: y + 22, ang: 0, len: 300, wid: 280, c: [0.16, 0.14, 0.2], seed: i, type: DAB, alpha: 0.35, hgt: 0.2 });
  });
  p.flush({ t, cam, grey: 0 });
  DANCE.forEach((u, i) => {
    const [x, y, sp] = dancePos(u, t);
    umbrellaTop(p.dyn, x, y, u.ring === 0 ? 150 : 128, { rot: sp, cols: u.cols, seed: 300 + i * 9, light: -2.3 - cam.rot });
  });
  p.flush({ t, cam, grey: 0, run: 0 });
  // 俯视的雨：从画面中心向外飞的短线
  for (let i = 0; i < 160; i++) {
    const ph = (t * 1.6 + hash(i * 1.3)) % 1;
    const a = hash(i * 7.7) * Math.PI * 2;
    const d = (80 + ph * 1300 * (0.6 + hash(i) * 0.6)) * fit;
    p.dyn.push({ x: W / 2 + Math.cos(a) * d, y: H / 2 + Math.sin(a) * d, ang: a, len: 10 + ph * 70, wid: 2 + ph * 2, c: [0.86, 0.88, 0.94], seed: i, type: LINE, alpha: 0.55 * ph, hgt: 0.2 });
  }
  p.flush({ t, cam: p.screen, grey: 0 });
  return <ImpastoShot layers={p.layers} post={LOOK.warm} />;
};
export default D3;
