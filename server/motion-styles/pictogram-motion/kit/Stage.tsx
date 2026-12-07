// 舞台：太阳盘（实色圆 + 一道缓慢扫过的白光）和放在上面的象形人。
// 人形层自带"组装"入场（切成横条从左右错位滑进）和渐变遮罩（环境道具不越进文字区）。
import React, { useId } from "react";
import { AbsoluteFill } from "remotion";
import { clamp, E, inv } from "./motion";
import { FigColors, useGrid } from "./theme";
import { FigureUnits, PoseDef } from "./Figure";
import { POSES } from "./poses";

/** 太阳盘。lt = 镜头内秒数（光从左下扫到右上，0.05～1.1 s，o3） */
export const SunDisc: React.FC<{ x: number; y: number; r: number; color: string; lt: number; sweep?: number }> = ({ x, y, r, color, lt, sweep = 0.09 }) => {
  const { W, H } = useGrid();
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const sx = x - r * 1.6 + E.o3(inv(0.05, 1.1, lt)) * r * 3.2;
  return (
    <AbsoluteFill>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <linearGradient id={id + "g"} gradientUnits="userSpaceOnUse" x1={sx - r * 0.5} y1={y - r} x2={sx + r * 0.5} y2={y + r}>
            <stop offset="0" stopColor="#fff" stopOpacity={0} />
            <stop offset="0.5" stopColor="#fff" stopOpacity={sweep} />
            <stop offset="1" stopColor="#fff" stopOpacity={0} />
          </linearGradient>
        </defs>
        <circle cx={x} cy={y} r={Math.max(0, r)} fill={color} />
        <circle cx={x} cy={y} r={Math.max(0, r)} fill={`url(#${id}g)`} />
      </svg>
    </AbsoluteFill>
  );
};

/** 遮罩：人形层只出现在 x0 右边 / x1 左边 / y1 上面，边缘 f px 渐隐（px，已按画面算好） */
export type StageMask = { x0?: number; x1?: number; y1?: number; f?: number };

export type PictoStageProps = {
  /** 动作：POSES 里的名字，或自己写的 PoseDef */
  pose: string | PoseDef;
  /** 本卡开始后的拍数 */
  u: number;
  C: FigColors;
  /** 髋部在画面上的位置（px） */
  x: number;
  y: number;
  /** 身高（px）：卡片 520～560 × k */
  U: number;
  /** 组装进度 0→1（0 = 被切成横条错开，1 = 完整）。普通卡 0～0.42 s，快切卡 0～0.28 s，o3 */
  asm?: number;
  mask?: StageMask;
};

/** 舞台上的人形（含它的道具和环境） */
export const PictoStage: React.FC<PictoStageProps> = ({ pose, u, C, x, y, U, asm = 1, mask }) => {
  const { W, H, k } = useGrid();
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const def = typeof pose === "string" ? POSES[pose] ?? POSES.wave : pose;
  const f = mask?.f ?? 90 * k;
  const st = (v: number) => clamp(v / W);
  const sv = (v: number) => clamp(v / H);
  const band = 54 * k, kk = 1 - asm;
  const bands: React.ReactNode[] = [];
  if (asm < 0.999) {
    for (let yy = 0, j = 0; yy < H; yy += band, j++) {
      const dx = kk * (j % 2 ? 1 : -1) * (90 + ((j * 37) % 5) * 40) * k;
      bands.push(
        <g key={j} clipPath={`url(#${id}b${j})`} opacity={clamp(asm * 3)}>
          <use href={`#${id}f`} x={dx} />
        </g>,
      );
    }
  }
  return (
    <AbsoluteFill>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <g id={`${id}f`} transform={`translate(${x} ${y}) scale(${U})`}>
            <FigureUnits def={def} u={u} C={C} />
          </g>
          {asm < 0.999
            ? Array.from({ length: Math.ceil(H / band) }, (_, j) => (
                <clipPath id={`${id}b${j}`} key={j}>
                  <rect x={-W} y={j * band} width={W * 3} height={band + 0.5} />
                </clipPath>
              ))
            : null}
          {mask ? (
            <>
              <linearGradient id={`${id}mx`} gradientUnits="objectBoundingBox" x1="0" y1="0" x2="1" y2="0">
                {mask.x0 != null ? (
                  <>
                    <stop offset={0} stopColor="#fff" stopOpacity={0} />
                    <stop offset={st(mask.x0 - f)} stopColor="#fff" stopOpacity={0} />
                    <stop offset={st(mask.x0)} stopColor="#fff" stopOpacity={1} />
                  </>
                ) : (
                  <stop offset={0} stopColor="#fff" stopOpacity={1} />
                )}
                {mask.x1 != null ? (
                  <>
                    <stop offset={st(mask.x1)} stopColor="#fff" stopOpacity={1} />
                    <stop offset={st(mask.x1 + f)} stopColor="#fff" stopOpacity={0} />
                    <stop offset={1} stopColor="#fff" stopOpacity={0} />
                  </>
                ) : (
                  <stop offset={1} stopColor="#fff" stopOpacity={1} />
                )}
              </linearGradient>
              <linearGradient id={`${id}my`} gradientUnits="objectBoundingBox" x1="0" y1="0" x2="0" y2="1">
                <stop offset={0} stopColor="#fff" stopOpacity={1} />
                <stop offset={mask.y1 != null ? sv(mask.y1 - f) : 1} stopColor="#fff" stopOpacity={1} />
                <stop offset={mask.y1 != null ? sv(mask.y1) : 1} stopColor="#fff" stopOpacity={mask.y1 != null ? 0 : 1} />
                <stop offset={1} stopColor="#fff" stopOpacity={mask.y1 != null ? 0 : 1} />
              </linearGradient>
              <mask id={`${id}mk`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
                <rect x={0} y={0} width={W} height={H} fill={`url(#${id}mx)`} />
              </mask>
              <mask id={`${id}mk2`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
                <rect x={0} y={0} width={W} height={H} fill={`url(#${id}my)`} />
              </mask>
            </>
          ) : null}
        </defs>
        <g mask={mask ? `url(#${id}mk)` : undefined}>
          <g mask={mask ? `url(#${id}mk2)` : undefined}>{asm >= 0.999 ? <use href={`#${id}f`} /> : bands}</g>
        </g>
      </svg>
    </AbsoluteFill>
  );
};
