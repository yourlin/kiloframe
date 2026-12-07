// 白板本体：墙、白板渐变和划痕、旧痕、墨水层（正片叠底 + 干笔纹理 + 板擦）、窗光反光带、道具（磁铁、板擦、马克笔）。
import React from "react";
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { BOARD, FONT, INK } from "./theme";
import { BoardSpec } from "./board";
import { CamState, camTransform, toScreen, toWorld, viewScale } from "./camera";
import { clamp } from "./rand";
import { Stroke, centerPath, ribbonPath } from "./stroke";
import { penPose } from "./timeline";
import { BoardView, EraserProp, Marker } from "./props";

export type WhiteBoardProps = {
  board: BoardSpec;
  /** 磁铁等世界里的实物（画在墨水上面、马克笔下面） */
  objects?: (v: BoardView) => React.ReactNode;
  /** 屏幕上的叠加层（画在最上面，比如字幕以外的说明） */
  overlay?: (v: BoardView) => React.ReactNode;
  /** 时间偏移（秒）：这一镜从整块白板时间表的第几秒开始（多镜共用一块白板时用） */
  offset?: number;
  /** 不画马克笔（比如纯展示的定格） */
  hidePens?: boolean;
  /** 板擦标签色 */
  eraserLabel?: string;
};

const FULL = new WeakMap<Stroke, string>();
const fullPath = (s: Stroke, k = 1) => {
  let d = FULL.get(s);
  if (!d) {
    d = ribbonPath(s, s.len, k);
    FULL.set(s, d);
  }
  return d;
};

/** 白板的铝框、笔槽和墙上的投影（只在镜头缩到 0.5 以下时画） */
const Frame: React.FC<{ W: number; H: number; c: CamState }> = ({ W, H, c }) => {
  const f = 70;
  return (
    <g>
      <defs>
        <filter id="wb-wallsh" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation={Math.max(2, 60 * c.z) / c.z / 2} />
        </filter>
        <linearGradient id="wb-frame" x1="0" y1={-f} x2="0" y2={H + f} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e9ebee" />
          <stop offset="0.5" stopColor="#b9bec6" />
          <stop offset="1" stopColor="#8f949c" />
        </linearGradient>
        <linearGradient id="wb-tray" x1="0" y1={H + f - 10} x2="0" y2={H + f + 110} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#d7dadf" />
          <stop offset="1" stopColor="#8e939b" />
        </linearGradient>
      </defs>
      <rect x={40} y={90} width={W + 60} height={H + 140} fill="rgba(60,50,40,.18)" filter="url(#wb-wallsh)" />
      <rect x={-f} y={-f} width={W + 2 * f} height={H + 2 * f} rx={30} fill="url(#wb-frame)" />
      <rect x={-4} y={-4} width={W + 8} height={H + 8} fill="#7d828a" />
      <rect x={W * 0.08} y={H + f - 20} width={W * 0.84} height={130} rx={18} fill="url(#wb-tray)" />
    </g>
  );
};

/** 一个中文字：思源黑体，带一点描边让笔画像马克笔一样圆钝 */
const CjkGlyph: React.FC<{ s: Stroke; color: string }> = ({ s, color }) => {
  const g = s.cjk!;
  return (
    <text
      x={g.x}
      y={g.y}
      fontFamily={FONT.cjk}
      fontWeight={g.weight}
      fontSize={g.size}
      textAnchor="middle"
      fill={color}
      stroke={color}
      strokeWidth={g.size * 0.065}
      strokeLinejoin="round"
      strokeLinecap="round"
      filter="url(#wb-wobble)"
      transform={`rotate(${(g.rot * 180) / Math.PI} ${g.x} ${g.y - g.size * 0.35})`}
    >
      {g.ch}
    </text>
  );
};

export const WhiteBoard: React.FC<WhiteBoardProps> = ({ board, objects, overlay, offset = 0, hidePens, eraserLabel }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps + offset;
  const c = board.cam.at(t);
  const vs = viewScale(W, H);
  const px = c.z * vs;
  const v: BoardView = { t, W, H, px, s: (x, y) => toScreen(c, x, y, W, H) };
  const tf = camTransform(c, W, H);
  const BW = board.W, BH = board.H;
  // 可见范围（世界坐标），只画看得到的笔画
  const half = (Math.hypot(W, H) / 2 / px) * 1.05;
  const vx0 = c.x - half, vx1 = c.x + half, vy0 = c.y - half, vy1 = c.y + half;
  const visible = (s: Stroke) => !(s.box[2] < vx0 || s.box[0] > vx1 || s.box[3] < vy0 || s.box[1] > vy1);
  const tl = board.tl;
  const E = tl.erasers;
  const nEp = E.length + 1;
  // 按"画它时已经有几次擦除"分组：只有之后的擦除能擦到它
  const groups: React.ReactNode[][] = Array.from({ length: nEp }, () => []);
  const clips = new Map<string, [number, number, number, number, number]>();
  // 中文字：同一个字的三行扫笔合在一起
  const cjkDone = new Set<Stroke["cjk"]>();
  const cjkMasks: { key: string; d: string[]; w: number }[] = [];
  let ci = 0;
  for (const s of tl.strokes) {
    if (s.t0 >= t) continue;
    if (!visible(s)) continue;
    const L = s.prog(t) * s.len;
    const color = s.color ?? INK.black;
    let clipId: string | undefined;
    if (s.clip) {
      clipId = `wb-clip-${s.clip.join("-").replace(/\./g, "_")}`;
      clips.set(clipId, s.clip);
    }
    const ep = Math.min(s.epoch, nEp - 1);
    if (s.kind === "cjk" && s.cjk) {
      if (cjkDone.has(s.cjk)) continue;
      cjkDone.add(s.cjk);
      // 找到这个字的所有扫笔
      const rows = tl.strokes.filter((q) => q.cjk === s.cjk);
      const finished = rows.every((q) => t >= q.t1);
      if (finished) {
        groups[ep].push(
          <g key={`c${ci++}`} opacity={s.alpha} clipPath={clipId ? `url(#${clipId})` : undefined}>
            <CjkGlyph s={s} color={color} />
          </g>,
        );
      } else {
        const key = `wb-cjk-${ci++}`;
        cjkMasks.push({ key, d: rows.filter((q) => t > q.t0).map((q) => centerPath(q, q.prog(t) * q.len)), w: s.w });
        groups[ep].push(
          <g key={key} opacity={s.alpha} mask={`url(#${key})`} clipPath={clipId ? `url(#${clipId})` : undefined}>
            <CjkGlyph s={s} color={color} />
          </g>,
        );
      }
      continue;
    }
    const d = L >= s.len ? fullPath(s) : ribbonPath(s, L);
    if (!d) continue;
    const pool = s.len > 30 && s.kind !== "hatch" ? s.at(s.w * 0.5) : null;
    groups[ep].push(
      <g key={`s${ci++}`} fill={color} clipPath={clipId ? `url(#${clipId})` : undefined}>
        <path d={d} opacity={s.alpha} />
        {pool ? <circle cx={pool[0]} cy={pool[1]} r={s.w * 0.33} opacity={0.3} /> : null}
      </g>,
    );
  }
  // 板擦遮罩：第 k 组受第 k 次及以后的擦除影响
  const eraserPaths = E.map((e) => {
    if (t <= e.t0) return null;
    const L = e.path.len * clamp((t - e.t0) / (e.t1 - e.t0));
    return { d: centerPath(e.path, L), w: e.width, a: e.strength, id: e.id };
  });
  const dryAlpha = clamp((c.z - 0.3) * 2) * 0.9;
  // 窗光反光带：比白板慢，以 0.35 倍的速度跟着镜头漂
  const sx = (-c.x * c.z * 0.35 + 900) * vs;
  const big = { x: -1e5, y: -1e5, width: 2e5, height: 2e5 };
  return (
    <AbsoluteFill style={{ backgroundColor: BOARD.wall }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
        <defs>
          {/* 中文字的手抖：低频扭曲，让黑体的直边带一点马克笔的晃动 */}
          <filter id="wb-wobble" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves={2} seed={3} />
            <feDisplacementMap in="SourceGraphic" scale={4.5} xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <linearGradient id="wb-surface" x1="0" y1="0" x2={BW * 0.3} y2={BH} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={BOARD.top} />
            <stop offset="1" stopColor={BOARD.bottom} />
          </linearGradient>
          <pattern id="wb-scuff" width={1024} height={1024} patternUnits="userSpaceOnUse" patternTransform="scale(1.6)">
            <image href={staticFile("whiteboard/board-scuff.png")} width={1024} height={1024} />
          </pattern>
          <pattern id="wb-dry" width={512} height={512} patternUnits="userSpaceOnUse" patternTransform="scale(0.9)">
            <image href={staticFile("whiteboard/dry-speckle.png")} width={512} height={512} />
          </pattern>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <mask id="wb-drymask" maskUnits="userSpaceOnUse" {...big}>
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            <rect {...big} fill="#fff" />
            <rect x={vx0} y={vy0} width={vx1 - vx0} height={vy1 - vy0} fill="url(#wb-dry)" opacity={dryAlpha} />
          </mask>
          {Array.from({ length: nEp }, (_, k) => (
            // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
            <mask key={k} id={`wb-er-${k}`} maskUnits="userSpaceOnUse" {...big}>
              {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
              <rect {...big} fill="#fff" />
              {eraserPaths.map((p) =>
                p && p.id >= k ? (
                  <path key={p.id} d={p.d} fill="none" stroke="#000" strokeOpacity={p.a} strokeWidth={p.w} strokeLinecap="round" strokeLinejoin="round" />
                ) : null,
              )}
            </mask>
          ))}
          {cjkMasks.map((m) => (
            // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
            <mask key={m.key} id={m.key} maskUnits="userSpaceOnUse" {...big}>
              {m.d.map((d, i) => (
                <path key={i} d={d} fill="none" stroke="#fff" strokeWidth={m.w} strokeLinecap="round" />
              ))}
            </mask>
          ))}
          {[...clips.entries()].map(([id, [x, y, w, h, r]]) => (
            <clipPath key={id} id={id} clipPathUnits="userSpaceOnUse">
              <rect x={x} y={y} width={w} height={h} rx={r} />
            </clipPath>
          ))}
          <clipPath id="wb-boardclip" clipPathUnits="userSpaceOnUse">
            <rect x={0} y={0} width={BW} height={BH} transform={tf} />
          </clipPath>
          <linearGradient id="wb-sheen" x1={sx - 700 * vs} y1={0} x2={sx + 700 * vs} y2={1080 * vs} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fff" stopOpacity={0} />
            <stop offset="0.45" stopColor="#fff" stopOpacity={0.1} />
            <stop offset="0.5" stopColor="#fff" stopOpacity={0.16} />
            <stop offset="0.55" stopColor="#fff" stopOpacity={0.1} />
            <stop offset="1" stopColor="#fff" stopOpacity={0} />
          </linearGradient>
        </defs>
        <g transform={tf}>
          {c.z < 0.5 ? <Frame W={BW} H={BH} c={c} /> : null}
          <rect x={0} y={0} width={BW} height={BH} fill="url(#wb-surface)" />
          <rect x={0} y={0} width={BW} height={BH} fill="url(#wb-scuff)" />
          {board.ghosts.map((s, i) =>
            s.cjk ? (
              <g key={i} opacity={s.alpha}>
                <CjkGlyph s={s} color={s.color ?? BOARD.ghost} />
              </g>
            ) : (
              <path key={i} d={fullPath(s, 1.5)} fill={s.color ?? BOARD.ghost} opacity={s.alpha} />
            ),
          )}
        </g>
        {/* 墨水层：和白板正片叠底，重叠处变深 */}
        <g style={{ mixBlendMode: "multiply" }}>
          <g transform={tf} mask="url(#wb-drymask)">
            {groups.map((g, k) => (
              <g key={k} mask={eraserPaths.some((p) => p && p.id >= k) ? `url(#wb-er-${k})` : undefined}>
                {g}
              </g>
            ))}
          </g>
        </g>
        <rect x={0} y={0} width={W} height={H} fill="url(#wb-sheen)" clipPath="url(#wb-boardclip)" />
        {objects ? objects(v) : null}
        {E.map((e) => (
          <EraserProp key={e.id} e={e} v={v} label={eraserLabel} />
        ))}
        {hidePens
          ? null
          : tl.pens.map((p) => <Marker key={p.id} pen={p} pose={penPose(p, t, (x, y) => toWorld(c, x, y, W, H))} v={v} />)}
        {overlay ? overlay(v) : null}
      </svg>
    </AbsoluteFill>
  );
};

