// 丝印旅行海报 · 舞台（SVG + 相机）、屏幕空间转场、墙面、字幕
import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { Ink, InkText, SilkDefs, textWidth, useUid } from "./Ink";
import { PathB } from "./paths";
import { Box } from "./paths";
import { EASE, seg } from "./motion";
import { FONT, PAPER, WALL, hash, lerp, mix } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

/** 相机：看向世界坐标 (x,y)，z = 每单位多少像素（以画面短边 1080 为基准），rot 弧度（滚转） */
export type Cam = { x: number; y: number; z: number; rot?: number };
export const lerpCam = (a: Cam, b: Cam, t: number): Cam => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), rot: lerp(a.rot || 0, b.rot || 0, t) });
/** 对数插值缩放（拉远到墙面时用，速度感均匀） */
export const logCam = (a: Cam, b: Cam, t: number): Cam => ({ ...lerpCam(a, b, t), z: Math.exp(lerp(Math.log(a.z), Math.log(b.z), t)) });
/** 让世界里的一个框正好放进画面（margin 是四周留白比例） */
export function fitCam(box: Box, W: number, H: number, margin = 0.05): Cam {
  const u = Math.min(W, H) / 1080, [x, y, w, h] = box;
  const z = Math.min((W * (1 - 2 * margin)) / w, (H * (1 - 2 * margin)) / h) / u;
  return { x: x + w / 2, y: y + h / 2, z };
}
/** 按关键帧走相机：keys = [[秒, Cam], …]，段间用 ease（默认 easeInOutCubic） */
export function camTrack(t: number, keys: [number, Cam][], ease = EASE.inOut): Cam {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return lerpCam(keys[i - 1][1], keys[i][1], ease(seg(t, keys[i - 1][0], keys[i][0])));
  return keys[keys.length - 1][1];
}

export type SilkStageProps = {
  cam: Cam;
  /** 世界坐标里的内容（台面、纸、网版、刮板……） */
  children: React.ReactNode;
  /** 屏幕坐标（像素）里的内容：树影转场、字幕 */
  overlay?: React.ReactNode;
  bg?: string;
};
/** 一镜的画布：一个铺满画面的 SVG，带纹理贴图和相机。横竖屏都按短边 1080 换算 */
export const SilkStage: React.FC<SilkStageProps> = ({ cam, children, overlay, bg = "#6B4E36" }) => {
  const { width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H) / 1080;
  return (
    <AbsoluteFill style={{ backgroundColor: bg, fontFamily: FONT }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
        <SilkDefs />
        <g transform={`translate(${W / 2} ${H / 2}) rotate(${((cam.rot || 0) * 180) / Math.PI}) scale(${cam.z * u}) translate(${-cam.x} ${-cam.y})`}>{children}</g>
        {overlay}
      </svg>
    </AbsoluteFill>
  );
};

/** 穿过近景剪影的转场（屏幕空间）：一块参差的树影从右扫到左，正中盖满画面约 1 帧，就在这一帧换下一张。t0 是换张的时刻，扫过共 0.6 s */
export const TreeWipe: React.FC<{ t: number; t0: number; color: string; dur?: number }> = ({ t, t0, color, dur = 0.6 }) => {
  const { width: W, height: H } = useVideoConfig();
  const u = seg(t, t0 - dur / 2, t0 + dur / 2);
  if (u <= 0 || u >= 1) return null;
  const w = W * 1.25, cx = lerp(W + w / 2 + 120, -w / 2 - 120, EASE.ss(u)), x = cx - w / 2, p = new PathB().moveTo(x, -20);
  for (let y = -20; y <= H + 20; y += 40) p.lineTo(x - 50 - 70 * hash(y * 0.37), y);
  for (let y = H + 20; y >= -20; y -= 40) p.lineTo(x + w + 60 + 80 * hash(y * 0.61 + 3), y);
  return <path d={p.close().d} fill={color} />;
};
/** 换张时刻：t 是否已经过了树影转场的正中 */
export const pastWipe = (t: number, t0: number) => t >= t0;

/** 墙面布局（世界坐标 = 一块 W×H 的墙，相机 {x:W/2,y:H/2,z:1} 正好看全）：横幅居中在上，n 张海报一排 */
export function wallLayout(n: number, W = 1920, H = 1080, bannerAspect = 1800 / 440) {
  const gap = 54, maxW = W * 0.885, portrait = H > W;
  const bw = Math.min(1150, W * (portrait ? 0.86 : 0.62)), bh = bw / bannerAspect;
  const cols = portrait && n > 2 ? 2 : n, rows = Math.ceil(n / cols);
  const s = Math.min((maxW - (cols - 1) * gap) / cols / 1000, (H - 44 - bh - 26 - (rows - 1) * gap) / rows / 1500, 0.62);
  const pw = 1000 * s, ph = 1500 * s, total = cols * pw + (cols - 1) * gap;
  const top = Math.max(14, (H - 30 - (bh + 26 + rows * ph + (rows - 1) * gap)) / 2), x0 = (W - total) / 2;
  return { s, pw, ph, bs: bw / 1800, bw, bh, banner: [(W - bw) / 2, top] as [number, number], posters: Array.from({ length: n }, (_, i) => [x0 + (i % cols) * (pw + gap), top + bh + 26 + Math.floor(i / cols) * (ph + gap)] as [number, number]) };
}
/** 游客中心的木墙：竖向木板 + 底部挂镜线。children 放横幅和海报（用 wallLayout 的位置） */
export const WallBoard: React.FC<{ W?: number; H?: number; children?: React.ReactNode; colors?: typeof WALL }> = ({ W = 1920, H = 1080, children, colors = WALL }) => {
  const xs: number[] = []; for (let x = -1200; x < W + 1200; x += 96) xs.push(x);
  return (
    <g>
      <rect x={-2000} y={-2000} width={W + 4000} height={H + 4000} fill={colors.board} />
      {xs.map((x) => <rect key={x} x={x} y={-2000} width={5} height={H + 4000} fill={colors.groove} />)}
      {xs.map((x) => <rect key={`l${x}`} x={x + 5} y={-2000} width={3} height={H + 4000} fill={mix(colors.board, "#ffffff", 0.07)} />)}
      <rect x={-2000} y={H - 44} width={W + 4000} height={18} fill={colors.rail} />
      <rect x={-2000} y={H - 26} width={W + 4000} height={2000} fill={colors.groove} />
      {children}
    </g>
  );
};
/** 挂在墙上的一张纸：影子 + 缩放 + 两颗图钉。children 用纸自己的单位画（海报 1000×1500、横幅 1800×440） */
export const Hung: React.FC<{ x: number; y: number; s: number; w: number; h: number; pins?: boolean; children: React.ReactNode }> = ({ x, y, s, w, h, pins = true, children }) => (
  <g>
    <rect x={x + 12} y={y + 14} width={w * s} height={h * s} fill="#1a120c" opacity={0.35} />
    <g transform={`translate(${x} ${y}) scale(${s})`}>{children}</g>
    {pins && [18, w * s - 18].map((dx) => <circle key={dx} cx={x + dx} cy={y + 16} r={5} fill="#C9C2B2" />)}
  </g>
);

export type Caption = { text: string; from: number; to: number };
/** 字幕：一条常驻的印刷色带（近景墨），每句字用 0.18 s 的一刮印上去；只换字，色带不动。放在 SilkStage 的 overlay 里 */
export const PrintCaptions: React.FC<{ t: number; captions: Caption[]; band?: string; ink?: string; paper?: string }> = ({ t, captions, band = "#1C2A33", ink = "#F7C66B", paper = PAPER }) => {
  const { width: W, height: H } = useVideoConfig();
  const portrait = H > W, u = Math.min(W, H) / 1080;
  const bh = 74 * u, bw = Math.min(W * (portrait ? 0.9 : 0.72), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity), x = safeCenterX(W) - bw / 2;
  // Above a short-video app's bottom UI when a safe zone is set
  const y = H - Math.max(H * (portrait ? 0.14 : 0.06), SAFE.bottom ? SAFE.bottom + 24 * u : 0) - bh;
  const cur = captions.find((c) => t >= c.from && t < c.to);
  const size = 34 * u;
  const p = cur ? seg(t, cur.from, cur.from + 0.18) : 0;
  const fit = cur ? Math.min(size, (size * (bw - 60 * u)) / Math.max(1, textWidth(cur.text, size, 700, 0.12, 1))) : size;
  const front = x + p * (bw + 40 * u);
  return (
    <g>
      <rect x={x + 6 * u} y={y + 8 * u} width={bw} height={bh} fill="#000" opacity={0.25} />
      <rect x={x - 6 * u} y={y - 6 * u} width={bw + 12 * u} height={bh + 12 * u} fill={paper} />
      <Ink d={new PathB().rect(x, y, bw, bh).d} color={band} sheen={1} lw={1.6 * u} />
      {cur && (
        <InkText text={cur.text} x={x + bw / 2} y={y + bh / 2 + fit * 0.36} size={fit} weight={700} tracking={0.12} condense={1} anchor="middle" color={ink}
          clip={p < 1 ? new PathB().rect(-10, 0, front + 10, H).d : null} reg={[1 * u, 0.6 * u]} />
      )}
    </g>
  );
};

/** 竖屏适配：返回 cap(z, worldW)，把缩放压到 worldW 宽的东西能完整放进画面宽度（左右各留 margin）。横屏下大多不起作用 */
export function useCapZ(margin = 0.03) {
  const { width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H) / 1080;
  return (z: number, worldW: number) => Math.min(z, (W * (1 - 2 * margin)) / (u * worldW));
}

/** 墙面光泽：一道很淡（10%）的斜向反光在 [t0,t1] 内从左扫到右，只落在纸面（rects，世界坐标）上 */
export const WallGlint: React.FC<{ t: number; t0: number; t1: number; rects: Box[]; W?: number; H?: number }> = ({ t, t0, t1, rects, W = 1920, H = 1080 }) => {
  const cid = useUid("wg"), gid = useUid("wgg");
  const g = seg(t, t0, t1);
  if (g <= 0 || g >= 1) return null;
  const gx = lerp(-300, W + 300, EASE.ss(g));
  return (
    <g clipPath={`url(#${cid})`}>
      <defs>
        <clipPath id={cid}>{rects.map((r, i) => <rect key={i} x={r[0]} y={r[1]} width={r[2]} height={r[3]} />)}</clipPath>
        <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1={gx - 220} y1={0} x2={gx + 220} y2={0}>
          <stop offset="0" stopColor="rgb(255,248,230)" stopOpacity={0} />
          <stop offset="0.5" stopColor="rgb(255,248,230)" stopOpacity={0.1} />
          <stop offset="1" stopColor="rgb(255,248,230)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <rect x={-400} y={0} width={W + 800} height={H} fill={`url(#${gid})`} transform="matrix(1 0 -0.35 1 190 0)" />
    </g>
  );
};
