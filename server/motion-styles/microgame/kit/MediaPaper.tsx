// 纸上媒介：蜡笔、水墨。画法：children 用该媒介自己的颜色平涂（SVG），外框的滤镜负责“材料”：
//  蜡笔 = 纸牙颗粒里留白的蜡（整层先压平再筛纸牙，所以前面的形状自动“挖空”后面的蜡）+ 抖线；
//  水墨 = 边缘被纸纤维吃开的湿墨 + 可选的飞白干笔。
import React, { useId } from "react";
import { MEDIA } from "./theme";
import { Box, Layer, Scaled, useDesign } from "./Shot";
import { circ, ell, rrect, poly, smooth } from "./toon";
import { hash, mulberry, TAU } from "./motion";

type Pt = [number, number];
const uid = (s: string) => "m" + s.replace(/[^a-zA-Z0-9_-]/g, "");
const CR = MEDIA.crayon, INK = MEDIA.ink;

/** 纸张底（米白 + 纸纹浮雕 + 轻暗角），蜡笔和水墨共用 */
export const PaperGround: React.FC<{ color?: string; grain?: number; vignette?: number; fiber?: boolean }> = ({ color = CR.paper, grain = 0.5, vignette = 0.28, fiber }) => {
  const { W, H } = useDesign();
  const id = uid(useId());
  return (
    <Layer>
      <defs>
        <filter id={id + "p"} x={0} y={0} width={W} height={H} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency={fiber ? "0.012 0.4" : "0.55"} numOctaves={3} seed={5} result="n" />
          <feDiffuseLighting in="n" surfaceScale={fiber ? 1.2 : 2} lightingColor="#ffffff" diffuseConstant={1} result="l"><feDistantLight azimuth={225} elevation={58} /></feDiffuseLighting>
          <feColorMatrix in="l" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${-grain} 0 0 0 ${grain}`} result="shade" />
          <feFlood floodColor="#5a4a30" />
          <feComposite in2="shade" operator="in" />
        </filter>
        <radialGradient id={id + "v"} cx="50%" cy="50%" r="72%"><stop offset={0.55} stopColor="rgba(60,40,20,0)" /><stop offset={1} stopColor={`rgba(60,40,20,${vignette})`} /></radialGradient>
      </defs>
      <rect width={W} height={H} fill={color} />
      <rect width={W} height={H} filter={`url(#${id}p)`} opacity={0.5} />
      <rect width={W} height={H} fill={`url(#${id}v)`} />
    </Layer>
  );
};

// ───────────────────────── 蜡笔 ─────────────────────────
export type CrayonProps = {
  children?: React.ReactNode;
  /** 抖线换形的步号：传 Math.floor(t * 12) % 3 就是旧版的“12 帧/秒 line boil” */
  boil?: number;
  /** 蜡的覆盖率 0..1（压力）：0.8 默认，越低纸白漏得越多 */
  pressure?: number;
  /** 抖动幅度（px） */
  wobble?: number;
  paper?: boolean;
};
/** 蜡笔页：米白纸 + 一层“蜡”。children 用 MEDIA.crayon 的颜色平涂 */
export const CrayonPage: React.FC<CrayonProps> = ({ children, boil = 0, pressure = 0.8, wobble = 6, paper = true }) => {
  const { W, H } = useDesign();
  const id = uid(useId());
  const k = 7, b = 2.9 - pressure * 1.4; // alpha = k*noise - b
  return (
    <Box>
      {paper && <PaperGround />}
      <Layer>
        <defs>
          <filter id={id} x={0} y={0} width={W} height={H} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feTurbulence type="turbulence" baseFrequency="0.016" numOctaves={2} seed={boil + 1} result="wob" />
            <feDisplacementMap in="SourceGraphic" in2="wob" scale={wobble} xChannelSelector="R" yChannelSelector="G" result="d" />
            <feTurbulence type="fractalNoise" baseFrequency="0.62 0.42" numOctaves={3} seed={3} result="tooth" />
            <feColorMatrix in="tooth" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${k} 0 0 0 ${-b}`} result="ta" />
            <feComposite in="d" in2="ta" operator="in" result="wax" />
            <feComponentTransfer in="wax"><feFuncR type="linear" slope={0.94} /><feFuncG type="linear" slope={0.94} /><feFuncB type="linear" slope={0.94} /></feComponentTransfer>
          </filter>
        </defs>
        <g filter={`url(#${id})`} style={{ mixBlendMode: "multiply" }}>{children}</g>
      </Layer>
    </Box>
  );
};

/** 蜡笔排线：在形状里画锯齿排线，故意画出界一点（over px） */
export const CrayonHatch: React.FC<{ d: string; box: [number, number, number, number]; col: string; gap?: number; angle?: number; w?: number; over?: number }> = ({ d, box, col, gap = 16, angle = -0.6, w = 7, over = 10 }) => {
  const id = uid(useId());
  const [x, y, bw, bh] = box, cx = x + bw / 2, cy = y + bh / 2, R = Math.hypot(bw, bh) / 2 + 20;
  const pts: Pt[] = [];
  let i = 0;
  for (let v = -R; v <= R; v += gap, i++) { const u = i % 2 ? R : -R; pts.push([u, v], [-u, v + gap / 2]); }
  return (
    <g>
      <defs><mask id={id} maskUnits="userSpaceOnUse"><path d={d} fill="#fff" stroke="#fff" strokeWidth={over * 2} strokeLinejoin="round" /></mask></defs>
      <g mask={`url(#${id})`}>
        <path d={poly(pts, false)} transform={`translate(${cx} ${cy}) rotate(${(angle * 180) / Math.PI})`} fill="none" stroke={col} strokeWidth={w} strokeLinejoin="round" />
      </g>
    </g>
  );
};

/** 蜡笔描线：靛蓝、带点手抖（seed 固定，抖动由页面滤镜负责） */
export const CrayonLine: React.FC<{ d: string; col?: string; w?: number; fill?: string }> = ({ d, col = CR.ink, w = 7, fill = "none" }) => (
  <path d={d} fill={fill} stroke={col} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
);

/** 蜡笔版主角：圆头盔、天线橙球、红色“05”保留。x,y = 脚底 */
export const CrayonHero: React.FC<{ x: number; y: number; s?: number; arms?: "down" | "up" | "pump"; face?: "smile" | "yay" | "oh"; ant?: number }> = ({ x, y, s = 1, arms = "down", face = "smile", ant = 0 }) => {
  const hy = -230, R = 72;
  const armPts: [Pt, Pt][] = arms === "up" ? [[[-70, -130], [-120, -250]], [[70, -130], [120, -250]]] : arms === "pump" ? [[[-70, -130], [-30, -70]], [[70, -130], [30, -70]]] : [[[-70, -130], [-100, -50]], [[70, -130], [100, -50]]];
  const bx = Math.sin(ant) * 46, by = hy - R - Math.cos(ant) * 46;
  return (
    <Scaled x={x} y={y} s={s}>
      <path d={rrect(-104, -170, 208, 112, 22)} fill={CR.org} />
      <CrayonHatch d={rrect(-104, -170, 208, 112, 22)} box={[-104, -170, 208, 112]} col={CR.brown} gap={22} w={5} />
      <path d={rrect(-78, -150, 156, 110, 30)} fill={CR.white} />
      <CrayonHatch d={rrect(20, -150, 58, 110, 26)} box={[20, -150, 58, 110]} col="#c9c2d8" gap={14} w={5} />
      <CrayonLine d={rrect(-78, -150, 156, 110, 30)} />
      {[-1, 1].map((k) => <g key={k}><path d={rrect(k * 52 - 24, -44, 48, 30, 10)} fill={CR.white} /><path d={rrect(k * 52 - 30, -20, 60, 24, 12)} fill={CR.brown} /><CrayonLine d={rrect(k * 52 - 30, -20, 60, 24, 12)} w={5} /></g>)}
      <text x={-6} y={-92} fontFamily='"Noto Sans CJK SC"' fontWeight={900} fontSize={40} fill={CR.red} textAnchor="middle">05</text>
      {armPts.map(([a, b], i) => <g key={i}><path d={poly([a, b], false)} stroke={CR.white} strokeWidth={34} strokeLinecap="round" fill="none" /><CrayonLine d={poly([a, b], false)} w={5} /><circle cx={b[0]} cy={b[1]} r={20} fill={CR.org} /></g>)}
      <path d={`M0 ${hy - R}Q${bx * 0.3} ${hy - R - 20} ${bx} ${by}`} fill="none" stroke={CR.ink} strokeWidth={6} />
      <circle cx={bx} cy={by - 6} r={20} fill={CR.org} />
      <circle cx={0} cy={hy} r={R} fill="#cfe6f4" />
      <circle cx={0} cy={hy + 8} r={50} fill={CR.peach} />
      <path d={`M-54 ${hy}Q-50 ${hy - 56} 0 ${hy - 56}Q50 ${hy - 56} 54 ${hy - 4}Q30 ${hy - 30} 0 ${hy - 28}Q-30 ${hy - 30} -54 ${hy}Z`} fill={CR.brown} />
      <circle cx={-20} cy={hy + 4} r={6} fill={CR.ink} /><circle cx={20} cy={hy + 4} r={6} fill={CR.ink} />
      <circle cx={-34} cy={hy + 22} r={10} fill={CR.pink} /><circle cx={34} cy={hy + 22} r={10} fill={CR.pink} />
      {face === "oh" ? <circle cx={0} cy={hy + 32} r={9} fill={CR.red} /> : <path d={`M-18 ${hy + 26}Q0 ${hy + (face === "yay" ? 52 : 42)} 18 ${hy + 26}`} fill={face === "yay" ? CR.red : "none"} stroke={CR.red} strokeWidth={6} strokeLinecap="round" />}
      <CrayonLine d={circ(0, hy, R)} w={7} />
      <path d={`M-48 ${hy - 30}Q-40 ${hy - 52} -20 ${hy - 60}`} fill="none" stroke={CR.white} strokeWidth={8} strokeLinecap="round" />
    </Scaled>
  );
};

// ───────────────────────── 水墨 ─────────────────────────
/** 水墨页：宣纸 + 湿墨层。children 用 MEDIA.ink 的颜色（浓墨、淡墨、灰）画；朱红用 Seal / InkVermilion 放在页面之上 */
export const InkPage: React.FC<{ children?: React.ReactNode; bleed?: number; seed?: number; paper?: boolean; over?: React.ReactNode }> = ({ children, bleed = 12, seed = 4, paper = true, over }) => {
  const { W, H } = useDesign();
  const id = uid(useId());
  return (
    <Box>
      {paper && <PaperGround color={INK.paper} fiber grain={0.6} vignette={0.18} />}
      <Layer>
        <defs>
          <filter id={id} x={0} y={0} width={W} height={H} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={3} seed={seed} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={bleed} xChannelSelector="R" yChannelSelector="G" result="e" />
            <feGaussianBlur in="e" stdDeviation={2.4} result="wet" />
            <feMorphology in="e" operator="erode" radius={2} result="core" />
            <feGaussianBlur in="core" stdDeviation={0.6} result="coreS" />
            <feComposite in="wet" in2="coreS" operator="arithmetic" k2={0.55} k3={0.6} result="pool" />
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={9} result="g" />
            <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  4 0 0 0 -1.2" result="ga" />
            <feComposite in="pool" in2="ga" operator="in" />
          </filter>
        </defs>
        <g filter={`url(#${id})`} style={{ mixBlendMode: "multiply" }}>{children}</g>
      </Layer>
      {over && <Layer>{over}</Layer>}
    </Box>
  );
};

/** 干笔飞白：包住 InkPage 里的笔触，让它沿笔向断开成丝（dry = 0..1 越大越干） */
export const InkDry: React.FC<{ children?: React.ReactNode; dry?: number; angle?: number }> = ({ children, dry = 0.5, angle = 0 }) => {
  const { W, H } = useDesign();
  const id = uid(useId());
  return (
    <g>
      <defs>
        <filter id={id} x={0} y={0} width={W} height={H} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.004 0.12" numOctaves={2} seed={12} result="s" />
          <feColorMatrix in="s" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  6 0 0 0 ${-1.8 - dry * 1.6}`} result="sa" />
          <feComposite in="SourceGraphic" in2="sa" operator="in" />
        </filter>
      </defs>
      <g transform={`rotate(${angle})`}><g filter={`url(#${id})`}><g transform={`rotate(${-angle})`}>{children}</g></g></g>
    </g>
  );
};

/** 墨团：带噪声的圆（seed 决定形状）。grow = 0..1 晕开的进度 */
export const InkBlot: React.FC<{ x: number; y: number; r: number; seed?: number; tone?: string; grow?: number; opacity?: number }> = ({ x, y, r, seed = 1, tone = INK.ink, grow = 1, opacity = 1 }) => {
  const pts: Pt[] = [];
  const n = 18;
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, k = 0.82 + 0.3 * hash(seed * 13 + i); pts.push([x + Math.cos(a) * r * k * grow, y + Math.sin(a) * r * k * grow]); }
  return <path d={smooth(pts)} fill={tone} opacity={opacity} />;
};

/** 飞溅墨点 */
export const InkSplatter: React.FC<{ x: number; y: number; r: number; n?: number; seed?: number; grow?: number; tone?: string }> = ({ x, y, r, n = 18, seed = 3, grow = 1, tone = INK.ink }) => {
  const rnd = mulberry(seed);
  return <g>{Array.from({ length: n }, (_, i) => { const a = rnd() * TAU, d = r * (0.5 + rnd() * 0.9) * grow, rr = 3 + rnd() * 12; return <InkBlot key={i} x={x + Math.cos(a) * d} y={y + Math.sin(a) * d} r={rr} seed={seed * 7 + i} tone={tone} />; })}</g>;
};

/** 毛笔笔触：沿折线的粗细变化（起笔重、收笔尖）。w = 最粗处 */
export const InkStroke: React.FC<{ pts: Pt[]; w: number; tone?: string; taper?: number; opacity?: number }> = ({ pts, w, tone = INK.ink, taper = 0.85, opacity = 1 }) => {
  if (pts.length < 2) return null;
  const L: Pt[] = [], R: Pt[] = [];
  const N = pts.length;
  for (let i = 0; i < N; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const u = i / (N - 1), prof = Math.sin(Math.min(1, u * 4 + 0.25) * Math.PI * 0.5) * (1 - taper * u * u);
    const ww = (w / 2) * Math.max(0.08, prof);
    L.push([pts[i][0] + nx * ww, pts[i][1] + ny * ww]); R.push([pts[i][0] - nx * ww, pts[i][1] - ny * ww]);
  }
  return <path d={smooth([...L, ...R.reverse()])} fill={tone} opacity={opacity} />;
};

/** 朱红印章（全页唯一的颜色）。放在 InkPage 的 over 里，不要放进湿墨层 */
export const Seal: React.FC<{ x: number; y: number; s?: number; text?: string; round?: boolean; rot?: number }> = ({ x, y, s = 60, text = "05", round, rot = -0.08 }) => (
  <g transform={`translate(${x} ${y}) rotate(${(rot * 180) / Math.PI})`} opacity={0.92}>
    <path d={round ? circ(0, 0, s / 2) : rrect(-s / 2, -s / 2, s, s, s * 0.08)} fill={INK.seal} />
    <text y={s * 0.17} textAnchor="middle" fontFamily='"Noto Sans CJK SC"' fontWeight={900} fontSize={s * 0.5} fill={INK.paper}>{text}</text>
  </g>
);

/** 水墨版主角：墨团头 + 两只白眼 + 朱红天线点 + 05 印章。x,y = 头中心。eyes = 0..1 睁眼 */
export const InkHero: React.FC<{ x: number; y: number; s?: number; eyes?: number; splat?: number; seed?: number }> = ({ x, y, s = 1, eyes = 1, splat = 0, seed = 2 }) => (
  <g>
    <Scaled x={x} y={y} s={s}>
      <InkStroke pts={[[-130, 70], [-60, 110], [0, 118], [70, 110], [130, 70]]} w={26} tone={INK.mid} />
      <InkBlot x={0} y={0} r={110} seed={seed} />
      {splat > 0 && <InkSplatter x={0} y={0} r={190} n={24} seed={seed + 5} grow={splat} />}
      {splat > 0 && [-60, -10, 40, 80].map((dx, i) => <InkStroke key={i} pts={[[dx, 80], [dx + 3, 80 + 60 * splat * (1 + (i % 2)) ]]} w={12} tone={INK.ink} taper={0.6} />)}
      <path d={`M0 -112Q-8 -150 4 -178`} fill="none" stroke={INK.ink} strokeWidth={5} />
    </Scaled>
  </g>
);
/** 水墨主角的“页面之上”部分（白眼、朱红点、印章），放在 InkPage 的 over 里，参数与 InkHero 相同 */
export const InkHeroMarks: React.FC<{ x: number; y: number; s?: number; eyes?: number; seal?: boolean }> = ({ x, y, s = 1, eyes = 1, seal = true }) => (
  <Scaled x={x} y={y} s={s}>
    {[-38, 38].map((ex) => <g key={ex}><path d={ell(ex, -6, 22, 26 * Math.max(0.08, eyes))} fill={INK.paper} />{eyes > 0.3 && <circle cx={ex + 6} cy={0} r={11} fill={INK.ink} />}</g>)}
    <circle cx={4} cy={-186} r={13} fill={INK.seal} />
    {seal && <Seal x={150} y={110} s={54} />}
  </Scaled>
);
