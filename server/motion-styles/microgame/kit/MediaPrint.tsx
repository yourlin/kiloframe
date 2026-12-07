// 印刷 / 技术媒介：孔版印刷（三块版乘法叠印 + 旋转网点 + 套印错位）、蓝图（深蓝纸 + 白线四种线宽 + 尺寸线 + 一个红章）、
// 瑞士网格（12 栏、一种无衬线、黑白 + 信号红）。
import React, { createContext, useContext, useId } from "react";
import { MEDIA, FONT } from "./theme";
import { Box, Layer, Scaled, useDesign } from "./Shot";
import { circ, rrect, poly } from "./toon";
import { clamp, lerp } from "./motion";

type Pt = [number, number];
const uid = (s: string) => "m" + s.replace(/[^a-zA-Z0-9_-]/g, "");
const RS = MEDIA.riso, BL = MEDIA.blue, SW = MEDIA.swiss;

// ───────────────────────── 孔版印刷 ─────────────────────────
type RisoInk = "blue" | "yellow" | "pink";
const RisoCtx = createContext({ kick: 0 });
const PLATE: Record<RisoInk, { rgb: [number, number, number]; ang: number; off: (k: number) => Pt }> = {
  blue: { rgb: [0, 0.47, 0.75], ang: 15, off: (k) => [2 + k * 9, -1] },
  yellow: { rgb: [1, 0.91, 0], ang: 0, off: (k) => [-2, 2 - k * 6] },
  pink: { rgb: [1, 0.28, 0.69], ang: 75, off: (k) => [-k * 5, 1 + k * 4] },
};
/** 一块版里的“墨量”函数：d(0.6) = 60% 网点（返回该版该档网点的 fill） */
export type Dens = (d: number) => string;
const LEVELS = 20;

/** 孔版页：米白纸 + 纸纹。children 按从下到上放 RisoPlate / RisoHalo。kick = 关键动作时的版位“踢一下”（0..1） */
export const RisoPrint: React.FC<{ children?: React.ReactNode; kick?: number; paper?: string }> = ({ children, kick = 0, paper = RS.paper }) => {
  const { W, H } = useDesign();
  const id = uid(useId());
  return (
    <Box style={{ background: paper }}>
      <Layer>
        <defs>
          <filter id={id} x={0} y={0} width={W} height={H} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves={2} seed={8} />
            <feColorMatrix type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.3  0 0 0 0 0.25  -1.2 0 0 0 0.75" />
          </filter>
          <filter id={id + "s"} x={0} y={0} width={W} height={H} filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency="0.004 0.05" numOctaves={2} seed={3} /><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.9 0 0 0 -0.35" /></filter>
        </defs>
        <rect width={W} height={H} fill={paper} />
        <RisoCtx.Provider value={{ kick }}>{children}</RisoCtx.Provider>
        <rect width={W} height={H} filter={`url(#${id}s)`} opacity={0.5} />
        <rect width={W} height={H} filter={`url(#${id})`} opacity={0.35} />
      </Layer>
    </Box>
  );
};

/**
 * 一块版。children 是函数：(d) => 节点，形状的 fill / stroke 写 d(墨量 0..1)，得到这块版自己角度的网点
 * （墨量越大网点越大，0.95 以上实地）。版之间乘法叠印（黄 + 粉 = 橙，黄 + 蓝 = 绿）；每块版有固定错位，kick 时再多错一点。
 */
export const RisoPlate: React.FC<{ ink: RisoInk; children: (d: Dens) => React.ReactNode; period?: number; off?: Pt }> = ({ ink, children, period = 7, off }) => {
  const { kick } = useContext(RisoCtx);
  const id = uid(useId());
  const pl = PLATE[ink], o = off ?? pl.off(kick);
  const col = `rgb(${pl.rgb.map((v) => Math.round(v * 255)).join(",")})`;
  const rOf = (d: number) => (d <= 0.785 ? period * 0.5642 * Math.sqrt(d) : lerp(period * 0.5, period * 0.7072, (d - 0.785) / 0.215));
  const d: Dens = (v) => { const L = Math.round(clamp(v) * LEVELS); return L <= 0 ? "none" : L >= LEVELS - 1 ? col : `url(#${id}L${L})`; };
  return (
    <g style={{ mixBlendMode: "multiply" }}>
      <defs>
        {Array.from({ length: LEVELS - 1 }, (_, L) => L > 0 && (
          <pattern key={L} id={`${id}L${L}`} width={period} height={period} patternUnits="userSpaceOnUse" patternTransform={`rotate(${pl.ang})`}>
            <circle cx={period / 2} cy={period / 2} r={rOf(L / LEVELS)} fill={col} />
            {L / LEVELS > 0.785 && [[0, 0], [period, 0], [0, period], [period, period]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={Math.max(0, rOf(L / LEVELS) - period * 0.5)} fill={col} />)}
          </pattern>
        ))}
      </defs>
      <g transform={`translate(${o[0]} ${o[1]})`}>{children(d)}</g>
    </g>
  );
};

/** 纸白挖空光晕：把形状外扩 r 像素填成纸色，盖住下面的版（放在背景版之后、主角版之前） */
export const RisoHalo: React.FC<{ d: string; r?: number; paper?: string }> = ({ d, r = 8, paper = RS.paper }) => (
  <path d={d} fill={paper} stroke={paper} strokeWidth={r * 2} strokeLinejoin="round" />
);

/** 孔版版主角：橙 = 黄 + 粉叠印，头发 = 蓝 + 粉；粉色胸牌里挖空“05”。x,y = 脚底；arm = 右臂指向角（0 = 向下） */
export const RisoHero: React.FC<{ x: number; y: number; s?: number; arm?: number; ant?: number; halo?: boolean }> = ({ x, y, s = 1, arm = 0.3, ant = 0 }) => {
  const g = (k: string, el: React.ReactNode) => <Scaled key={k} x={x} y={y} s={s}>{el}</Scaled>;
  const ax = Math.sin(arm) * 96, ay = -110 + Math.cos(arm) * 96;
  const silhouette = [circ(0, -178, 70), rrect(-72, -150, 144, 110, 22), circ(ant * 26, -296, 22)].join("");
  return (
    <>
      {g("h", <RisoHalo d={silhouette} r={10} />)}
      <RisoPlate ink="blue">{(dens) => g("b", <>
        <path d={`M0 -240Q${ant * 10} -262 ${ant * 26} -284`} fill="none" stroke={dens(1)} strokeWidth={5} />
        <path d={rrect(18, -126, 36, 86, 16)} fill={dens(0.22)} />
        <path d={rrect(-58, -68, 116, 14, 5)} fill={dens(0.7)} />
        {[-1, 1].map((k) => <path key={k} d={rrect(k * 24 - 17, -56, 34, 40, 10)} fill={dens(0.16)} />)}
        <path d={poly([[-50, -110], [-72, -54]], false)} stroke={dens(0.34)} strokeWidth={27} strokeLinecap="round" fill="none" />
        <path d={poly([[50, -110], [50 + ax * 0.9, ay]], false)} stroke={dens(0.34)} strokeWidth={27} strokeLinecap="round" fill="none" />
        <path d={"M-50 -124a50 15 0 1 0 100 0a50 15 0 1 0 -100 0Z"} fill={dens(0.55)} />
        <path d={circ(0, -178, 62)} fill={dens(0.24)} />
        <path d="M-44 -168Q-46 -222 0 -222Q44 -222 44 -176Q24 -196 6 -192Q-18 -200 -30 -186Q-38 -178 -44 -168Z" fill={dens(0.95)} />
        <path d="M-22 -228a20 11 0 1 0 40 0a20 11 0 1 0 -40 0Z" fill={dens(0.95)} />
        {[-1, 1].map((k) => <path key={k} d={circ(k * 17, -174, 6.5)} fill={dens(1)} />)}
      </>)}</RisoPlate>
      <RisoPlate ink="yellow">{(dens) => g("y", <>
        <path d={circ(ant * 26, -296, 15)} fill={dens(1)} />
        <path d={rrect(-66, -142, 132, 98, 18) + rrect(-54, -126, 108, 86, 24)} fillRule="evenodd" fill={dens(1)} />
        {[-1, 1].map((k) => <path key={k} d={rrect(k * 24 - 22, -22, 44, 24, 11)} fill={dens(1)} />)}
        <path d={circ(-72, -54, 15)} fill={dens(1)} /><path d={circ(50 + ax, ay, 15)} fill={dens(1)} />
        <path d={circ(0, -172, 43)} fill={dens(0.28)} />
        <path d={rrect(-22, -114, 44, 32, 7)} fill={dens(0.2)} />
      </>)}</RisoPlate>
      <RisoPlate ink="pink">{(dens) => g("p", <>
        <path d={circ(ant * 26, -296, 15)} fill={dens(0.85)} />
        <path d={rrect(-66, -142, 132, 98, 18) + rrect(-54, -126, 108, 86, 24)} fillRule="evenodd" fill={dens(0.8)} />
        {[-1, 1].map((k) => <path key={k} d={rrect(k * 24 - 22, -22, 44, 24, 11)} fill={dens(0.8)} />)}
        <path d={circ(-72, -54, 15)} fill={dens(0.8)} /><path d={circ(50 + ax, ay, 15)} fill={dens(0.8)} />
        <path d={circ(0, -172, 43)} fill={dens(0.12)} />
        {[-1, 1].map((k) => <path key={k} d={circ(k * 26, -158, 8)} fill={dens(0.6)} />)}
        <path d="M-44 -168Q-46 -222 0 -222Q44 -222 44 -176Q24 -196 6 -192Q-18 -200 -30 -186Q-38 -178 -44 -168Z" fill={dens(0.45)} />
        <path d={rrect(-22, -114, 44, 32, 7)} fill={dens(1)} />
      </>)}</RisoPlate>
      {g("t", <text x={0} y={-89} textAnchor="middle" fontFamily={FONT.family} fontWeight={900} fontSize={26} fill={RS.paper}>05</text>)}
    </>
  );
};

// ───────────────────────── 蓝图 ─────────────────────────
/** 蓝图纸：深蓝渐变 + 细网格 + 纸纹。children 用 BpLine / BpDim / BpText 画（颜色 BL.line） */
export const BlueprintPage: React.FC<{ children?: React.ReactNode; grid?: number }> = ({ children, grid = 40 }) => {
  const { W, H } = useDesign();
  const id = uid(useId());
  return (
    <Box>
      <Layer>
        <defs>
          <linearGradient id={id + "bg"} x1={0} y1={0} x2={1} y2={1}><stop offset={0} stopColor={BL.paper1} /><stop offset={1} stopColor={BL.paper0} /></linearGradient>
          <pattern id={id + "g"} width={grid * 5} height={grid * 5} patternUnits="userSpaceOnUse">
            {Array.from({ length: 5 }, (_, i) => <g key={i}><path d={`M${i * grid} 0V${grid * 5}`} stroke={BL.line} strokeOpacity={i ? 0.08 : 0.2} strokeWidth={i ? 1 : 1.5} /><path d={`M0 ${i * grid}H${grid * 5}`} stroke={BL.line} strokeOpacity={i ? 0.08 : 0.2} strokeWidth={i ? 1 : 1.5} /></g>)}
          </pattern>
          <filter id={id + "n"} x={0} y={0} width={W} height={H} filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves={3} seed={2} /><feColorMatrix type="matrix" values="0 0 0 0 0.05  0 0 0 0 0.1  0 0 0 0 0.25  0.6 0 0 0 -0.25" /></filter>
        </defs>
        <rect width={W} height={H} fill={`url(#${id}bg)`} />
        <rect width={W} height={H} filter={`url(#${id}n)`} />
        <rect width={W} height={H} fill={`url(#${id}g)`} />
        <rect x={40} y={40} width={W - 80} height={H - 80} fill="none" stroke={BL.line} strokeWidth={4} />
        <rect x={52} y={52} width={W - 104} height={H - 104} fill="none" stroke={BL.line} strokeWidth={1.5} />
        {children}
      </Layer>
    </Box>
  );
};
/** 蓝图线：weight = 粗 5 / 中 3.2 / 细 2 / 发丝 1.2；kind = 实线 / 中心线 / 虚线（隐藏线）；draw = 0..1 画出进度（只对实线） */
export const BpLine: React.FC<{ d: string; weight?: "thick" | "med" | "thin" | "hair"; kind?: "solid" | "center" | "hidden"; draw?: number; fill?: string }> = ({ d, weight = "med", kind = "solid", draw = 1, fill = "none" }) => {
  const w = { thick: 5, med: 3.2, thin: 2, hair: 1.2 }[weight];
  const dash = kind === "center" ? "28 7 5 7" : kind === "hidden" ? "12 9" : undefined;
  if (kind === "solid" && draw < 1) return <path d={d} fill="none" stroke={BL.line} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={`${clamp(draw)} 1`} />;
  return <path d={d} fill={fill} stroke={BL.line} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />;
};
/** 蓝图手写字（大写、略斜） */
export const BpText: React.FC<{ text: string; x: number; y: number; size?: number; anchor?: "start" | "middle" | "end"; col?: string }> = ({ text, x, y, size = 28, anchor = "start", col = BL.line }) => (
  <text x={x} y={y} fontFamily={FONT.family} fontWeight={500} fontSize={size} fill={col} textAnchor={anchor} letterSpacing={size * 0.12} transform={`translate(${x} ${y}) skewX(-10) translate(${-x} ${-y})`}>{text}</text>
);
/** 尺寸线：两条界线 + 双箭头 + 中间数字。off = 离被量物的距离；label 可每帧变（活标注） */
export const BpDim: React.FC<{ a: Pt; b: Pt; off?: number; label: string; size?: number }> = ({ a, b, off = 40, label, size = 26 }) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, ux = dx / l, uy = dy / l;
  const A: Pt = [a[0] + nx * off, a[1] + ny * off], B: Pt = [b[0] + nx * off, b[1] + ny * off];
  const arrow = (p: Pt, s: number) => poly([p, [p[0] + s * ux * 18 + nx * 6, p[1] + s * uy * 18 + ny * 6], [p[0] + s * ux * 18 - nx * 6, p[1] + s * uy * 18 - ny * 6]]);
  const mx = (A[0] + B[0]) / 2 + nx * 18, my = (A[1] + B[1]) / 2 + ny * 18;
  return (
    <g>
      <BpLine d={poly([a, [A[0] + nx * 12, A[1] + ny * 12]], false)} weight="hair" />
      <BpLine d={poly([b, [B[0] + nx * 12, B[1] + ny * 12]], false)} weight="hair" />
      <BpLine d={poly([A, B], false)} weight="thin" />
      <path d={arrow(A, 1)} fill={BL.line} /><path d={arrow(B, -1)} fill={BL.line} />
      <BpText text={label} x={mx} y={my + size * 0.35} size={size} anchor="middle" />
    </g>
  );
};
/** 红章（全页只用一次）：pop = 盖章后经过的秒数 */
export const BpStamp: React.FC<{ x: number; y: number; text: string; lt: number; size?: number }> = ({ x, y, text, lt, size = 56 }) => {
  if (lt < 0) return null;
  const k = lt < 0.1 ? lerp(2.2, 0.95, lt / 0.1) : lt < 0.18 ? lerp(0.95, 1, (lt - 0.1) / 0.08) : 1;
  const w = Array.from(text).length * size * 0.9 + 60;
  return (
    <g transform={`translate(${x} ${y}) rotate(-8) scale(${k})`} opacity={0.9}>
      <rect x={-w / 2} y={-size * 0.9} width={w} height={size * 1.8} rx={8} fill="none" stroke={BL.red} strokeWidth={7} />
      <rect x={-w / 2 + 10} y={-size * 0.9 + 10} width={w - 20} height={size * 1.8 - 20} rx={4} fill="none" stroke={BL.red} strokeWidth={2.5} />
      <text y={size * 0.35} textAnchor="middle" fontFamily={FONT.family} fontWeight={900} fontSize={size} fill={BL.red} letterSpacing={size * 0.1}>{text}</text>
    </g>
  );
};
/** 蓝图版主角：白线稿（头盔、天线球实心、05 字样）。draw = 0..1 按制图顺序画出 */
export const BpHero: React.FC<{ x: number; y: number; s?: number; draw?: number }> = ({ x, y, s = 1, draw = 1 }) => {
  const st = (a: number, b: number) => clamp((draw - a) / (b - a));
  return (
    <Scaled x={x} y={y} s={s}>
      <BpLine d={circ(0, -178, 62)} weight="thick" draw={st(0, 0.35)} />
      <BpLine d="M0 -240L0 -284" weight="med" draw={st(0.3, 0.4)} />
      {draw > 0.4 && <path d={circ(0, -296, 13)} fill={BL.line} />}
      <BpLine d={rrect(-54, -126, 108, 86, 24)} weight="thick" draw={st(0.35, 0.65)} />
      <BpLine d={poly([[0, -240], [0, -20]], false)} weight="hair" kind="center" />
      <BpLine d={rrect(-64, -140, 128, 96, 18)} weight="thin" kind="hidden" />
      {[-1, 1].map((k) => <BpLine key={k} d={rrect(k * 24 - 17, -40, 34, 40, 10)} weight="med" draw={st(0.6, 0.8)} />)}
      <BpLine d={"M-50 -110L-74 -50M50 -110L74 -50"} weight="med" draw={st(0.7, 0.9)} />
      {draw > 0.85 && <BpText text="05" x={0} y={-80} size={30} anchor="middle" />}
    </Scaled>
  );
};

// ───────────────────────── 瑞士网格 ─────────────────────────
/** 12 栏网格（设计像素）：margin = 页边距，gutter = 栏间距。返回每栏的 x 和宽度、行高单位 U */
export const useSwissGrid = (cols = 12) => {
  const { W, H } = useDesign();
  const m = Math.round(Math.min(W, H) * 0.07), gut = Math.round(W * 0.012);
  const cw = (W - 2 * m - gut * (cols - 1)) / cols;
  const X = (c: number) => m + c * (cw + gut);
  return { W, H, m, gut, cw, X, span: (c0: number, n: number) => n * cw + (n - 1) * gut, U: cw / 2 };
};
/** 瑞士页：浅灰底 + 白纸 + 12 栏淡网格。children 只用黑、白、信号红（SW.red） */
export const SwissPage: React.FC<{ children?: React.ReactNode; showGrid?: boolean }> = ({ children, showGrid = true }) => {
  const G = useSwissGrid();
  return (
    <Box style={{ background: SW.page }}>
      <Layer>
        <rect x={G.m * 0.4} y={G.m * 0.4} width={G.W - G.m * 0.8} height={G.H - G.m * 0.8} fill={SW.paper} />
        {showGrid && Array.from({ length: 12 }, (_, c) => <rect key={c} x={G.X(c)} y={G.m} width={G.cw} height={G.H - 2 * G.m} fill="none" stroke={SW.grid} strokeWidth={1.5} />)}
        {children}
      </Layer>
    </Box>
  );
};
/** 瑞士字：一种无衬线、左对齐、紧字距 */
export const SwissText: React.FC<{ text: string; x: number; y: number; size: number; weight?: number; col?: string; anchor?: "start" | "middle" | "end" }> = ({ text, x, y, size, weight = 900, col = SW.ink, anchor = "start" }) => (
  <text x={x} y={y} fontFamily={FONT.family} fontWeight={weight} fontSize={size} fill={col} textAnchor={anchor} letterSpacing={-size * 0.03}>{text}</text>
);
/** 瑞士版主角：黑圆（头）+ 黑矩形（身体）+ 红圆（天线球）。x,y = 身体底边中点；U = 网格单位；armA = 手臂角（0 = 向下） */
export const SwissHero: React.FC<{ x: number; y: number; U: number; ball?: Pt; arm?: number; armLen?: number }> = ({ x, y, U, ball, arm, armLen = 4 }) => {
  const b = ball ?? [x, y - 12.2 * U];
  return (
    <g>
      <rect x={x - 2 * U} y={y - 6 * U} width={4 * U} height={6 * U} fill={SW.ink} />
      <circle cx={x} cy={y - 8.4 * U} r={2.2 * U} fill={SW.ink} />
      {arm !== undefined && <path d={`M${x + 2 * U} ${y - 5.4 * U}l${Math.sin(arm) * armLen * U} ${Math.cos(arm) * armLen * U}`} stroke={SW.ink} strokeWidth={U * 0.9} />}
      <circle cx={b[0]} cy={b[1]} r={1.1 * U} fill={SW.red} />
      <text x={x} y={y - 2.2 * U} textAnchor="middle" fontFamily={FONT.family} fontWeight={900} fontSize={U * 1.6} fill={SW.paper}>05</text>
    </g>
  );
};
