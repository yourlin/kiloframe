// 丝印旅行海报 · 墨层、纸张和印后整饰（SVG）
import React, { useId } from "react";
import { staticFile } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { CONDENSE, FONT, PAPER } from "./theme";

export const LIB = "silkscreen-poster";
/** 每个实例一个合法的 SVG id */
export const useUid = (p: string) => p + useId().replace(/[^a-zA-Z0-9_-]/g, "");
const BIG = "M-100000 -100000H100000V100000H-100000Z";

/** 纹理贴图（纸、墨斑、针孔）：SilkStage 里已经放了一份；自己写 <svg> 时放一次 */
export const SilkDefs: React.FC = () => (
  <defs>
    <pattern id="silk-paper" patternUnits="userSpaceOnUse" width={307.2} height={307.2}>
      <image href={staticFile(`${LIB}/paper.png`)} width={307.2} height={307.2} />
    </pattern>
    <pattern id="silk-mottle" patternUnits="userSpaceOnUse" width={430} height={430} x={13} y={7}>
      <image href={staticFile(`${LIB}/mottle.png`)} width={430} height={430} />
    </pattern>
    <pattern id="silk-speck" patternUnits="userSpaceOnUse" width={307.2} height={307.2} x={5} y={11}>
      <image href={staticFile(`${LIB}/speck.png`)} width={307.2} height={307.2} />
    </pattern>
  </defs>
);

/** 纸面：奶油纸 + 纸纹纤维。纸是一种颜色：没印的地方就是画面里最亮的东西 */
export const PaperSheet: React.FC<{ x: number; y: number; w: number; h: number; paper?: string }> = ({ x, y, w, h, paper = PAPER }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} fill={paper} />
    <rect x={x} y={y} width={w} height={h} fill="url(#silk-paper)" opacity={paper === PAPER ? 1 : 0.5} style={paper === PAPER ? undefined : { mixBlendMode: "multiply" }} />
  </g>
);

/** 印后整饰：墨斑（multiply ~55%）+ 针孔和干刮细痕（纸色 ~75%）。整张纸一起做：纸上看不出，墨上看得出 */
export const InkFinish: React.FC<{ x: number; y: number; w: number; h: number; amt?: number }> = ({ x, y, w, h, amt = 1 }) => (
  <g pointerEvents="none">
    <rect x={x} y={y} width={w} height={h} fill="url(#silk-mottle)" opacity={0.55 * amt} style={{ mixBlendMode: "multiply" }} />
    <rect x={x} y={y} width={w} height={h} fill="url(#silk-speck)" opacity={0.75 * amt} />
  </g>
);

/** 拉墨前沿裁切：clip 是"已经印上的区域"（wipeRegion 的结果）；不给就不裁 */
export const Clip: React.FC<{ d?: string | null; transform?: string; children: React.ReactNode }> = ({ d, transform, children }) => {
  const id = useUid("clip");
  if (!d) return <>{children}</>;
  return (
    <g clipPath={`url(#${id})`}>
      <defs><clipPath id={id}><path d={d} transform={transform} /></clipPath></defs>
      {children}
    </g>
  );
};

export type InkProps = {
  /** 形状（当前坐标系单位） */
  d: string;
  /** 镂空：留出纸白（或下层墨）的洞 */
  knock?: string;
  color: string;
  /** 套色错位 [dx,dy]，1080p 下 1–3 px */
  reg?: [number, number];
  /** 拉墨前沿（wipeRegion）；p≥1 时不用给 */
  clip?: string | null;
  /** 墨层厚度：左上亮边、右下暗边，0..1 */
  sheen?: number;
  /** 叠色边：同一块版 multiply 错开 (2.2,-1.6) 再压一道，0..1 */
  trap?: number;
  /** 厚度边宽（单位），默认 1.6 */
  lw?: number;
  opacity?: number;
};
/** 一块不透明平涂墨。后印的墨完全盖住先印的；不描边、不渐变 */
export const Ink: React.FC<InkProps> = ({ d, knock, color, reg = [0, 0], clip, sheen = 0, trap = 0, lw = 1.6, opacity = 1 }) => {
  const sid = useUid("sh");
  const full = knock ? d + knock : d;
  const rule = knock ? "evenodd" : "nonzero";
  if (opacity <= 0) return null;
  return (
    <Clip d={clip}>
      <g transform={`translate(${reg[0]} ${reg[1]})`} opacity={opacity}>
        {trap > 0 && <path d={full} fillRule={rule} fill={color} opacity={0.45 * trap} transform="translate(2.2 -1.6)" style={{ mixBlendMode: "multiply" }} />}
        <path d={full} fillRule={rule} fill={color} />
        {sheen > 0 && (
          <g clipPath={`url(#${sid})`}>
            <defs><clipPath id={sid}><path d={full} clipRule={rule} /></clipPath></defs>
            <path d={full} fillRule={rule} fill="#ffffff" opacity={0.22 * sheen} />
            <path d={full} fillRule={rule} fill={color} transform={`translate(${lw} ${lw})`} />
            <path d={BIG + full} fillRule="evenodd" fill="#000" opacity={0.12 * sheen} transform={`translate(${-lw * 0.8} ${-lw * 0.8})`} />
          </g>
        )}
      </g>
    </Clip>
  );
};

export type InkTextProps = {
  text: string; x: number; y: number; size: number; color: string;
  weight?: number; anchor?: "start" | "middle" | "end";
  /** 字距（em） */
  tracking?: number;
  /** 横向压缩，展示字默认 CONDENSE（0.8），标签用 1 */
  condense?: number;
  /** 最大宽度：超出就把字号缩小，最小 minSize */
  maxWidth?: number; minSize?: number;
  reg?: [number, number]; clip?: string | null; opacity?: number;
  /** 加粗描边（em，同色）：系统字体最粗只到 Bold，展示字（weight ≥ 800）默认 0.045 加到 Black 的笔画 */
  heavy?: number;
};
/** 量一行字的宽度（单位同字号），已含字距和横向压缩 */
export function textWidth(text: string, size: number, weight = 900, tracking = 0, condense = 1) {
  const m = measureText({ text, fontFamily: FONT, fontSize: size, fontWeight: String(weight), letterSpacing: `${tracking * size}px` });
  return m.width * condense;
}
/** 自动缩字号：从 maxSize 往下，直到宽度 ≤ maxWidth */
export function fitSize(text: string, maxWidth: number, maxSize: number, minSize: number, weight = 900, tracking = 0, condense = 1) {
  const w = textWidth(text, maxSize, Math.min(weight, 700), tracking, condense);
  return Math.max(minSize, Math.min(maxSize, (maxSize * maxWidth) / Math.max(1, w)));
}
/** 一行印上去的字：也是一块墨（同样有套色错位和拉墨前沿） */
export const InkText: React.FC<InkTextProps> = ({ text, x, y, size, color, weight = 900, anchor = "start", tracking = 0, condense = CONDENSE, maxWidth, minSize = size * 0.5, reg = [0, 0], clip, opacity = 1, heavy }) => {
  const hv = heavy ?? (weight >= 800 ? 0.045 : 0);
  const s = maxWidth ? fitSize(text, maxWidth, size, minSize, weight, tracking, condense) : size;
  return (
    <Clip d={clip}>
      <g transform={`translate(${x + reg[0]} ${y + reg[1]}) scale(${condense} 1)`} opacity={opacity}>
        <text x={0} y={0} fontFamily={FONT} fontWeight={Math.min(weight, 700)} fontSize={s} letterSpacing={tracking * s} textAnchor={anchor} fill={color}
          stroke={hv > 0 ? color : undefined} strokeWidth={hv > 0 ? hv * s : undefined} strokeLinejoin="round" paintOrder="stroke">{text}</text>
      </g>
    </Clip>
  );
};
