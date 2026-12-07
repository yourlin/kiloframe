// 墨线淡彩的基础件：InkForm（淡彩 + 背光暗部 + 排线 + 墨线轮廓）、InkStroke（开放线）、FilmScene（胶片坐标的 SVG 画布）、Camera。
import React, { useId } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { bbox, hatchD, inkD, pathD, Pt, shift } from "./geom";
import { clamp } from "./motion";
import { FILM, grey, LIGHT, SF, V } from "./theme";

const sid = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");

/** 墨线重描键：每秒 12 次（"一拍二"）。所有墨线共用 */
export const useBoil = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return Math.floor((frame / fps) * 12 + 1e-6);
};

export type InkFormProps = {
  /** 闭合点列（胶片坐标） */
  pts: Pt[];
  /** 淡彩灰值 0 黑～1 白（常用 V[0..4] 或 TONE.*） */
  v?: number;
  /** 光照渐变强度（默认 0.16） */
  grad?: number;
  /** 墨线宽（默认 3.2，0 = 不描边） */
  line?: number;
  /** 排线强度 0～1；不给时按灰值自动（越暗越密，0.62 以上没有） */
  hatch?: number;
  /** 交叉排线 0～1；不给时灰值 < 0.2 自动 0.6 */
  cross?: number;
  /** 排线线距（不给时暗部 4.5、其余 6） */
  gap?: number;
  /** 背光一侧的月牙暗部，偏移像素（0 = 不要） */
  shade?: number;
  /** 圆柱明暗：轴的角度（弧度），两侧压暗 */
  cyl?: number;
  /** 保留色相：给了就用这个颜色填充（配合 SilentFilm 的 colour 层，见说明书"唯一的颜色"） */
  color?: string;
  seed?: number;
  /** 干笔断线 0～1 */
  dry?: number;
  /** 不透明度 */
  opacity?: number;
};

/** 一个画出来的形体：淡彩 → 背光暗部 → 排线 → 墨线轮廓 */
export const InkForm: React.FC<InkFormProps> = ({
  pts,
  v: v0 = V[3],
  grad = 0.16,
  line = 3.2,
  hatch,
  cross,
  gap,
  shade = 0,
  cyl,
  color,
  seed = 1,
  dry,
  opacity = 1,
}) => {
  const id = sid(useId());
  const boil = useBoil();
  const [x0, y0, x1, y1] = bbox(pts);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const r = Math.max(x1 - x0, y1 - y0) * 0.5 + 1;
  const [lx, ly] = LIGHT;
  const d = pathD(pts);
  const hs = color ? 0 : hatch ?? clamp((0.74 - v0) * 2);
  const cr = cross ?? (v0 < 0.4 ? 0.9 : 0);
  const side = v0 > 0.3;
  const g = gap ?? (v0 < 0.3 ? 4 : 5);
  // 暗部的深度一部分交给排线：底色提亮一点，排线压暗（像版画）
  const v = color ? v0 : Math.min(0.95, v0 + hs * 0.06);
  const big = `M${x0 - 60} ${y0 - 60}H${x1 + 60}V${y1 + 60}H${x0 - 60}Z`;
  // 圆柱明暗：沿轴的法线方向两边压暗，靠光一侧亮芯
  let cylEl: React.ReactNode = null;
  if (cyl !== undefined) {
    const nx = -Math.sin(cyl);
    const ny = Math.cos(cyl);
    const ext = (Math.abs(nx) * (x1 - x0)) / 2 + (Math.abs(ny) * (y1 - y0)) / 2 + 1;
    const lit = nx * lx + ny * ly > 0;
    cylEl = (
      <>
        <linearGradient
          id={`${id}c`}
          gradientUnits="userSpaceOnUse"
          x1={cx - nx * ext}
          y1={cy - ny * ext}
          x2={cx + nx * ext}
          y2={cy + ny * ext}
        >
          <stop offset={0} stopColor="rgb(20,16,12)" stopOpacity={lit ? 0.21 : 0.13} />
          <stop offset={lit ? 0.38 : 0.3} stopColor="rgb(20,16,12)" stopOpacity={0} />
          <stop offset={lit ? 0.7 : 0.62} stopColor="rgb(20,16,12)" stopOpacity={0} />
          <stop offset={1} stopColor="rgb(20,16,12)" stopOpacity={lit ? 0.13 : 0.21} />
        </linearGradient>
        <path d={d} fill={`url(#${id}c)`} />
      </>
    );
  }
  return (
    <g opacity={opacity}>
      <defs>
        <linearGradient
          id={`${id}w`}
          gradientUnits="userSpaceOnUse"
          x1={cx + lx * r}
          y1={cy + ly * r}
          x2={cx - lx * r}
          y2={cy - ly * r}
        >
          <stop offset={0} stopColor={color ?? grey(v + grad * 0.55)} />
          <stop offset={0.55} stopColor={color ?? grey(v)} />
          <stop offset={1} stopColor={color ?? grey(v - grad * 0.6)} />
        </linearGradient>
        <linearGradient
          id={`${id}h`}
          gradientUnits="userSpaceOnUse"
          x1={cx + lx * r}
          y1={cy + ly * r}
          x2={cx - lx * r}
          y2={cy - ly * r}
        >
          <stop offset={0} stopColor={SF.ink} stopOpacity={side ? 0 : Math.min(1, hs)} />
          <stop offset={0.35} stopColor={SF.ink} stopOpacity={side ? 0 : Math.min(1, hs)} />
          <stop offset={1} stopColor={SF.ink} stopOpacity={Math.min(1, side ? hs * 1.2 : hs)} />
        </linearGradient>
        <clipPath id={`${id}k`}>
          <path d={d} />
        </clipPath>
        {shade > 0.3 ? (
          <clipPath id={`${id}s`}>
            <path d={big + pathD(shift(pts, lx * shade, ly * shade))} clipRule="evenodd" />
          </clipPath>
        ) : null}
      </defs>
      <path d={d} fill={`url(#${id}w)`} />
      {cylEl}
      {shade > 0.3 ? (
        <g clipPath={`url(#${id}k)`}>
          <path
            d={big + pathD(shift(pts, lx * shade, ly * shade))}
            fillRule="evenodd"
            fill="rgb(22,18,14)"
            fillOpacity={v > 0.7 ? 0.16 : 0.26}
          />
          {color ? null : (
            <g clipPath={`url(#${id}s)`}>
              <path
                d={hatchD(pts, -Math.PI / 4, 5, seed + 1)}
                stroke={SF.ink}
                strokeOpacity={v < 0.5 ? 0.5 : 0.32}
                strokeWidth={0.9}
              />
            </g>
          )}
        </g>
      ) : null}
      {hs > 0.02 ? (
        <g clipPath={`url(#${id}k)`}>
          <path d={hatchD(pts, -Math.PI / 4, g, seed)} stroke={`url(#${id}h)`} strokeWidth={1.3} strokeLinecap="round" />
          {cr > 0.02 ? (
            <path
              d={hatchD(pts, -Math.PI / 4 + Math.PI / 2.3, g, seed, 9)}
              stroke={`url(#${id}h)`}
              strokeOpacity={cr}
              strokeWidth={1.2}
              strokeLinecap="round"
            />
          ) : null}
        </g>
      ) : null}
      {line > 0 ? (
        <path d={inkD(pts, { w: line, closed: true, light: 0.6, seed, dry }, boil)} fill={SF.ink} fillRule="evenodd" />
      ) : null}
    </g>
  );
};

export type InkStrokeProps = {
  pts: Pt[];
  w?: number;
  taper?: number;
  seed?: number;
  dry?: number;
  opacity?: number;
  color?: string;
};

/** 开放的墨线（衣褶、细节、地平线、动作线） */
export const InkStroke: React.FC<InkStrokeProps> = ({ pts, w = 1.6, taper = 0.3, seed = 5, dry, opacity = 1, color }) => {
  const boil = useBoil();
  return (
    <path
      d={inkD(pts, { w, closed: false, taper, light: 0, seed, dry }, boil)}
      fill={color ?? SF.ink}
      opacity={opacity}
    />
  );
};

export type FilmSceneProps = {
  /** 底色灰值（默认 0.93，纸白） */
  bg?: number;
  /** 淡彩纸面斑驳 0～1（默认 0.08） */
  mottle?: number;
  children?: React.ReactNode;
};

/** 胶片坐标（1440×1080）的 SVG 画布，放在 SilentFilm 里面。所有 InkForm / 人物 / 布景都画在它里面 */
export const FilmScene: React.FC<FilmSceneProps> = ({ bg = 0.93, mottle = 0.08, children }) => {
  const id = sid(useId());
  return (
    <svg
      viewBox={`0 0 ${FILM.W} ${FILM.H}`}
      width="100%"
      height="100%"
      style={{ position: "absolute", left: 0, top: 0 }}
    >
      <defs>
        <filter id={`${id}m`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves={3} seed={7} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <rect x={0} y={0} width={FILM.W} height={FILM.H} fill={grey(bg)} />
      {children}
      {mottle > 0 ? (
        <rect
          x={0}
          y={0}
          width={FILM.W}
          height={FILM.H}
          filter={`url(#${id}m)`}
          opacity={mottle}
          style={{ mixBlendMode: "overlay" }}
        />
      ) : null}
    </svg>
  );
};

export type CameraProps = {
  /** 画面中心对准的胶片坐标 */
  x?: number;
  y?: number;
  /** 缩放（1 = 不推） */
  zoom?: number;
  children?: React.ReactNode;
};

/** 镜头：放在 FilmScene 里包住要推拉、平移的内容。zoom 1 → 2 是"有动机的慢推" */
export const Camera: React.FC<CameraProps> = ({ x = FILM.W / 2, y = FILM.H / 2, zoom = 1, children }) => (
  <g transform={`translate(${FILM.W / 2} ${FILM.H / 2}) scale(${zoom}) translate(${-x} ${-y})`}>{children}</g>
);

/** 视差层：跟拍时背景按 0.8、前景按 1.35 的倍数卷动。pan 是镜头已经走过的胶片像素 */
export const Parallax: React.FC<{ pan: number; speed: number; children?: React.ReactNode }> = ({ pan, speed, children }) => (
  <g transform={`translate(${-pan * speed} 0)`}>{children}</g>
);
