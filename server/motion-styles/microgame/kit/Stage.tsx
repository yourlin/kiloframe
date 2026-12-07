// 主持人舞台（“家”）：放射背景、舞台光、地板、灯牌、中央电视（画中画）、讲台大红按钮、彩纸。
// 横屏照旧版 1920×1080 的位置；竖屏（1080×1920）电视改成 9:16 的竖屏，推进后正好满屏。
import React from "react";
import { P, FONT } from "./theme";
import { Layer, useDesign } from "./Shot";
import { Part, Line, Outlined, circ, ell, rrect, poly } from "./toon";
import { Host, Hero, HostProps, HeroProps } from "./Characters";
import { LivesBoard, StageBadge, Stamp } from "./Hud";
import { lerp, mulberry, TAU, useT } from "./motion";

export type StageLayout = {
  tv: { cx: number; cy: number; w: number; h: number };
  marquee: { x: number; y: number; w: number; h: number; size: number };
  lives: { x: number; y: number; s: number };
  badge: { x: number; y: number; s: number };
  host: { x: number; y: number; s: number };
  hero: { x: number; y: number; s: number };
  podium: { x: number; y: number; s: number };
  floorY: number; sun: { x: number; y: number };
  fuse: { x0: number; x1: number; y: number };
  command: { x: number; y: number; k: number; tagX: number; tagY: number };
  caption: { y: number; gameY: number; size: number };
};

/** 舞台各件的位置（设计画布像素） */
export const useStageLayout = (): StageLayout => {
  const { W, H, portrait } = useDesign();
  if (!portrait)
    return {
      tv: { cx: 960, cy: 500, w: 768, h: 432 }, marquee: { x: 960, y: 140, w: 1060, h: 150, size: 66 },
      lives: { x: 1460, y: 270, s: 1 }, badge: { x: 60, y: 70, s: 1 }, host: { x: 330, y: 1000, s: 1.3 },
      hero: { x: 1220, y: 1000, s: 1.35 }, podium: { x: 1600, y: 1000, s: 1 }, floorY: 860, sun: { x: 960, y: 470 },
      fuse: { x0: 150, x1: 1700, y: 1022 }, command: { x: 960, y: 560, k: 1, tagX: 60, tagY: 100 },
      caption: { y: 930, gameY: 900, size: 50 },
    };
  return {
    tv: { cx: 540, cy: 840, w: 450, h: 800 }, marquee: { x: 540, y: 135, w: 1000, h: 130, size: 54 },
    lives: { x: 700, y: 228, s: 0.85 }, badge: { x: 30, y: 228, s: 0.9 }, host: { x: 230, y: 1840, s: 1.1 },
    hero: { x: 600, y: 1840, s: 1.15 }, podium: { x: 870, y: 1840, s: 0.85 }, floorY: 1520, sun: { x: 540, y: 820 },
    fuse: { x0: 70, x1: W - 170, y: H - 80 }, command: { x: 540, y: 900, k: 0.62, tagX: 40, tagY: 110 },
    caption: { y: H - 300, gameY: H - 220, size: 48 },
  };
};

/** 推进电视的摄像机：u = 0 舞台全景 → 1 电视屏幕满屏。包住整台舞台（含屏幕） */
export const TVCam: React.FC<{ u: number; children?: React.ReactNode }> = ({ u, children }) => {
  const { W, H } = useDesign();
  const { tv } = useStageLayout();
  const z = lerp(1, W / tv.w, u), px = tv.cx, py = lerp(tv.cy, H / 2, u);
  return <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "0 0", transform: `translate(${px}px, ${py}px) scale(${z}) translate(${-tv.cx}px, ${-tv.cy}px)` }}>{children}</div>;
};

/** 放射背景：28 瓣，每秒转 0.12 弧度；中心品红径向光。dark = 灯灭 */
export const Sunburst: React.FC<{ t: number; dark?: boolean; n?: number; ground?: string; ray?: string }> = ({ t, dark, n = 28, ground = P.deep, ray = P.ray }) => {
  const { W, H } = useDesign();
  const { sun } = useStageLayout();
  if (dark) return <rect x={-400} y={-400} width={W + 800} height={H + 800} fill={P.dark} />;
  const rot = t * 0.12, R = 2600;
  let d = "";
  for (let i = 0; i < n; i += 2) {
    const a0 = rot + (i / n) * TAU, a1 = rot + ((i + 1) / n) * TAU;
    d += `M${sun.x} ${sun.y}L${sun.x + Math.cos(a0) * R} ${sun.y + Math.sin(a0) * R}L${sun.x + Math.cos(a1) * R} ${sun.y + Math.sin(a1) * R}Z`;
  }
  return (
    <g>
      <defs>
        <radialGradient id="mg-sunglow" cx={sun.x} cy={sun.y} r={1300} fx={sun.x} fy={sun.y} gradientUnits="userSpaceOnUse">
          <stop offset={100 / 1300} stopColor="rgba(255,60,160,.35)" /><stop offset={1} stopColor="rgba(20,4,50,.6)" />
        </radialGradient>
      </defs>
      <rect x={-400} y={-400} width={W + 800} height={H + 800} fill={ground} />
      <path d={d} fill={ray} />
      <rect x={-400} y={-400} width={W + 800} height={H + 800} fill="url(#mg-sunglow)" />
    </g>
  );
};

/** 舞台光：两束粉/青摇摆光（叠加混合）。dark 时只剩 spotX 上方的一束顶光 */
export const Spots: React.FC<{ t: number; dark?: boolean; spotX?: number }> = ({ t, dark, spotX }) => {
  const { W, H, portrait } = useDesign();
  const fy = useStageLayout().floorY;
  const bottom = fy + 150;
  if (dark) {
    const x = spotX ?? W / 2;
    return (
      <g style={{ mixBlendMode: "screen" }}>
        <defs><linearGradient id="mg-topspot" x1={0} y1={0} x2={0} y2={bottom} gradientUnits="userSpaceOnUse"><stop offset={0} stopColor="rgba(255,240,200,.28)" /><stop offset={1} stopColor="rgba(255,240,200,.05)" /></linearGradient></defs>
        <path d={poly([[x - 60, -20], [x + 60, -20], [x + 260, bottom], [x - 260, bottom]])} fill="url(#mg-topspot)" />
        <path d={ell(x, bottom - 5, 270, 40)} fill="rgba(255,240,200,.18)" />
      </g>
    );
  }
  const beams: [number, number, string][] = portrait ? [[80, 300, "255,120,200"], [W - 80, W - 300, "120,220,255"]] : [[120, 520, "255,120,200"], [1800, 1380, "120,220,255"]];
  return (
    <g style={{ mixBlendMode: "screen" }}>
      {beams.map(([x0, x1, c], i) => {
        const sw = Math.sin(t * 0.9 + x0) * 90, xb = x1 + sw;
        return (
          <g key={i}>
            <defs><linearGradient id={`mg-beam${i}`} x1={x0} y1={0} x2={xb} y2={bottom} gradientUnits="userSpaceOnUse"><stop offset={0} stopColor={`rgba(${c},.20)`} /><stop offset={1} stopColor={`rgba(${c},0)`} /></linearGradient></defs>
            <path d={poly([[x0 - 40, -20], [x0 + 40, -20], [xb + 220, bottom], [xb - 220, bottom]])} fill={`url(#mg-beam${i})`} />
          </g>
        );
      })}
      {H > 0 && null}
    </g>
  );
};

/** 地板：透视格线 + 品红椭圆台 + 地平线 */
export const StageFloor: React.FC = () => {
  const { W, H } = useDesign();
  const fy = useStageLayout().floorY, cx = W / 2;
  const lines: React.ReactNode[] = [];
  for (let i = -12; i <= 12; i++) lines.push(<path key={i} d={`M${cx + i * 60} ${fy}L${cx + i * 260} ${fy + 240}`} />);
  for (const dy of [40, 100, 180]) lines.push(<path key={"h" + dy} d={`M-50 ${fy + dy}L${W + 50} ${fy + dy}`} />);
  const rx = W * 0.43;
  return (
    <g>
      <rect x={-50} y={fy} width={W + 100} height={H - fy + 100} fill={P.floor} />
      <g stroke={P.floorLine} strokeWidth={3} opacity={0.5}>{lines}</g>
      <Part d={ell(cx, fy + 40, rx, 70)} fill={P.mag} shade={P.magD} sh={10} lw={8} />
      <Part d={ell(cx, fy + 34, rx - 60, 56)} fill="#ff4fa0" lw={5} stroke={P.magD} />
      <Line pts={[[-50, fy + 2], [W + 50, fy + 2]]} px={7} />
    </g>
  );
};

/** 顶部灯牌：品红框、深色底、追逐灯泡（每秒 8 步，每 3 个灭 1 个）、逐字点亮的标题。lit = 0..1 点亮进度 */
export const Marquee: React.FC<{ t: number; text: string; lit?: number; sub?: string }> = ({ t, text, lit = 1, sub }) => {
  const { x, y, w, h, size } = useStageLayout().marquee;
  const nb = 34, W2 = w - 30, H2 = h - 30, per = 2 * (W2 + H2);
  const bulbs = Array.from({ length: nb }, (_, i) => {
    let d = (i / nb) * per, bx: number, by: number;
    if (d < W2) { bx = x - W2 / 2 + d; by = y - H2 / 2; } else if ((d -= W2) < H2) { bx = x + W2 / 2; by = y - H2 / 2 + d; } else if ((d -= H2) < W2) { bx = x + W2 / 2 - d; by = y + H2 / 2; } else { d -= W2; bx = x - W2 / 2; by = y + H2 / 2 - d; }
    const on = (i + Math.floor(t * 8)) % 3 !== 0;
    return <g key={i}>{on && <circle cx={bx} cy={by} r={15} fill="rgba(255,230,120,.25)" />}<circle cx={bx} cy={by} r={7} fill={on ? "#fff3a0" : "#b3602a"} /></g>;
  });
  const chars = Array.from(text);
  const n = Math.floor(chars.length * Math.max(0, Math.min(1, lit)) + 1e-6);
  // 按字符宽度估算（中文 1em，拉丁 0.62em）逐字排开
  const cw = (c: string) => (/[　-鿿＀-￯]/.test(c) ? 1 : c === " " ? 0.35 : 0.64) * size;
  // 字少时放大到灯牌内框高度的 0.62，字多时缩到放得下
  const total = chars.reduce((a, c) => a + cw(c), 0), fit = Math.min((w - 110) / total, ((h - 44) * 0.62) / size);
  let cx0 = x - (total * fit) / 2;
  return (
    <g>
      <Part d={rrect(x - w / 2, y - h / 2, w, h, 34)} fill={P.mag} shade={P.magD} sh={10} lw={9} />
      <Part d={rrect(x - w / 2 + 22, y - h / 2 + 22, w - 44, h - 44, 20)} fill={P.night} lw={6} />
      {bulbs}
      {chars.map((c, i) => {
        const ww = cw(c) * fit, on = i < n, px = cx0 + ww / 2; cx0 += ww;
        return <Outlined key={i} text={c} x={px} y={y + 4} size={size * fit} base="middle" lw={10} fill={on ? "#fff6c8" : "#4a2a6a"} stroke={on ? P.ink : "#1e0c3a"} glow={on ? "#ffd84a" : undefined} />;
      })}
      {sub && <Outlined text={sub} x={x} y={y + h / 2 + 36} size={34} weight={FONT.round} base="middle" lw={8} fill={P.gold} ls={6} />}
    </g>
  );
};

/** 电视机身（金色、喇叭格、红青旋钮、支架）。屏幕内容由 TVScreen 放 */
export const TVSet: React.FC = () => {
  const { tv, floorY } = useStageLayout();
  const { cx, cy, w, h } = tv;
  const bot = cy + h / 2;
  return (
    <g>
      <Part d={poly([[cx - 120, bot + 30], [cx + 120, bot + 30], [cx + 170, floorY + 20], [cx - 170, floorY + 20]])} fill={P.vio} shade={P.vioD} sh={10} lw={8} />
      <Part d={rrect(cx - w / 2 - 56, cy - h / 2 - 50, w + 112, h + 120, 52)} fill={P.gold} shade={P.goldD} sh={14} lw={9}>
        <path d={`M${cx - w / 2 - 20} ${cy - h / 2 - 22}L${cx + w / 2 - 60} ${cy - h / 2 - 22}`} stroke="rgba(255,255,255,.55)" strokeWidth={10} strokeLinecap="round" />
      </Part>
      {Array.from({ length: 9 }, (_, i) => <Line key={i} pts={[[cx - 200 * (w / 768) + i * 22, bot + 34], [cx - 200 * (w / 768) + i * 22, bot + 52]]} px={5} col={P.goldD} />)}
      <Part d={circ(cx + w / 2 - 164, bot + 42, 16)} fill={P.red} shade={P.redD} sh={3} lw={5} />
      <Part d={circ(cx + w / 2 - 104, bot + 42, 16)} fill={P.cyan} shade={P.cyanD} sh={3} lw={5} />
      <Part d={rrect(cx - w / 2 - 14, cy - h / 2 - 14, w + 28, h + 28, 26)} fill={P.ink} lw={4} />
    </g>
  );
};

/** 电视屏幕：children 是一个完整的全画布镜头（游戏画面），自动缩小放进屏幕；没有就是暗屏 */
export const TVScreen: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { W, H } = useDesign();
  const { tv } = useStageLayout();
  const k = tv.w / W;
  return (
    <div style={{ position: "absolute", left: tv.cx - tv.w / 2, top: tv.cy - tv.h / 2, width: tv.w, height: tv.h, borderRadius: 16, overflow: "hidden", background: "#10082a" }}>
      {children && <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${k})`, transformOrigin: "0 0" }}>{children}</div>}
      <svg width={tv.w} height={tv.h} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={poly([[0, 0], [tv.w * 0.39, 0], [tv.w * 0.16, tv.h], [0, tv.h]])} fill="rgba(255,255,255,.08)" />
      </svg>
    </div>
  );
};

/** 讲台 + 大红按钮。press = 0..1 按下；label = 讲台正面的大字 */
export const Podium: React.FC<{ press?: number; label?: string }> = ({ press = 0, label = "5" }) => {
  const { x, y, s } = useStageLayout().podium;
  const pr = press;
  return (
    <g transform={`translate(${x} ${y}) scale(${s}) translate(${-x} ${-y})`}>
      <Part d={poly([[x - 130, y], [x + 130, y], [x + 100, y - 250], [x - 100, y - 250]])} fill={P.vio} shade={P.vioD} sh={10} lw={8} />
      <Part d={rrect(x - 124, y - 280, 248, 44, 14)} fill={P.gold} shade={P.goldD} sh={6} lw={8} />
      <Outlined text={label} x={x} y={y - 110} size={120} base="middle" lw={12} fill={P.gold} />
      <Part d={ell(x, y - 286, 96, 26)} fill="#8a8aa0" shade="#5a5a70" sh={4} lw={8} />
      <Part d={`M${x - 76} ${y - 300 + pr * 16}A76 22 0 0 0 ${x + 76} ${y - 300 + pr * 16}L${x + 76} ${y - 336 + pr * 30}A76 22 0 0 0 ${x - 76} ${y - 336 + pr * 30}Z`} fill={P.red} shade={P.redD} sh={6} lw={8} />
      <Part d={ell(x, y - 336 + pr * 30, 76, 22)} fill="#ff6a6a" shade={P.red} sh={4} lw={8} />
    </g>
  );
};

/** 彩纸：t0 起从顶上飘落（140 片，带种子） */
export const Confetti: React.FC<{ t: number; t0: number; n?: number; seed?: number }> = ({ t, t0, n = 140, seed = 11 }) => {
  const { W, H } = useDesign();
  const r = mulberry(seed), cols = [P.gold, P.cyan, P.mag, P.green, P.white, P.orange];
  const out: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const x0 = r() * W, vy = 220 + r() * 260, ph = r() * TAU, sz = 10 + r() * 14, dl = r() * 0.5;
    const tt = t - t0 - dl; if (tt < 0) continue;
    const yy = -40 + tt * vy, xx = x0 + Math.sin(tt * 3 + ph) * 40; if (yy > H + 40) continue;
    out.push(<rect key={i} x={-sz / 2} y={-sz / 3} width={sz} height={sz * 0.66} fill={cols[i % 6]} stroke={P.ink} strokeWidth={2.5} transform={`translate(${xx} ${yy}) rotate(${((tt * 4 + ph) * 180) / Math.PI}) scale(1 ${Math.abs(Math.sin(tt * 6 + ph)) + 0.15})`} />);
  }
  return <g>{out}</g>;
};

export type HomeStageProps = {
  /** 时间（秒），默认取当前帧 */
  t?: number;
  /** 推进电视：0 = 舞台全景，1 = 电视满屏 */
  cam?: number;
  /** 电视里的画面（一个全画布的游戏镜头，常用 <Freeze> 定格上一关的最后一帧） */
  screen?: React.ReactNode;
  lives?: number; crack?: [number, number] | null; blink?: number;
  stage?: number | null; marquee?: string | false; title?: number; sub?: string;
  host?: HostProps; hero?: HeroProps | null; press?: number; podiumLabel?: string;
  /** 灯灭，只剩主持人头顶一束光（最后一条命） */
  dark?: boolean;
  confetti?: number | null;
  /** 电视上盖的结果章：ok / 盖章后经过的秒数 */
  stamp?: { ok: boolean; lt: number } | null;
};

/** 整台主舞台（固定正面对称机位，只有记分牌在变） */
export const HomeStage: React.FC<HomeStageProps> = (o) => {
  const T = useT();
  const t = o.t ?? T.t;
  const L = useStageLayout();
  const { portrait } = useDesign();
  const host = { ...L.host, pose: "present" as const, face: "grin" as const, hand: 0, ...(o.host || {}) };
  return (
    <TVCam u={o.cam ?? 0}>
      <Layer>
        <Sunburst t={t} dark={o.dark} />
        {!o.dark && <Spots t={t} />}
        <StageFloor />
        {o.marquee !== false && <Marquee t={t} text={o.marquee || "MICROGAME!"} lit={o.title ?? 1} sub={o.sub} />}
        <TVSet />
      </Layer>
      <TVScreen>{o.screen}</TVScreen>
      <Layer>
        <Podium press={o.press ?? host.press ?? 0} label={o.podiumLabel} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <Host {...host} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        {o.hero && <Hero {...L.hero} {...o.hero} />}
        <LivesBoard n={o.lives ?? 3} x={L.lives.x} y={L.lives.y} s={L.lives.s} crack={o.crack ?? null} blink={o.blink ?? 0} />
        {o.stage != null && <StageBadge n={o.stage} x={L.badge.x} y={L.badge.y} s={L.badge.s} />}
        {o.dark && <Spots t={t} dark spotX={host.x} />}
        {o.confetti != null && <Confetti t={t} t0={o.confetti} />}
        {o.stamp && <Stamp ok={o.stamp.ok} x={L.tv.cx + (o.hero ? -1 : 1) * (portrait ? 120 : 300)} y={L.tv.cy + (portrait ? 260 : 150)} lt={o.stamp.lt} s={0.85} />}
      </Layer>
    </TVCam>
  );
};
