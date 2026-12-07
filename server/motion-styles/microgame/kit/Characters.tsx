// 两个原创角色（主舞台画风，正面视图）：主角“05 号见习宇航员”和主持人“秒表头”。
// 局部坐标：脚底 (0,0)，向上为负 y。放在 <Scaled x y s> 里或直接给 x/y/s。
import React from "react";
import { P } from "./theme";
import { Scaled } from "./Shot";
import { Part, Tube, Line, Dot, circ, ell, rrect, poly, smooth, limb, ik } from "./toon";
import { TAU } from "./motion";

type Pt = [number, number];
type Arm = [number, number] | [number, number, number];
const arcD = (cx: number, cy: number, r: number, a0: number, a1: number) =>
  `M${cx + Math.cos(a0) * r} ${cy + Math.sin(a0) * r}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${cx + Math.cos(a1) * r} ${cy + Math.sin(a1) * r}`;

// ───────────────────────── 主角 ─────────────────────────
export const HERO_POSE = {
  stand: { a: [-0.18, 0.25], b: [0.18, -0.25] },
  pump: { a: [-0.55, 1.2], b: [0.55, -1.2] },
  pumpDn: { a: [-0.12, 0.5], b: [0.12, -0.5] },
  salute: { a: [-58, -206, -1], b: [0.18, -0.25] },
  jump: { a: [-2.5, 0.35], b: [2.5, -0.35] },
  proud: { a: [-0.9, 2.1], b: [0.9, -2.1] },
  reach: { a: [-0.3, 0.3], b: [1.9, -0.1] },
  panic: { a: [-2.2, -0.6], b: [2.2, 0.6] },
  pull: { a: [-2.8, 0.2], b: [2.8, -0.2] },
} as const satisfies Record<string, { a: Arm; b: Arm }>;
export type HeroPose = keyof typeof HERO_POSE;
export type HeroFace = "neutral" | "happy" | "proud" | "determined" | "panic" | "oh" | "ah";
export type HeroProps = {
  x?: number; y?: number; s?: number; flip?: boolean; rot?: number;
  pose?: HeroPose; face?: HeroFace;
  /** 自定义手臂：[肩角, 肘角] 或 [目标x, 目标y, 弯向±1]（局部坐标） */
  arms?: { a?: Arm; b?: Arm };
  /** 天线摆角（弧度），每个动作给一次衰减的摆动：ant = sin(dt*26)*exp(-dt*6)*0.5 */
  ant?: number; look?: [number, number];
  /** 胸牌字（默认 05，这是跨媒介保留的三个记号之一） */
  badge?: string;
};
export const HR = 62, HY = -178;

const HeroFaceG: React.FC<{ face: HeroFace; look: [number, number] }> = ({ face, look }) => {
  const fx = 0, fy = HY + 6, ey = fy - 4;
  const eyes: Pt[] = [[fx - 18, 1], [fx + 18, 1]];
  const mx = fx, my = fy + 22;
  const fr: Pt[] = [[fx - 46, fy + 2], [fx - 40, fy - 30], [fx - 8, fy - 48], [fx + 30, fy - 40], [fx + 46, fy - 8], [fx + 36, fy - 20], [fx + 22, fy - 24], [fx + 10, fy - 18], [fx - 6, fy - 26], [fx - 22, fy - 20], [fx - 36, fy - 8]];
  return (
    <g>
      <Part d={circ(fx, fy, 44)} fill={P.skin} shade={P.skinD} sh={6} />
      <Part d={ell(fx - 4, HY - 46, 28, 13)} fill={P.hair} shade={P.hairD} sh={4} />
      <Part d={smooth(fr)} fill={P.hair} shade={P.hairD} sh={5} />
      {eyes.map(([ex], i) => {
        const side = i === 0 ? 1 : -1;
        if (face === "happy" || face === "proud") return <Line key={i} pts={[[ex - 9, ey + 3], [ex, ey - 6], [ex + 9, ey + 3]]} px={5} />;
        if (face === "ah") return <g key={i}><Line pts={[[ex - 10, ey + 2], [ex + 10, ey + 2]]} px={5} /><Line pts={[[ex - 9 * side, ey - 8], [ex + 8 * side, ey - 4]]} px={4} /></g>;
        const big = face === "panic" ? 1.25 : 1, rx = 10 * big, ry = 13 * big, pr = face === "panic" ? 4 : 7.5;
        const bt = face === "determined" ? 0.35 : face === "panic" ? -0.35 : 0, by = ey - ry - 7 - (face === "panic" ? 5 : 0);
        return (
          <g key={i}>
            <Part d={ell(ex, ey, rx, ry)} fill={P.white} lw={4} />
            <Dot x={ex + 2 + look[0] * 3} y={ey + 2 + look[1] * 3} r={pr} col={P.ink} />
            <Dot x={ex - 1 + look[0] * 3} y={ey - 3 + look[1] * 3} r={2.6} col={P.white} />
            <Line pts={[[ex - 8, by - bt * 10 * side], [ex + 8, by + bt * 10 * side]]} px={5} />
          </g>
        );
      })}
      {[[fx - 26, fy + 14], [fx + 26, fy + 14]].map(([cx, cy], i) => (
        <g key={i}><Dot x={cx} y={cy} r={8} col={P.blush} opacity={0.55} /><Dot x={cx - 5} y={cy - 2} r={1.8} col={P.skinD} /><Dot x={cx + 1} y={cy + 1} r={1.8} col={P.skinD} /><Dot x={cx + 6} y={cy - 3} r={1.8} col={P.skinD} /></g>
      ))}
      {face === "neutral" && <Line pts={[[mx - 7, my], [mx, my + 3], [mx + 7, my]]} px={4.5} />}
      {(face === "happy" || face === "proud") && (
        <Part d={`M${mx - 14} ${my - 3}Q${mx} ${my + 20} ${mx + 14} ${my - 3}Z`} fill="#8a1f3a" lw={4.5}><path d={ell(mx + 2, my + 9, 7, 4)} fill="#ff7a8a" /></Part>
      )}
      {face === "determined" && <g><Line pts={[[mx - 10, my + 2], [mx + 8, my - 1]]} px={4.5} /><Part d={ell(mx + 9, my + 3, 4.5, 5)} fill="#ff7a8a" lw={3} /></g>}
      {face === "panic" && <Part d={rrect(mx - 11, my - 6, 22, 18, 7)} fill="#8a1f3a" lw={4.5} />}
      {face === "ah" && <Part d={ell(mx, my + 2, 7, 9)} fill="#8a1f3a" lw={4.5} />}
      {face === "oh" && <Part d={ell(mx, my + 2, 5, 6)} fill="#8a1f3a" lw={4} />}
    </g>
  );
};

/** 主角：圆头盔、弹簧天线 + 橙球（情绪表，每个动作弹一下）、胸牌“05”。这三个记号在每种媒介里都要保留 */
export const Hero: React.FC<HeroProps> = ({ x = 0, y = 0, s = 1, flip, rot, pose = "stand", face = "neutral", arms, ant = 0, look = [0, 0], badge = "05" }) => {
  const ps = HERO_POSE[pose];
  const A = (arms?.a ?? ps.a) as Arm, B = (arms?.b ?? ps.b) as Arm;
  const hop = pose === "jump" ? -12 : 0;
  const shoulderY = -112;
  const L2 = (sx: number, a: Arm) => (a.length === 3 ? ik(sx, shoulderY, 32, 30, a[0], a[1], a[2]) : limb(sx, shoulderY, 32, 30, a[0], a[1]));
  const armA = L2(-50, A), armB = L2(50, B);
  const top = HY - HR, bx = Math.sin(ant) * 40, by = top - Math.cos(ant) * 40;
  const spring: Pt[] = [];
  for (let i = 0; i <= 9; i++) { const u = i / 9; spring.push([bx * u * u + (i % 2 ? 6 : -6) * (i > 0 && i < 9 ? 1 : 0), top - 8 + (by - top + 8) * u]); }
  const tw = 54;
  const drawArm = (L: ReturnType<typeof limb>, k: number) => (
    <g key={k}><Tube pts={[L[0], L[1], L[2]]} w={25} fill={P.suit} /><Part d={circ(L[2][0], L[2][1], 15)} fill={P.orange} shade={P.orangeD} sh={4} /></g>
  );
  return (
    <Scaled x={x} y={y} s={s} flip={flip} rot={rot}>
      <Part d={rrect(-64, -140, 128, 96, 18)} fill={P.orange} shade={P.orangeD} sh={6} />
      {[-24, 24].map((lx) => (
        <g key={lx}>
          <Part d={rrect(lx - 17, -56 + hop, 34, 44, 12)} fill={P.suit} shade={P.suitD} sh={6} />
          <Part d={rrect(lx - 22, -22 + hop, 44, 24, 11)} fill={P.orange} shade={P.orangeD} sh={5} />
        </g>
      ))}
      <Part d={smooth([[-tw, -124], [tw, -124], [tw + 8, -54], [4, -40], [-tw - 8, -54]])} fill={P.suit} shade={P.suitD} sh={9} />
      <Part d={`M${-tw - 6} -66L${tw + 6} -66L${tw + 8} -52Q0 -40 ${-tw - 8} -52Z`} fill={P.gray} shade={P.grayD} sh={4} />
      <Part d={rrect(-34, -112, 40, 30, 8)} fill={P.orange} shade={P.orangeD} sh={4} lw={5} />
      <text x={-14} y={-89} fontFamily='"Noto Sans CJK SC"' fontWeight={900} fontSize={22} fill={P.white} textAnchor="middle" transform={flip ? "translate(-28 0) scale(-1 1) translate(28 0)" : undefined}>{badge}</text>
      <Dot x={28} y={-100} r={5} col={P.cyan} /><Dot x={28} y={-86} r={5} col={P.red} />
      <Part d={ell(0, -124, 50, 15)} fill={P.cyan} shade={P.cyanD} sh={5} />
      {/* 天线 */}
      <Part d={rrect(-9, top - 8, 18, 12, 4)} fill={P.gray} shade={P.grayD} sh={3} />
      <Line pts={spring} px={4.5} />
      <Part d={circ(bx, by - 8, 13)} fill={P.orange} shade={P.orangeD} sh={5}><circle cx={bx - 4} cy={by - 13} r={3.5} fill="rgba(255,255,255,.8)" /></Part>
      {/* 头盔 + 脸 */}
      <circle cx={0} cy={HY} r={HR} fill="rgba(40,70,120,.10)" />
      <clipPath id="hero-helmet"><circle cx={0} cy={HY} r={HR - 3} /></clipPath>
      <g clipPath="url(#hero-helmet)"><HeroFaceG face={face} look={look} /></g>
      <circle cx={0} cy={HY} r={HR} fill="rgba(170,240,255,.16)" />
      <path d={arcD(0, HY, HR - 11, Math.PI * 1.08, Math.PI * 1.42)} fill="none" stroke="rgba(255,255,255,.85)" strokeWidth={7} strokeLinecap="round" />
      <Dot x={-18} y={HY - 50} r={4.5} col="rgba(255,255,255,.9)" />
      <path d={arcD(0, HY, HR - 8, Math.PI * 0.15, Math.PI * 0.4)} fill="none" stroke="rgba(255,255,255,.35)" strokeWidth={5} strokeLinecap="round" />
      <Part d={circ(0, HY, HR)} fill="none" />
      <path d={`M-50 -124A50 15 0 0 0 50 -124`} fill="none" stroke={P.ink} strokeWidth={7 / s} />
      {drawArm(armA, 0)}{drawArm(armB, 1)}
    </Scaled>
  );
};

// ───────────────────────── 主持人（秒表头）─────────────────────────
export const HOST_POSE = {
  idle: { a: [-0.25, 0.35], b: [0.25, -0.35] },
  present: { a: [-0.3, 0.4], b: [1.35, 0.35] },
  slap: { a: [-0.4, 0.5], b: [14, -452, 1] },
  shout: { a: [-1.5, 1.9], b: [1.7, 0.1] },
  facepalm: { a: [-0.3, 0.5], b: [-20, -350, 1] },
  serious: { a: [-0.1, 0.12], b: [0.1, -0.12] },
  cheer: { a: [-2.6, -0.2], b: [2.6, 0.2] },
  point: { a: [-0.3, 0.4], b: [1.55, 0.05] },
  press: { a: [-0.3, 0.4], b: [0.6, 0.5] },
} as const satisfies Record<string, { a: Arm; b: Arm }>;
export type HostPose = keyof typeof HOST_POSE;
export type HostFace = "grin" | "cheer" | "shout" | "facepalm" | "serious" | "sly" | "wink";
export type HostProps = {
  x?: number; y?: number; s?: number; flip?: boolean;
  pose?: HostPose; face?: HostFace;
  /** 秒针角度（弧度，0 = 12 点）。每拍走一格：hand = 拍号 * TAU/12；停住 = 最强的情绪手段 */
  hand?: number;
  /** 表冠按钮按下 0..1（拍表冠 = 开始一关） */
  press?: number; look?: [number, number];
};
const HYt = -330, RT = 100;

/** 白手套（主持人、按钮特写共用）。a = 朝向（弧度） */
export const WhiteGlove: React.FC<{ x: number; y: number; a?: number; s?: number; flip?: boolean }> = ({ x, y, a = 0, s = 1, flip }) => (
  <Scaled x={x} y={y} s={s} flip={flip} rot={-a}>
    <Part d={poly([[-11, -16], [11, -16], [14, -4], [-14, -4]])} fill={P.white} shade={P.dialD} sh={3} lw={5} />
    <Part d={smooth([[-16, 0], [-10, -6], [10, -6], [18, 2], [20, 18], [12, 30], [-8, 30], [-18, 18]])} fill={P.white} shade={P.dialD} sh={4} lw={5} />
    <Part d={ell(-19, 10, 7, 11, 0.5)} fill={P.white} shade={P.dialD} sh={3} lw={5} />
    <Line pts={[[-4, 18], [-4, 28]]} px={3.5} /><Line pts={[[5, 18], [5, 28]]} px={3.5} />
  </Scaled>
);

const Stopwatch: React.FC<{ face: HostFace; hand: number; press: number; look: [number, number] }> = ({ face, hand, press, look }) => {
  const cx = 0, ex = [cx - 30, cx + 30], ey = HYt - 16, my = HYt + 30, L = 58;
  const ticks = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU, big = i % 3 === 0, r1 = big ? 60 : 66; return <Line key={i} pts={[[cx + Math.sin(a) * r1, HYt - Math.cos(a) * r1], [cx + Math.sin(a) * 74, HYt - Math.cos(a) * 74]]} px={big ? 6 : 3.5} />; });
  const bl = face === "shout" ? -14 : face === "serious" ? 6 : face === "sly" ? 4 : -2;
  return (
    <g>
      <Part d={ell(0, HYt - RT - 44, 20, 17) + ell(0, HYt - RT - 44, 11, 9)} rule="evenodd" fill={P.gold} shade={P.goldD} sh={4} />
      <Part d={rrect(-12, HYt - RT - 20, 24, 24, 4)} fill={P.gold} shade={P.goldD} sh={4} />
      <Part d={rrect(-24, HYt - RT - 34 + press * 10, 48, 18, 7)} fill={P.goldL} shade={P.gold} sh={4} />
      <g transform={`translate(0 ${HYt}) rotate(${(0.72 * 180) / Math.PI})`}><Part d={rrect(-9, -RT - 16, 18, 20, 4)} fill={P.gold} shade={P.goldD} sh={3} /></g>
      <Part d={ell(0, HYt, RT, RT)} fill={P.gold} shade={P.goldD} sh={10}>
        <path d={arcD(0, HYt, RT - 12, Math.PI * 1.1, Math.PI * 1.45)} fill="none" stroke="rgba(255,255,255,.7)" strokeWidth={9} strokeLinecap="round" />
      </Part>
      <Part d={ell(cx, HYt, 80, 80)} fill={P.dial} shade={P.dialD} sh={7} />
      {ticks}
      {ex.map((x, i) => {
        if (face === "grin" || face === "cheer") return <Line key={i} pts={[[x - 13, ey + 4], [x, ey - 10], [x + 13, ey + 4]]} px={6.5} />;
        if (face === "wink" && i === 1) return <Line key={i} pts={[[x - 12, ey], [x + 12, ey]]} px={6.5} />;
        if (face === "facepalm") return <Line key={i} pts={[[x - 12, ey + 2], [x + 12, ey + 2]]} px={6} />;
        const ry2 = face === "serious" ? 12 : face === "shout" ? 22 : 19, rx2 = face === "shout" ? 13 : 12;
        return (
          <g key={i}>
            <Part d={ell(x, ey, rx2, ry2)} fill={P.ink} lw={2} />
            <Dot x={x - 4 + look[0] * 3} y={ey - ry2 * 0.45 + look[1] * 2} r={4.5} col={P.white} />
            {face === "serious" && <><rect x={x - 16} y={ey - 24} width={32} height={14} fill={P.dial} /><Line pts={[[x - 15, ey - 9], [x + 15, ey - 9]]} px={6} /></>}
          </g>
        );
      })}
      {face !== "serious" && ex.map((x, i) => { const d = i ? 1 : -1; return <Line key={"b" + i} pts={[[x - 13, ey - 32 + (face === "sly" ? d * 5 : 0) + bl * 0.3], [x + 13, ey - 32 - (face === "sly" ? d * 5 : 0) + bl * 0.3 - d * (face === "shout" ? 4 : 0)]]} px={6} />; })}
      {(face === "grin" || face === "cheer" || face === "sly" || face === "wink") && (() => {
        const w = face === "sly" ? 26 : 40;
        return <Part d={`M${cx - w} ${my - 6}Q${cx} ${my + (face === "sly" ? 18 : 42)} ${cx + w} ${my - 6}Z`} fill="#7a1030" lw={6}><rect x={cx - 50} y={my - 10} width={100} height={11} fill={P.white} /><path d={ell(cx + 4, my + 26, 18, 10)} fill="#ff5a7a" /></Part>;
      })()}
      {face === "shout" && <Part d={ell(cx, my + 8, 30, 26)} fill="#7a1030" lw={6}><rect x={cx - 40} y={my - 22} width={80} height={10} fill={P.white} /><path d={ell(cx, my + 26, 18, 10)} fill="#ff5a7a" /></Part>}
      {face === "serious" && <Line pts={[[cx - 22, my + 6], [cx + 22, my + 6]]} px={6} />}
      {face === "facepalm" && <Line pts={[[cx - 20, my + 12], [cx, my + 4], [cx + 20, my + 12]]} px={6} />}
      <Line pts={[[cx - Math.sin(hand) * 14, HYt + Math.cos(hand) * 14], [cx + Math.sin(hand) * L, HYt - Math.cos(hand) * L]]} px={4.5} col={P.red} />
      <Part d={circ(cx, HYt, 8)} fill={P.red} shade={P.redD} sh={2} lw={4} />
      <clipPath id="host-dial"><path d={ell(cx, HYt, 80, 80)} /></clipPath>
      <path clipPath="url(#host-dial)" d={poly([[cx - 90, HYt - 40], [cx - 40, HYt - 90], [cx - 20, HYt - 90], [cx - 90, HYt - 20]])} fill="rgba(255,255,255,.28)" />
    </g>
  );
};

/** 主持人：秒表头（表盘是脸，红秒针是指针也是鼻子），品红亮片外套、白手套。拍自己的表冠开始每一关 */
export const Host: React.FC<HostProps> = ({ x = 0, y = 0, s = 1, flip, pose = "idle", face = "grin", hand = 0, press = 0, look = [0, 0] }) => {
  const ps = HOST_POSE[pose];
  const arm = (side: number, A: Arm) => {
    const sx = side < 0 ? -60 : 60;
    const Lb = A.length === 3 ? ik(sx, -212, 58, 54, A[0], A[1], A[2]) : limb(sx, -212, 58, 54, A[0], A[1]);
    return <g key={side}><Tube pts={[Lb[0], Lb[1], Lb[2]]} w={20} fill={P.mag} /><WhiteGlove x={Lb[2][0]} y={Lb[2][1]} a={Lb[3]} s={1.05} flip={side < 0} /></g>;
  };
  const jw = 62;
  const seq = Array.from({ length: 40 }, (_, i) => <circle key={i} cx={-60 + ((i * 37) % 120)} cy={-222 + ((i * 53) % 110)} r={i % 3 ? 2.2 : 1.6} fill={i % 3 ? "rgba(255,190,230,.55)" : "rgba(255,255,255,.8)"} />);
  return (
    <Scaled x={x} y={y} s={s} flip={flip}>
      <Part d={poly([[-40, -140], [40, -140], [34, -70], [8, -92], [0, -80], [-8, -92], [-34, -70]])} fill={P.magD} />
      {[-22, 22].map((bx) => {
        const toe = bx < 0 ? -0.35 : 0.35;
        return (
          <g key={bx}>
            <Line pts={[[bx, -118], [bx, -20]]} px={18} /><Line pts={[[bx, -118], [bx, -20]]} px={11} col={P.black} />
            <Part d={smooth([[bx - 26 + toe * 10, -2], [bx - 22 + toe * 8, -26], [bx + 6 + toe * 16, -30], [bx + 30 + toe * 22, -14], [bx + 30 + toe * 22, 2], [bx - 24 + toe * 10, 4]])} fill={P.white} shade={P.dialD} sh={5}>
              <rect x={bx - 40} y={-8} width={120} height={14} fill={P.red} /><circle cx={bx + toe * 14} cy={-18} r={5} fill={P.cyan} />
            </Part>
          </g>
        );
      })}
      <Part d={smooth([[-jw, -226], [jw, -226], [jw * 0.82, -120], [0, -108], [-jw * 0.82, -120]])} fill={P.mag} shade={P.magD} sh={9}>{seq}</Part>
      <Part d={poly([[-22, -226], [22, -226], [0, -150]])} fill={P.white} shade={P.dialD} sh={3} lw={5} />
      <Part d={poly([[-24, -226], [-42, -226], [-30, -170], [-4, -140]])} fill={P.cyan} shade={P.cyanD} sh={3} lw={5} />
      <Part d={poly([[24, -226], [42, -226], [30, -170], [4, -140]])} fill={P.cyan} shade={P.cyanD} sh={3} lw={5} />
      <Part d={"M0 -214L-26 -228L-26 -198Z M0 -214L26 -228L26 -198Z"} fill={P.black} lw={5} />
      <Part d={circ(0, -213, 6)} fill={P.black} lw={4} />
      <Dot x={0} y={-176} r={4} col={P.gold} /><Dot x={0} y={-156} r={4} col={P.gold} />
      <Part d={rrect(-14, -236, 28, 14, 4)} fill={P.goldD} lw={5} />
      <Stopwatch face={face} hand={hand} press={press} look={look} />
      {arm(-1, ps.a as Arm)}{arm(1, ps.b as Arm)}
    </Scaled>
  );
};
