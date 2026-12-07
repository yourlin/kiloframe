// 实物道具：悬空的马克笔（没有手）、毡面板擦、地图钉磁铁、圆磁铁。全部画在屏幕坐标里，带柔和投影。
import React from "react";
import { INK } from "./theme";
import { clamp, lerp, smoothstep } from "./rand";
import { Eraser } from "./timeline";
import { PenPose, Pen } from "./timeline";
import { Pt } from "./stroke";

/** 道具拿到的视图信息：t 秒、屏幕换算、像素缩放（世界 1 单位 = px 像素） */
export type BoardView = { t: number; W: number; H: number; px: number; s: (x: number, y: number) => Pt };

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const shade = (h: string, k: number) => {
  const [r, g, b] = rgb(h);
  return `rgb(${Math.min(255, r * k) | 0},${Math.min(255, g * k) | 0},${Math.min(255, b * k) | 0})`;
};

/** 马克笔：白色笔杆、笔色的色环和笔帽、毡头。笔尖在 pose 处，抬起时投影往右下滑并变虚 */
export const Marker: React.FC<{ pen: Pen; pose: PenPose | null; v: BoardView }> = ({ pen, pose, v }) => {
  if (!pose) return null;
  const [sx, sy] = v.s(pose.x, pose.y);
  const z = Math.min(v.px, 1.25 * (Math.min(v.W, v.H) / 1080));
  const L = pen.len * z;
  const lift = pose.lift;
  const wob = Math.sin(v.t * 5.3 + pen.id.length) * 0.02;
  const ang = -0.95 + wob - lift * 0.06;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const up = lift * 26 * z;
  const sc = L / 430;
  const id = `mk-${pen.id}`;
  const blur = (6 + lift * 10) * z;
  return (
    <g>
      <defs>
        <filter id={`${id}-sh`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={blur / sc / 2} />
        </filter>
        <linearGradient id={`${id}-col`} x1="0" y1="-22" x2="0" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#dfe2e6" />
          <stop offset="0.35" stopColor="#ffffff" />
          <stop offset="1" stopColor="#8b9099" />
        </linearGradient>
        <linearGradient id={`${id}-bar`} x1="0" y1="-26" x2="0" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e6e8eb" />
          <stop offset="0.3" stopColor="#ffffff" />
          <stop offset="0.62" stopColor="#e9ebee" />
          <stop offset="1" stopColor="#9ea3ab" />
        </linearGradient>
        <linearGradient id={`${id}-band`} x1="0" y1="-26" x2="0" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={shade(pen.color, 0.8)} />
          <stop offset="0.3" stopColor={shade(pen.color, 1.25)} />
          <stop offset="1" stopColor={shade(pen.color, 0.55)} />
        </linearGradient>
      </defs>
      {/* 投影：笔身的投影，抬得越高越往右下、越虚越淡 */}
      <g transform={`translate(${sx + up * 0.9 + 6 * z} ${sy + up * 1.2 + 8 * z}) matrix(${ca * 1.06} ${sa * 0.85 + 0.22} ${-sa} ${ca} 0 0) scale(${sc})`}>
        <rect x={4} y={-430 * 0.06} width={430} height={430 * 0.12} rx={430 * 0.05} fill="rgb(40,40,50)" opacity={0.26 - lift * 0.08} filter={`url(#${id}-sh)`} />
      </g>
      <g transform={`translate(${sx - up * 0.15} ${sy - up}) rotate(${(ang * 180) / Math.PI}) scale(${sc})`}>
        <path d="M-2,-5 Q-8,0 -2,5 L20,9 L20,-9 Z" fill={pen.color} />
        <path d="M20,-10 L50,-24 L50,24 L20,10 Z" fill={`url(#${id}-col)`} />
        <rect x={48} y={-26} width={300} height={52} rx={6} fill={`url(#${id}-bar)`} />
        <rect x={150} y={-26} width={110} height={52} fill={`url(#${id}-band)`} />
        <rect x={166} y={-6} width={78} height={5} fill="rgba(255,255,255,.75)" />
        <rect x={166} y={4} width={50} height={3} fill="rgba(255,255,255,.75)" />
        <rect x={338} y={-29} width={92} height={58} rx={12} fill={`url(#${id}-band)`} />
        <rect x={338} y={-29} width={6} height={58} fill="rgba(0,0,0,.18)" />
        <rect x={350} y={-22} width={70} height={6} fill="rgba(255,255,255,.35)" />
      </g>
    </g>
  );
};

/** 板擦：前后各 0.45 秒从右下飞进飞出，擦的时候沿路径匀速走、轻轻抖 */
export const EraserProp: React.FC<{ e: Eraser; v: BoardView; label?: string }> = ({ e, v, label = INK.orange }) => {
  const t = v.t;
  if (t < e.t0 - 0.45 || t > e.t1 + 0.45) return null;
  let x: number, y: number, lift = 0;
  const P0 = e.path.start, P1 = e.path.end;
  if (t < e.t0) {
    const u = (t - e.t0 + 0.45) / 0.45;
    x = P0[0] + 500 * (1 - u);
    y = P0[1] + 700 * (1 - u) ** 2;
    lift = 1 - u;
  } else if (t > e.t1) {
    const u = (t - e.t1) / 0.45;
    x = P1[0] + 500 * u;
    y = P1[1] + 700 * u * u;
    lift = u;
  } else [x, y] = e.path.at((e.path.len * (t - e.t0)) / (e.t1 - e.t0));
  const [sx, sy] = v.s(x, y);
  const z = v.px, w = e.width * 1.9 * z, h = e.width * z, up = lift * 30 * z;
  const id = `er-${e.id}`;
  return (
    <g>
      <defs>
        <filter id={`${id}-sh`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={(8 + lift * 12) * z * 0.5} />
        </filter>
        <linearGradient id={`${id}-g`} x1="0" y1={-h / 2} x2="0" y2={h / 2} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4a4f58" />
          <stop offset="0.5" stopColor="#2e3239" />
          <stop offset="1" stopColor="#1d2025" />
        </linearGradient>
      </defs>
      <rect x={sx - w / 2 + 10 * z + up} y={sy - h / 2 + 16 * z + up} width={w} height={h} rx={14 * z} fill="rgb(40,40,50)" opacity={0.3 - lift * 0.1} filter={`url(#${id}-sh)`} />
      <g transform={`translate(${sx} ${sy - up}) rotate(${((-0.08 + Math.sin(t * 17) * 0.02) * 180) / Math.PI})`}>
        <rect x={-w / 2} y={-h / 2 + h * 0.72} width={w} height={h * 0.3} rx={8 * z} fill="#c9c4ba" />
        <rect x={-w / 2} y={-h / 2} width={w} height={h * 0.78} rx={14 * z} fill={`url(#${id}-g)`} />
        <rect x={-w / 2 + 12 * z} y={-h / 2 + 8 * z} width={w - 24 * z} height={h * 0.16} rx={8 * z} fill="rgba(255,255,255,.18)" />
        <rect x={-w * 0.18} y={-h * 0.12} width={w * 0.36} height={h * 0.2} fill={label} opacity={0.9} />
      </g>
    </g>
  );
};

/** 磁铁在某一刻的状态：位置（世界坐标）、抬起 0..1、倾斜（弧度）、沉下去的程度 0..1 */
export type MagnetState = { x: number; y: number; lift: number; rot: number; sink: number; visible: boolean };
/** 关键帧：[秒, x, y, lift?, rot?]。键之间按 smoothstep 走；滑动时自动带一点抬起 */
export type MagnetKey = [number, number, number, number?, number?];

export function magnetAt(keys: MagnetKey[], t: number): MagnetState {
  const K = keys;
  const mk = (k: MagnetKey, lift?: number): MagnetState => ({ x: k[1], y: k[2], lift: lift ?? k[3] ?? 0, rot: k[4] ?? 0, sink: 0, visible: true });
  if (t <= K[0][0]) return mk(K[0]);
  if (t >= K[K.length - 1][0]) return mk(K[K.length - 1]);
  let i = 0;
  while (t > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1];
  const u = smoothstep((t - a[0]) / (b[0] - a[0]));
  const moved = Math.hypot(b[1] - a[1], b[2] - a[2]) > 1;
  const lift = lerp(a[3] ?? 0, b[3] ?? 0, u) + (moved ? Math.sin(Math.PI * u) * 0.25 : 0);
  return { x: lerp(a[1], b[1], u), y: lerp(a[2], b[2], u), lift: clamp(lift), rot: lerp(a[4] ?? 0, b[4] ?? 0, u), sink: 0, visible: true };
}
/** 落下：t0 秒前 0.3 秒从抬起 1 落到 0（大投影缩小） */
export const dropKeys = (t0: number, x: number, y: number): MagnetKey[] => [
  [t0 - 0.3, x, y, 1],
  [t0, x, y, 0],
];
/** 下沉：从 t0 起 dur 秒倾斜 0.5 弧度、往下 40 单位、淡出 */
export function sinkAt(t: number, t0: number, dur = 0.8) {
  const u = smoothstep((t - t0) / dur);
  return { rot: 0.5 * u, dy: 40 * u, fade: 1 - u };
}

/** 地图钉磁铁：亮面渐变、白点、高光、软投影。x, y 是钉尖（世界坐标），size 默认 150 单位 */
export const PinMagnet: React.FC<{ v: BoardView; x: number; y: number; lift?: number; rot?: number; size?: number; color?: string; opacity?: number; id?: string }> = ({
  v, x, y, lift = 0, rot = 0, size = 150, color = INK.orange, opacity = 1, id = "pin",
}) => {
  const [sx, sy] = v.s(x, y);
  const s = (size * v.px) / 150, up = lift * 40;
  const shape = "M0,0 C-18,-40 -58,-70 -58,-112 A58,58 0 0,1 58,-112 C58,-70 18,-40 0,0 Z";
  return (
    <g opacity={opacity}>
      <defs>
        <filter id={`${id}-sh`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation={(7 + lift * 14) * 0.5} />
        </filter>
        <radialGradient id={`${id}-g`} cx="0" cy="-100" r="110" fx="-22" fy="-132" gradientUnits="userSpaceOnUse">
          <stop offset="0.07" stopColor="#f6a98c" />
          <stop offset="0.45" stopColor={color} />
          <stop offset="1" stopColor={shade(color, 0.62)} />
        </radialGradient>
      </defs>
      <g transform={`translate(${sx + (8 + up * 0.8) * s} ${sy + (12 + up) * s}) scale(${s})`}>
        <path d={shape} fill="rgb(60,30,20)" opacity={0.36 - lift * 0.15} filter={`url(#${id}-sh)`} />
      </g>
      <g transform={`translate(${sx} ${sy - up * s}) scale(${s * (1 + lift * 0.08)}) rotate(${(rot * 180) / Math.PI})`}>
        <path d={shape} fill={`url(#${id}-g)`} />
        <circle cx={0} cy={-112} r={22} fill="#fff8f2" />
        <ellipse cx={-24} cy={-140} rx={16} ry={8} transform="rotate(-34 -24 -140)" fill="rgba(255,255,255,.55)" />
      </g>
    </g>
  );
};

/** 圆磁铁（推断补充：旧版只有地图钉；圆的用来当棋子、小车、细胞这类"会动的主角"），x, y 是圆心 */
export const DiscMagnet: React.FC<{ v: BoardView; x: number; y: number; lift?: number; r?: number; color?: string; opacity?: number; id?: string }> = ({
  v, x, y, lift = 0, r = 46, color = INK.orange, opacity = 1, id = "disc",
}) => {
  const [sx, sy] = v.s(x, y);
  const k = v.px, R = r * k * (1 + lift * 0.08), up = lift * 40 * k;
  return (
    <g opacity={opacity}>
      <defs>
        <filter id={`${id}-sh`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation={(7 + lift * 14) * k * 0.5} />
        </filter>
        <radialGradient id={`${id}-g`} cx="0.5" cy="0.5" r="0.6" fx="0.32" fy="0.28">
          <stop offset="0" stopColor={shade(color, 1.35)} />
          <stop offset="0.5" stopColor={color} />
          <stop offset="1" stopColor={shade(color, 0.62)} />
        </radialGradient>
      </defs>
      <circle cx={sx + (8 * k + up * 0.8)} cy={sy + (12 * k + up)} r={R} fill="rgb(60,30,20)" opacity={0.34 - lift * 0.15} filter={`url(#${id}-sh)`} />
      <circle cx={sx} cy={sy - up} r={R} fill={`url(#${id}-g)`} />
      <ellipse cx={sx - R * 0.35} cy={sy - up - R * 0.45} rx={R * 0.32} ry={R * 0.15} transform={`rotate(-30 ${sx - R * 0.35} ${sy - up - R * 0.45})`} fill="rgba(255,255,255,.55)" />
    </g>
  );
};

