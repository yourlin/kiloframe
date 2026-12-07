// D3 宣传 / 讲解：「一笔断浪」。空纸上，几笔巨大的含墨笔从浪脚扫上去，卷成一道巨浪；
// 静止片刻（只有 5% 的缓慢推近）→ 一记飞白横扫过画面（约 4 帧）→ 扫完之后浪才被劈开：上半升起淡去、下半沉落，墨点沿笔势飞溅 → 落印。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  InkShot, InkPaper, Layers, PaintCtx, wave, waveLines, sweep, draw, splitDraw, splatter, seal,
  prog, holdPush, ss, eo,
} from "../../kit/ink-wash";

const T = { paint0: 0.25, paint1: 2.7, hold: 2.7, cut0: 3.8, cut1: 3.97, split: 4.0, seal: 5.3 };

const paint = (L: Layers, c: PaintCtx) => {
  const { t, W, H, u } = c;
  const portrait = H > W;
  const z = holdPush(t, T.hold, T.cut0 - T.hold, 0.05), cx = W * 0.55, cy = H * 0.45;
  L.xf(z, (1 - z) * cx, (1 - z) * cy);
  const p = prog(t, T.paint0, T.paint1);
  const wx = W * (portrait ? 0.72 : 0.6), wy = H * (portrait ? 0.78 : 1.02), ws = (portrait ? 1.0 : 1.35) * u;
  const cut = [-0.05 * W, H * 0.5, 1.05 * W, H * 0.4];
  const k = eo(prog(t, T.split, T.split + 1.4));
  splitDraw(L, cut, k, (am) => {
    wave(L.ink, { x: wx, y: wy, s: ws, rise: 0.7 + 0.3 * ss(p * 1.3), curl: 0.5 + 0.5 * ss(p), t, seed: 21, p, am });
    waveLines(L.ink, W * 0.0, W * 0.4, H * 0.9, 5, u, t, 41, 0.6 * p * am);
  });
  // 飞白：从左外扫到右外；扫完后墨点沿笔势飞溅
  const kc = prog(t, T.cut0, T.cut1);
  if (kc > 0) draw(L.ink, sweep(cut[0], cut[1], cut[2], cut[3], 40 * u, { seed: 777 }), kc);
  splatter(L, W * 0.62, H * 0.45, 1, -0.12, t - T.split, 34, u, 61);
  L.xf(1, 0, 0);
  seal(L, W * 0.08, H * 0.8, 56 * u, prog(t, T.seal, T.seal + 0.15), 3, "water");
};

const D3: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  const shake = t > T.cut1 && t < T.cut1 + 0.3 ? [Math.sin(f * 2.3) * 4 * (1 - (t - T.cut1) / 0.3), Math.cos(f * 1.7) * 2 * (1 - (t - T.cut1) / 0.3)] : [0, 0];
  return (
    <InkShot>
      <InkPaper paint={paint} shake={shake} />
    </InkShot>
  );
};
export default D3;
