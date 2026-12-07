// D2 讲解类：「踏水而行」。横向跟拍：远山清墨极慢地视差移动（0.15 倍），水是留白，只有几道干笔水痕；
// 一个写意人物以轻功从右侧入画、一拍二地点水前行，每次落脚留下一圈墨圈涟漪；前景芦苇从画面底边掠过。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  InkShot, InkPaper, Layers, PaintCtx, cached, blit, mountain, ridgeFn, reed, waterStreaks,
  figure, leapCycle, rippleAt, onTwos,
} from "../../kit/ink-wash";

const V = 260; // 镜头向左跟拍的速度 px/s（1080p）
const PERIOD = 0.9; // 一步 0.9 秒

const far = (W: number, H: number, u: number) =>
  cached("d2-far", Math.round(W * 1.4), H, (L) => {
    const X = (f: number) => f * W, Y = (f: number) => f * H;
    const r = ridgeFn([[X(0.23 + 0.3), Y(0.14), 150 * u], [X(0.77 + 0.3), Y(0.18), 170 * u], [X(0.0), Y(0.1), 150 * u], [X(1.3), Y(0.08), 140 * u]], Y(0.82), 13, 22 * u);
    mountain(L, { ridge: r, depth: 190 * u, tone: 0.14, rim: 0.6, rimW: 22 * u, mist: 0.85, seed: 13 });
  });

// 人物在画面上的位置（镜头跟着他，所以他在画面里只是慢慢往左挪）
const figX = (t: number, W: number) => W * (1.08 - 0.055 * t);

const paint = (L: Layers, c: PaintCtx) => {
  const { t, W, H, u } = c;
  const cam = V * u * t; // 世界相对画面向右移
  blit(L, far(W, H, u), -0.3 * W + cam * 0.15, 0);
  waterStreaks(L.ink, -3 * W + cam, W + cam, H * 0.92, 40, u, 31);
  const waterY = H * 0.88;
  // 涟漪：每次点水（相位 0）记下世界位置，之后随镜头一起向右移
  for (let k = -1; k < 8; k++) {
    const ti = k * PERIOD + 0.05;
    if (ti > t) break;
    const wx = figX(ti, W) - V * u * ti; // 世界坐标
    rippleAt(L.ink, wx + cam + 6 * u, waterY + 2 * u, t - ti, u, k + 3, 80);
  }
  const t2 = onTwos(t);
  const { pose, lift } = leapCycle((t2 - 0.05) / PERIOD);
  figure(L.ink, pose, { x: figX(t2, W), y: waterY - lift * 70 * u, s: 2.5 * u, dir: -1, t: t2, seed: 7, boil: Math.floor(c.f / 2) });
  // 前景芦苇：比水面更快地掠过画面底边（近处视差大）
  for (let i = 0; i < 5; i++) reed(L.ink, -0.6 * W + cam * 1.6 + i * 30 * u, H * 1.02, (190 + i * 40) * u, u, 9 + i, -0.25 + i * 0.1, 0.85);
};

const D2: React.FC = () => {
  const f = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  return (
    <InkShot>
      <InkPaper paint={paint} paper={[-V * (height / 1080) * (f / fps), 0, 1]} />
    </InkShot>
  );
};
export default D2;
