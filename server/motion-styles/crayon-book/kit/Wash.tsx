// 水彩刷过：宽带子从一边扫到另一边，前沿鼓成弧、移动时有更深的湿边；
// 边缘积色、纸纹凹处沉淀（滤镜 cb-wash），乘在纸上。蜡笔画在它上面一层 = 防染（白蜡在这里显形）。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { usePage } from "./context";
import { clamp, hash, lerp, mulberry } from "./noise";
import { WASH } from "./theme";

export type WashBand = {
  /** 带子上下沿（世界坐标） */
  y0: number;
  y1: number;
  /** 开始、结束（秒，镜头内） */
  from: number;
  to: number;
  /** 1 = 从左往右，-1 = 从右往左 */
  dir?: 1 | -1;
  seed?: number;
};

export type WashProps = {
  bands: WashBand[];
  /** 左右范围（世界坐标），默认整个可见区再各多 260 */
  x0?: number;
  x1?: number;
  /** 水彩颜色（透射色），默认群青 */
  color?: string;
  /** 整体浓度 0..1，默认 1 */
  strength?: number;
};

/** 刷子前沿的位置：带一点起步慢、中段快、收尾慢 */
export const washFront = (u: number) => {
  const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  return 0.15 * u + 0.85 * e;
};

const pathOf = (pts: [number, number][]) => "M" + pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L") + "Z";

/** 水彩层。放在要"防染"的蜡笔层下面、背景层上面 */
export const Wash: React.FC<WashProps> = ({ bands, x0, x1, color = WASH.ultramarine, strength = 1 }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { cam, S, id } = usePage();
  const t = frame / fps; // 水彩前沿按正常帧率走，不按 12 fps
  const X0 = x0 ?? cam.x - width / 2 / S - 260;
  const X1 = x1 ?? cam.x + width / 2 / S + 260;
  return (
    <g filter={`url(#cb-wash-${id})`} style={{ mixBlendMode: "multiply" }} opacity={strength}>
      {bands.map((b, bi) => {
        if (t < b.from) return null;
        const dir = b.dir ?? 1, seed = b.seed ?? bi + 1;
        const u = clamp((t - b.from) / Math.max(1e-3, b.to - b.from));
        const v = washFront(u);
        const f = dir > 0 ? lerp(X0, X1, v) : lerp(X1, X0, v);
        const moving = u < 1;
        const top: [number, number][] = [], bot: [number, number][] = [];
        for (let x = X0; x <= X1 + 40; x += 40) {
          top.push([x, b.y0 + 12 * (Math.sin(x * 0.006 + seed) + 0.6 * Math.sin(x * 0.017 + seed * 3)) + 12 * hash(x * 0.37 + seed)]);
          bot.push([x, b.y1 + 14 * (Math.sin(x * 0.005 + seed * 2) + 0.5 * Math.sin(x * 0.019 + seed)) + 14 * hash(x * 0.71 + seed)]);
        }
        const frontX = (y: number) => f + dir * 70 * Math.sin(clamp((y - b.y0) / (b.y1 - b.y0)) * Math.PI) + 12 * Math.sin(y * 0.05);
        const clip: [number, number][] = [];
        const back = dir > 0 ? X0 - 50 : X1 + 50;
        clip.push([back, b.y0 - 200]);
        for (let y = b.y0 - 200; y <= b.y1 + 200; y += 20) clip.push([frontX(y), y]);
        clip.push([back, b.y1 + 200]);
        const shape = pathOf([...top, ...bot.slice().reverse()]);
        const R = mulberry(seed * 97);
        const streaks: React.ReactNode[] = [];
        for (let i = 0; i < 26; i++) {
          const yy = lerp(b.y0, b.y1, R()), wdt = 6 + R() * 30, dark = R() < 0.55, a = R();
          if (!dark) continue;
          let d = "";
          for (let x = X0; x <= X1 + 60; x += 60) d += (x === X0 ? "M" : "L") + x.toFixed(0) + " " + (yy + 14 * Math.sin(x * 0.002 + i) + 6 * Math.sin(x * 0.01 + i * 2)).toFixed(1);
          streaks.push(<path key={i} d={d} fill="none" stroke={color} strokeWidth={wdt} opacity={0.08 + a * 0.1} />);
        }
        let wet = "";
        for (let y = b.y0 - 80; y <= b.y1 + 80; y += 16) wet += (y === b.y0 - 80 ? "M" : "L") + (frontX(y) - dir * 14).toFixed(1) + " " + y.toFixed(1);
        const cid = `cb-wclip-${id}-${bi}`, sid = `cb-wshape-${id}-${bi}`;
        return (
          <g key={bi}>
            <defs>
              <clipPath id={cid}><path d={pathOf(clip)} /></clipPath>
              <clipPath id={sid}><path d={shape} /></clipPath>
            </defs>
            <g clipPath={`url(#${cid})`}>
              <path d={shape} fill={color} opacity={0.8} />
              <g clipPath={`url(#${sid})`}>
                {streaks}
                <path d={wet} fill="none" stroke={color} strokeWidth={moving ? 34 : 22} opacity={moving ? 0.3 : 0.14} />
              </g>
            </g>
          </g>
        );
      })}
    </g>
  );
};
