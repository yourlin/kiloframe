// D1 宣传类：「一滴墨成山」。空白宣纸 → 一滴墨落下 → 晕开成连绵的山（带深色水线的墨晕）→
// 片名两列竖排写在画上 + 白文印 → 片名化去，手卷自右向左展开，停在卷首的高峰和松。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  InkShot, InkPaper, Layers, PaintCtx, cached, blit, blitReveal, mountain, ridgeFn, cun, pine, mk, draw, blot,
  inkText, seal, mistBand, prog, bloomR, scrollPan, eo, clamp, lerp, mulberry,
} from "../../kit/ink-wash";

const SCROLL = 1.8; // 卷长 = 画面宽 × 1.8；片头看卷尾（右端），展卷后停在卷首（左端）
const R0 = 0.8; // 片头画面左缘在卷上的位置（× 画面宽）

const scroll = (W: number, H: number, u: number) =>
  cached("d1-scroll", Math.round(W * SCROLL), H, (L) => {
    const X = (f: number) => f * W, Y = (f: number) => f * H, S = (f: number) => X(R0 + f); // S：片头画面里的位置
    // 远山（全卷，清墨）
    const far = ridgeFn([[X(0.1), Y(0.07), 140 * u], [X(0.44), Y(0.1), 170 * u], [S(-0.05), Y(0.12), 150 * u], [S(0.47), Y(0.3), 150 * u], [S(0.74), Y(0.4), 130 * u], [S(0.98), Y(0.33), 110 * u]], Y(0.84), 3, 26 * u);
    mountain(L, { ridge: far, depth: 230 * u, tone: 0.14, rim: 0.55, rimW: 24 * u, mist: 0.9, seed: 3 });
    // 卷尾的群山（中山淡墨 + 浓边 + 皴 + 苔点；近山脊浓墨）
    const mid = ridgeFn([[S(0.62), Y(0.36), 140 * u], [S(0.88), Y(0.62), 150 * u], [S(0.1), Y(0.47), 120 * u], [S(0.32), Y(0.18), 110 * u]], Y(0.98), 7, 36 * u);
    mountain(L, { ridge: mid, depth: 330 * u, tone: 0.46, rim: 1.0, rimW: 20 * u, mist: 0.7, seed: 7, xmask: (x) => clamp((x - S(-0.08)) / (0.1 * W)), x0: S(-0.1) });
    cun(L.ink, { x0: S(0.45), x1: S(0.99), ridge: mid, tone: 0.34, cun: 0.7, moss: 0.5, mossR: 1.7, seed: 7, s: u });
    const near = ridgeFn([[S(0.7), Y(0.12), 200 * u], [S(0.92), Y(0.16), 180 * u]], Y(0.97), 19, 18 * u);
    mountain(L, { ridge: near, depth: 140 * u, tone: 0.55, rim: 1.0, rimW: 16 * u, mist: 0.6, seed: 19, xmask: (x) => clamp((x - S(0.55)) / (0.12 * W)), x0: S(0.5) });
    cun(L.ink, { x0: S(0.6), x1: S(0.99), ridge: near, tone: 0.4, cun: 0.6, moss: 0.6, mossR: 1.8, seed: 19, cunLen: 0.7, s: u });
    // 卷首：右下一座小丘、画面右缘一座高峰，峰壁上长出松
    const hill = ridgeFn([[X(0.74), Y(0.2), 110 * u], [X(0.86), Y(0.12), 90 * u]], Y(0.95), 11, 12 * u);
    mountain(L, { ridge: hill, depth: 170 * u, tone: 0.42, rim: 1.0, rimW: 14 * u, mist: 0.5, seed: 11, xmask: (x) => clamp(1 - Math.abs(x / W - 0.8) / 0.16), x0: X(0.6), x1: X(0.97) });
    cun(L.ink, { x0: X(0.68), x1: X(0.9), ridge: hill, tone: 0.32, cun: 0.6, moss: 0.6, mossR: 1.6, seed: 11, cunLen: 0.6, s: u });
    const peak = ridgeFn([[X(1.0), Y(0.5), 120 * u]], Y(1.02), 23, 14 * u);
    mountain(L, { ridge: peak, depth: 380 * u, tone: 0.5, rim: 1.0, rimW: 16 * u, mist: 0.45, seed: 23, x0: X(0.86), x1: X(1.12) });
    cun(L.ink, { x0: X(0.92), x1: X(1.06), ridge: peak, tone: 0.36, cun: 1.2, moss: 0.8, mossR: 1.6, seed: 23, cunLen: 1.4, s: u });
    pine(L.ink, X(0.965), Y(0.86), 0.62 * u, 5, 0, 0, -1);
  });

const camOf = (t: number, W: number) => scrollPan(t, 3.4, 5.6, R0 * W, 0);

const paint = (L: Layers, c: PaintCtx) => {
  const { t, W, H, u } = c;
  const cam = camOf(t, W);
  const drop = [W * (R0 + 0.74), H * 0.46]; // 卷上的坐标
  const sx = (x: number) => x - cam;
  // 1) 墨滴：0.3–0.9 秒落下；落纸后一团墨慢慢化进山里
  if (t >= 0.3 && t < 0.9) {
    const k = (t - 0.3) / 0.6, y = lerp(-40 * u, drop[1], k * k), w = L.ink.wet;
    w.globalAlpha = 0.9; w.fillStyle = "#000"; w.beginPath(); w.ellipse(sx(drop[0]), y, 7 * u, (11 + 8 * k) * u, 0, 0, 7); w.fill(); w.globalAlpha = 1;
    draw(L.ink, mk([[sx(drop[0]), y - 90 * u * k], [sx(drop[0]), y - 8 * u]], { w: 3 * u, tone: 0.35, dry: 0.6, prof: "tip", seed: 3 }), 1, 0.5);
  }
  if (t >= 0.9) {
    const k = clamp((t - 0.9) / 0.6), f = 1 - clamp((t - 1.5) / 1.1);
    const R = mulberry(31);
    if (f > 0) for (let i = 0; i < 9; i++) { const a = R() * 6.28, d = R() * 40 * u * eo(k); blot(L.ink.wet, sx(drop[0]) + Math.cos(a) * d, drop[1] + Math.sin(a) * d * 0.7, (6 + R() * 26) * u * (0.3 + 0.7 * eo(k)), 0.35 * f, R() * 3, 0.6 + R() * 0.4, i + 5); }
  }
  // 2) 山从墨滴里晕开：0.9 秒起约 2.4 秒盖满画面；展卷前换成整卷直接贴
  const src = scroll(W, H, u);
  if (t < 3.3) blitReveal(L, src, drop, bloomR(t, 0.9, 2.4, Math.hypot(W, H) * 0.95), -cam, 0);
  else blit(L, src, -cam, 0);
  // 山腰一条雾带缓缓漂移（雾是擦出来的留白）
  mistBand(L, H * 0.8, H * 0.09, 0.55, t * 18 * u - cam, 4);
  // 3) 片名：两列竖排（从右往左读），1.5 秒起由湿到干；印 2.3 秒落下；展卷时化去
  const out = 1 - prog(t, 3.1, 3.7);
  const sz = 62 * u, colX = sx(W * (R0 + (H > W ? 0.2 : 0.255))), y0 = H * 0.2;
  inkText(L, "一山一水", colX, y0, { size: sz, a: prog(t, 1.5, 2.2) * out, weight: 300, tracking: 30 * u, vertical: true });
  inkText(L, "皆是归途", colX - sz * 1.5, y0 + sz * 1.7, { size: sz, a: prog(t, 1.75, 2.45) * out, weight: 300, tracking: 30 * u, vertical: true });
  seal(L, colX - sz * 2.75, y0 + sz * 7.1, 60 * u, prog(t, 2.3, 2.45) * out, 5, "mountain");
};

const D1: React.FC = () => {
  const f = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  return (
    <InkShot>
      <InkPaper paint={paint} paper={[camOf(f / fps, width), 0, 1]} />
    </InkShot>
  );
};
export default D1;
