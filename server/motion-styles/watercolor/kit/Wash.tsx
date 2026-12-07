// 纸面转场：雾把画面洗回白纸（MistErase）、刷边揭开（BrushReveal）、翻页（PageTurn）。
import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { eio, fbm, lerp } from "./engine";
import { useFrameInfo } from "./Canvas";
import { PAPER } from "./theme";

const wavyTop = (top: number, W: number, H: number, salt: number, t: number) => {
  const pts: string[] = [];
  for (let x = -10; x <= W + 40; x += 40 * (W / 1920)) pts.push(`${x}px ${top + (fbm(x * 0.006 * (1920 / W) + salt) - 0.5) * 160 * (H / 1080) + Math.sin(x * 0.01 + t) * 12}px`);
  return `polygon(-10px ${H + 20}px, ${pts.join(", ")}, ${W + 10}px ${H + 20}px)`;
};

/**
 * 雾洗：两层纸从底部以波浪上沿升起，把下面的画面抹回白纸。progress 0～1（原版 3.3 秒，eio 已内置）。
 * 放在要被抹掉的图层之后、新画面之前。
 */
export const MistErase: React.FC<{ progress: number }> = ({ progress }) => {
  const { W, H, t } = useFrameInfo();
  const c = eio(progress);
  if (c <= 0) return null;
  return (
    <>
      {([[120, 0.55], [0, 1]] as const).map(([lift, a], i) => {
        const top = (1180 - c * 1400 - lift) * (H / 1080);
        return (
          <AbsoluteFill key={i} style={{ clipPath: wavyTop(top, W, H, lift, t), opacity: a, backgroundColor: PAPER }}>
            <Img src={staticFile("watercolor/paper.webp")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </AbsoluteFill>
        );
      })}
    </>
  );
};

/**
 * 刷边揭开：竖向波浪边（每 40px 一个点、±80px 噪声）从左扫到右，露出 children。progress 0～1（原版 3.2 秒、eio 已内置）。
 * direction="down" 时改为从上往下的横向波浪边。
 */
export const BrushReveal: React.FC<{ progress: number; direction?: "right" | "down"; children: React.ReactNode }> = ({ progress, direction = "right", children }) => {
  const { W, H } = useFrameInfo();
  const p = eio(progress);
  if (p >= 1) return <AbsoluteFill>{children}</AbsoluteFill>;
  if (p <= 0) return null;
  const pts: string[] = [];
  if (direction === "right") {
    const R = lerp(-150, W + 180, p) * 1;
    for (let y = -10; y <= H + 40; y += 40) pts.push(`${R + (fbm(y * 0.02) - 0.5) * 160 * (W / 1920)}px ${y}px`);
    return <AbsoluteFill style={{ clipPath: `polygon(-10px -10px, ${pts.join(", ")}, -10px ${H + 10}px)` }}>{children}</AbsoluteFill>;
  }
  const B = lerp(-150, H + 180, p);
  for (let x = W + 10; x >= -40; x -= 40) pts.push(`${x}px ${B + (fbm(x * 0.02 + 5) - 0.5) * 160 * (H / 1080)}px`);
  return <AbsoluteFill style={{ clipPath: `polygon(-10px -10px, ${W + 10}px -10px, ${pts.join(", ")})` }}>{children}</AbsoluteFill>;
};

/**
 * 翻页：新的一张纸带着内容从右边滑进来盖住旧页（左缘一条柔和阴影）。progress 0～1（建议 1.0～1.4 秒，eio 已内置）。
 * children 是新页内容（自己会带一层纸）。
 */
export const PageTurn: React.FC<{ progress: number; children: React.ReactNode }> = ({ progress, children }) => {
  const { W } = useFrameInfo();
  const p = eio(progress);
  if (p <= 0) return null;
  const x = (1 - p) * (W + 40);
  return (
    <AbsoluteFill style={{ transform: `translateX(${x}px) rotate(${(1 - p) * 1.2}deg)`, transformOrigin: "0% 100%", boxShadow: p < 1 ? `-${18}px 0 40px rgba(60,45,30,${0.18 * (1 - p * 0.6)})` : undefined }}>
      <AbsoluteFill style={{ backgroundColor: PAPER }}>
        <Img src={staticFile("watercolor/paper.webp")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </AbsoluteFill>
      {children}
    </AbsoluteFill>
  );
};
