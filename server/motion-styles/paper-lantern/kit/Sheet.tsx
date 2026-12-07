// 一张纸雕层：平涂剪纸 + 纤维纹 + 顶边受光、底边暗带 + 背光透纸（纸浆云絮）+ 自发光窗（辉光）+ 向后层的柔和投影 + 景深。
import React, { useId } from "react";
import { record, Pen } from "./pen";
import { renderOps, rgb01, mixHex, safeId } from "./svgops";
import { useLamp } from "./LightBox";
import { clamp } from "./theme";

export type SheetProps = {
  /** 深度（米）：天 −.14 → 前 0；盒外的近景可以 > 0 */
  z: number;
  /** 纸中心的世界坐标（米），默认 0, 0 */
  x?: number;
  y?: number;
  /** 纸的大小（米），默认整个内腔（略小 2 mm）。满幅的纸不要比内腔大 */
  w?: number;
  h?: number;
  /** 画纸面：米制、原点在纸中心、y 向上，Canvas2D 的写法（fillStyle、beginPath、fill、cut…） */
  draw: (p: Pen) => void;
  /** 画发光：白 = 光，黑 = 遮住（用来画亮窗、灯笼、月光倒影、花点） */
  glowDraw?: (g: Pen) => void;
  /** 发光强度（旧版 .55–3）：1 左右是亮窗，2 以上会“烧”出白芯和大光晕 */
  glow?: number;
  /** 发光颜色 */
  glowCol?: string;
  /** 发光开关 0..1（开灯） */
  glowLit?: number;
  /** 背光透光率：远 .9 → 前 .05 */
  trans?: number;
  /** 这一层的透光开关 0..1（开灯时逐层错开） */
  lit?: number;
  /** 锚点（米，相对纸中心）：旋转、缩放都绕它，做关节时放在关节上 */
  ax?: number;
  ay?: number;
  /** 绕锚点旋转（弧度，逆时针为正） */
  rot?: number;
  /** 绕锚点缩放 */
  sx?: number;
  sy?: number;
  /** 整张纸的不透明度（只给淡入用；纸本身永远不透明） */
  opacity?: number;
  /** 是否向后层投影，默认 true。标题、灯笼、光弧、幕布设 false */
  shadow?: boolean;
  /** 纸面处理：rim 顶边受光（.35）、under 底边暗（.28）、grain 纤维纹 */
  finish?: { rim?: number; under?: number; grain?: boolean };
  /** 从锚边长出（纸自己写出来）：from 是锚边，k 0..1 */
  reveal?: { from: "top" | "bottom" | "left" | "right"; k: number };
  /** 圆形裁切（纸面坐标）：inside=true 只留圆里，false 只留圆外 */
  clipCircle?: { cx: number; cy: number; r: number; inside?: boolean };
  /** 纸浆云絮的尺度（每米多少团），默认 60 */
  cloud?: number;
  /** 不跟随背光（比如盒外实物），默认 false */
  unlit?: boolean;
  /** 景深虚化的上限（像素，1080p），默认不限；近景幕布这类贴着镜头的纸给 2–4 */
  maxBlur?: number;
};

export const Sheet: React.FC<SheetProps> = (p) => {
  const L = useLamp();
  const id = safeId(useId());
  const w = p.w ?? L.box.w - 0.002, h = p.h ?? L.box.h - 0.002;
  const x = p.x ?? 0, y = p.y ?? 0, ax = p.ax ?? 0, ay = p.ay ?? 0;
  if (L.cam.z - p.z < 0.01) return null;
  const P = L.project(x, y, p.z);
  const s = P.s;
  const Wpx = w * s, Hpx = h * s;
  const fin = p.finish || {};
  const rim = fin.rim ?? 0.35, under = fin.under ?? 0.28, grain = fin.grain !== false;
  const ops = record(p.draw);
  const gops = p.glowDraw ? record(p.glowDraw) : null;
  const B: [number, number, number, number] = [-w / 2, -h / 2, w, h];
  const trans = p.unlit ? 0 : (p.trans ?? 0.25) * (p.lit ?? 1) * L.lit;
  const dark = p.unlit ? 0 : clamp(1 - (L.key * 0.8 + L.amb * 0.2));
  const [lr, lg, lb] = rgb01(L.lightCol);
  // 背光点在纸面坐标里的位置（不计旋转）
  const lx = L.light[0] - x, ly = L.light[1] - y;
  const coc = Math.min(L.coc(p.z), (p.maxBlur ?? 1e9) * L.px);
  const sh = L.shadow;
  const shadowCss = p.shadow === false || L.key <= 0.001 ? "" :
    `drop-shadow(0px ${(sh.dy * s).toFixed(2)}px ${(sh.blur * s).toFixed(2)}px rgba(0,0,0,${(sh.alpha * L.key).toFixed(3)}))`;
  const blurCss = coc > 0.35 ? `blur(${coc.toFixed(2)}px)` : "";
  const d = 0.0009; // 受光边、暗边的宽度（米），比旧版 3 px @ 5200 px/m 略宽，避免 1080p 下看不出
  // 揭示 / 圆形裁切
  let clipEl: React.ReactNode = null;
  let clipUrl: string | undefined;
  if (p.reveal || p.clipCircle) {
    const k = clamp(p.reveal?.k ?? 1);
    const r = p.reveal;
    let rect = { x: -w / 2, y: -h / 2, w, h };
    if (r?.from === "top") rect = { x: -w / 2, y: h / 2 - k * h, w, h: k * h };
    if (r?.from === "bottom") rect = { x: -w / 2, y: -h / 2, w, h: k * h };
    if (r?.from === "left") rect = { x: -w / 2, y: -h / 2, w: k * w, h };
    if (r?.from === "right") rect = { x: w / 2 - k * w, y: -h / 2, w: k * w, h };
    const c = p.clipCircle;
    clipUrl = `url(#${id}-rv)`;
    clipEl = c && c.inside === false ? (
      <mask id={`${id}-rv`} maskUnits="userSpaceOnUse" x={B[0]} y={B[1]} width={B[2]} height={B[3]}>
        <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill="#fff" />
        <circle cx={c.cx} cy={c.cy} r={Math.max(0, c.r)} fill="#000" />
      </mask>
    ) : (
      <clipPath id={`${id}-rv`}>
        {c ? <circle cx={c.cx} cy={c.cy} r={Math.max(0, c.r)} /> : <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} />}
      </clipPath>
    );
  }
  const isMask = !!(p.clipCircle && p.clipCircle.inside === false);
  const wrap = (node: React.ReactNode) =>
    clipUrl ? (isMask ? <g mask={clipUrl}>{node}</g> : <g clipPath={clipUrl}>{node}</g>) : node;

  const box: React.CSSProperties = {
    position: "absolute",
    left: P.x - (w / 2) * s,
    top: P.y - (h / 2) * s,
    width: Wpx,
    height: Hpx,
    transformOrigin: `${(w / 2 + ax) * s}px ${(h / 2 - ay) * s}px`,
    transform: `rotate(${(-(p.rot ?? 0) * 180) / Math.PI}deg) scale(${p.sx ?? 1}, ${p.sy ?? 1})`,
    opacity: p.opacity ?? 1,
    pointerEvents: "none",
  };
  // 光晕：核心 + 两级模糊
  const glow = p.glow ?? 0, glit = clamp(p.glowLit ?? 1);
  const gcol = mixHex(p.glowCol ?? "#ffb862", "#fff8e8", clamp((glow - 1) * 0.22));
  const showGlow = gops && glow > 0 && glit > 0.001;
  return (
    <>
      <div style={{ ...box, zIndex: L.zIndex(p.z), filter: [shadowCss, blurCss].filter(Boolean).join(" ") || undefined }}>
        <svg width={Wpx} height={Hpx} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} style={{ display: "block", overflow: "hidden" }}>
          <defs>
            <filter id={`${id}-fin`} x="-2%" y="-2%" width="104%" height="104%" colorInterpolationFilters="sRGB">
              <feOffset in="SourceAlpha" dy={-d} result="dn" />
              <feComposite in="SourceAlpha" in2="dn" operator="out" result="topBand" />
              <feFlood floodColor="#ffe6bc" floodOpacity={clamp(rim * 1.5)} />
              <feComposite in2="topBand" operator="in" />
              <feGaussianBlur stdDeviation={d * 0.25} result="rimC" />
              <feOffset in="SourceAlpha" dy={d} result="up" />
              <feComposite in="SourceAlpha" in2="up" operator="out" result="botBand" />
              <feFlood floodColor="#000" floodOpacity={under} />
              <feComposite in2="botBand" operator="in" />
              <feGaussianBlur stdDeviation={d * 0.3} result="underC" />
              {grain ? (
                <>
                  <feTurbulence type="fractalNoise" baseFrequency="500 2200" numOctaves={2} seed={7} result="n" />
                  <feColorMatrix in="n" type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1" result="ng" />
                  <feComposite in="SourceGraphic" in2="ng" operator="arithmetic" k1={0} k2={1} k3={0.18} k4={-0.09} result="gr" />
                </>
              ) : (
                <feOffset in="SourceGraphic" result="gr" />
              )}
              <feMerge result="all">
                <feMergeNode in="gr" />
                <feMergeNode in="rimC" />
                <feMergeNode in="underC" />
              </feMerge>
              <feComposite in="all" in2="SourceAlpha" operator="in" />
            </filter>
            <filter id={`${id}-blk`} colorInterpolationFilters="sRGB">
              <feFlood floodColor="#000" />
              <feComposite in2="SourceAlpha" operator="in" />
            </filter>
            <filter id={`${id}-bl`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feColorMatrix in="SourceGraphic" type="matrix"
                values={`${lr * 1.5} 0 0 0 0  0 ${lg * 1.5} 0 0 0  0 0 ${lb * 1.5} 0 0  0 0 0 1 0`} result="t" />
              <feTurbulence type="fractalNoise" baseFrequency={p.cloud ?? 60} numOctaves={3} seed={3} result="n" />
              <feColorMatrix in="n" type="matrix" values="1.3 0 0 0 -0.3  1.3 0 0 0 -0.3  1.3 0 0 0 -0.3  0 0 0 0 1" result="m" />
              <feComposite in="t" in2="m" operator="arithmetic" k1={1} k2={0} k3={0} k4={0} result="lt" />
              <feComposite in="lt" in2="SourceAlpha" operator="in" />
            </filter>
            <radialGradient id={`${id}-fallG`} gradientUnits="userSpaceOnUse" cx={lx} cy={ly} r={L.lightR * 2.5}>
              {[0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1].map((u) => (
                <stop key={u} offset={u} stopColor="#fff" stopOpacity={0.22 + 0.78 * Math.exp(-(2.5 * u) * (2.5 * u))} />
              ))}
            </radialGradient>
            <mask id={`${id}-fall`} maskUnits="userSpaceOnUse" x={B[0]} y={B[1]} width={B[2]} height={B[3]}>
              <rect x={B[0]} y={B[1]} width={B[2]} height={B[3]} fill={`url(#${id}-fallG)`} />
            </mask>
            {clipEl}
          </defs>
          <g transform="scale(1 -1)">
            {wrap(
              <>
                <g id={`${id}-G`} filter={`url(#${id}-fin)`}>{renderOps(ops, `${id}o`, B)}</g>
                {dark > 0.002 ? <use href={`#${id}-G`} filter={`url(#${id}-blk)`} opacity={dark * 0.92} /> : null}
                {trans > 0.002 ? (
                  <g mask={`url(#${id}-fall)`} opacity={clamp(trans)} style={{ mixBlendMode: "plus-lighter" }}>
                    <use href={`#${id}-G`} filter={`url(#${id}-bl)`} />
                  </g>
                ) : null}
              </>,
            )}
          </g>
        </svg>
      </div>
      {showGlow ? (
        <div style={{ ...box, zIndex: L.zIndex(p.z) + 1, mixBlendMode: "plus-lighter", filter: blurCss || undefined }}>
          <svg width={Wpx} height={Hpx} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} style={{ display: "block", overflow: "visible" }}>
            <defs>
              <filter id={`${id}-gl`} x="-30%" y="-30%" width="160%" height="160%" colorInterpolationFilters="sRGB">
                <feColorMatrix in="SourceGraphic" type="luminanceToAlpha" result="a" />
                <feFlood floodColor={gcol} />
                <feComposite in2="a" operator="in" result="c" />
                <feGaussianBlur in="c" stdDeviation={0.0022} result="b1" />
                <feGaussianBlur in="c" stdDeviation={0.008} result="b2" />
                <feComponentTransfer in="b1" result="b1k"><feFuncA type="linear" slope={clamp(glow * 0.55, 0, 1.6)} /></feComponentTransfer>
                <feComponentTransfer in="b2" result="b2k"><feFuncA type="linear" slope={clamp(glow * 0.4, 0, 1.4)} /></feComponentTransfer>
                <feComponentTransfer in="c" result="ck"><feFuncA type="linear" slope={clamp(glow * 0.7, 0, 1)} /></feComponentTransfer>
                <feMerge>
                  <feMergeNode in="b2k" />
                  <feMergeNode in="b1k" />
                  <feMergeNode in="ck" />
                </feMerge>
              </filter>
            </defs>
            <g transform="scale(1 -1)" opacity={glit}>
              {wrap(<g filter={`url(#${id}-gl)`}>{renderOps(gops!, `${id}g`, B)}</g>)}
            </g>
          </svg>
        </div>
      ) : null}
    </>
  );
};
