// 所有画风之上统一的“游戏 UI”：引线计时条、命令词、结果章、生命头盔、关卡牌、字幕牌。
import React from "react";
import { P, FONT } from "./theme";
import { Scaled, Layer, useDesign } from "./Shot";
import { Part, Line, Dot, Outlined, circ, ell, rrect, poly } from "./toon";
import { useStageLayout } from "./Stage";
import { clamp, eo, lerp, mulberry, seg, TAU, useT } from "./motion";
import { SAFE, safeCenterX } from "../../slate/captions";

/** 文字宽度估算（Noto Sans CJK SC Black）：中文 1em，拉丁大写约 0.66em */
export const textW = (s: string, size: number) => Array.from(s).reduce((a, c) => a + (/[　-鿿＀-￯]/.test(c) ? 1 : c === " " ? 0.3 : /[!'.,:;|]/.test(c) ? 0.34 : 0.66) * size, 0);

// ───────── 引线计时：编织绳 + 每拍一个结；火花从左烧到右端的小冲天炮 ─────────
export type FuseProps = {
  /** 进度 0..1（火花位置）。即时回放时冻结 */
  p: number;
  /** 结数 = 这关的拍数，火花正好在拍点经过每个结 */
  beats: number;
  /** 时间（秒）：火花每 1/24 秒换一次形状（始终逐帧，不抽帧） */
  t?: number;
  boss?: boolean; launch?: number;
};
export const Fuse: React.FC<FuseProps> = ({ p, beats, t, boss, launch = 0 }) => {
  const T = useT();
  const tt = t ?? T.t;
  const { x0, x1, y } = useStageLayout().fuse;
  const th = boss ? 16 : 11, pc = clamp(p);
  const X = (u: number) => lerp(x0, x1, u), Y = (u: number) => y + Math.sin(u * 22) * 3;
  const path = (a: number, b: number) => { let d = `M${X(a)} ${Y(a)}`; for (let u = a; u <= b + 1e-4; u += 0.004) d += `L${X(u).toFixed(1)} ${Y(u).toFixed(1)}`; return d; };
  const sx = X(pc), sy = Y(pc);
  const twists: React.ReactNode[] = [];
  for (let u = pc; u <= 1; u += 14 / (x1 - x0)) { const x = X(u), yy = Y(u); twists.push(<path key={u} d={`M${x - 4} ${yy - th / 2 + 1}L${x + 4} ${yy + th / 2 - 1}`} />); }
  const knots: React.ReactNode[] = [];
  for (let i = 1; i < beats; i++) { const u = i / beats; if (u < pc - 0.002) continue; knots.push(<g key={i}><circle cx={X(u)} cy={Y(u)} r={th * 0.75 + 4} fill={P.ink} /><circle cx={X(u)} cy={Y(u)} r={th * 0.75} fill="#c98f3c" /></g>); }
  const r = mulberry(Math.floor(tt * 24) + 7);
  const sparks: React.ReactNode[] = [];
  if (pc > 0 && pc < 1) for (let i = 0; i < (boss ? 14 : 9); i++) { const a = r() * TAU, l = (14 + r() * 26) * (boss ? 1.4 : 1); sparks.push(<path key={i} d={`M${sx + Math.cos(a) * 6} ${sy + Math.sin(a) * 6}L${sx + Math.cos(a) * l} ${sy + Math.sin(a) * l}`} stroke={i % 3 ? "#ffe45c" : "#ffffff"} strokeWidth={3.5} strokeLinecap="round" />); }
  return (
    <g>
      {pc > 0 && <path d={path(0, pc)} fill="none" stroke="rgba(40,30,50,.55)" strokeWidth={th * 0.5} strokeDasharray="6 9" strokeLinecap="round" />}
      <path d={path(pc, 1)} fill="none" stroke={P.ink} strokeWidth={th + 8} strokeLinecap="round" />
      <path d={path(pc, 1)} fill="none" stroke="#e8c17a" strokeWidth={th} strokeLinecap="round" />
      <g stroke="#a8742e" strokeWidth={3}>{twists}</g>
      {knots}
      <Scaled x={x1 + 60} y={y - 6 - launch * 400} rot={-0.25 - launch * 0.1}>
        <Part d={rrect(-20, -50, 40, 76, 10)} fill={P.red} shade={P.redD} sh={5} lw={6} />
        <Part d={poly([[-24, -46], [24, -46], [0, -84]])} fill={P.gold} shade={P.goldD} sh={4} lw={6} />
        <Part d={rrect(-20, -18, 40, 12, 2)} fill={P.white} lw={5} />
        <Part d={poly([[-20, 18], [-36, 38], [-20, 30]])} fill={P.gold} lw={5} />
        <Part d={poly([[20, 18], [36, 38], [20, 30]])} fill={P.gold} lw={5} />
      </Scaled>
      {sparks}
      {pc > 0 && pc < 1 && <><circle cx={sx} cy={sy} r={boss ? 13 : 10} fill="#fff6c0" /><circle cx={sx} cy={sy} r={boss ? 7 : 5} fill="#ff9a1a" /></>}
    </g>
  );
};

// ───────── 命令词：第一拍砸进来，停 hold 秒后缩到左上角成小标签 ─────────
export type CommandProps = {
  text: string;
  /** 砸入后经过的秒数（< 0 不显示）。一般 = t - 这一关开始的时间 */
  lt: number;
  /** 停留秒数：第一轮 0.75，加速后 0.64（LADDER.hold） */
  hold?: number;
  /** 字号（横屏设计像素）；默认 230，字多时 190。竖屏自动乘 0.62 */
  size?: number;
  burst?: string;
  /** 一次性横幅（BOSS 关!、拉!）：停留后放大飞走，不留角标，避免角标堆叠 */
  noTag?: boolean;
};
export const CommandWord: React.FC<CommandProps> = ({ text, lt, hold = 0.75, size, burst = P.gold, noTag }) => {
  const { command: C } = useStageLayout();
  if (lt < 0) return null;
  const n = Array.from(text).length;
  const big = (size ?? (n > 9 || textW(text, 230) > 1500 ? 190 : 230)) * C.k;
  const tw = textW(text, big);
  // 中文笔画密：描边按字号的 7% 给（拉丁字母照旧版 22px），角标放大到 0.36，否则白字被墨边吃掉、角标太小
  const cjk = /[　-鿿]/.test(text);
  const lw = cjk ? Math.max(12, big * 0.07) : 22 * C.k, tagS = cjk ? 0.36 : 0.3;
  const inT = 0.12, shrink = 0.22;
  const tagX = C.tagX + (tw * tagS) / 2 + 20, tagY = C.tagY + (cjk ? 10 : 0);
  let s: number, x = C.x, y = C.y, a = 1;
  if (lt < inT) s = lerp(1.9, 0.92, eo(lt / inT));
  else if (lt < inT + 0.08) s = lerp(0.92, 1, (lt - inT) / 0.08);
  else if (lt < hold) s = 1 + (lt - inT) * 0.03;
  else if (noTag) { const u = (lt - hold) / 0.15; if (u >= 1) return null; s = lerp(1.02, 1.6, u); a = 1 - u; }
  else if (lt < hold + shrink) { const u = eo((lt - hold) / shrink); s = lerp(1.02, tagS, u); x = lerp(C.x, tagX, u); y = lerp(C.y, tagY, u); }
  else { s = tagS; x = tagX; y = tagY; }
  const tag = !noTag && lt >= hold + shrink;
  const w = tw * 0.78 + 160 * C.k, h = big * 0.85;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 28; i++) { const aa = (i / 28) * TAU, rr = i % 2 ? 0.78 : 1.04; pts.push([Math.cos(aa) * w * 0.5 * rr, Math.sin(aa) * h * rr - big * 0.3]); }
  return (
    <Layer>
      <g opacity={a} transform={`translate(${x} ${y}) rotate(-3.44) skewX(-6.84) scale(${s})`}>
        {!tag && <path d={poly(pts)} fill={burst} stroke={P.ink} strokeWidth={10} strokeLinejoin="round" opacity={0.96} />}
        <Outlined text={text} size={big} lw={lw} fill={P.white} stroke={P.ink} shadow={tag ? P.ink : P.mag} sd={[8, 14]} ls={cjk ? big * 0.04 : undefined} />
      </g>
    </Layer>
  );
};

// ───────── 结果章：OK!（绿圆）/ ✗（红圆白叉）─────────
export const Stamp: React.FC<{ ok: boolean; x: number; y: number; lt: number; s?: number; label?: string }> = ({ ok, x, y, lt, s = 1, label = "OK!" }) => {
  if (lt < 0) return null;
  const k = lt < 0.1 ? lerp(2.2, 0.95, eo(lt / 0.1)) : lt < 0.18 ? lerp(0.95, 1, (lt - 0.1) / 0.08) : 1;
  return (
    <Scaled x={x} y={y} s={s * k} rot={ok ? -0.12 : 0.1}>
      {ok ? (
        <>
          <Part d={circ(0, 0, 120)} fill={P.green} shade={P.greenD} sh={12} lw={12} />
          <Part d={circ(0, 0, 96)} fill={P.green} lw={5} stroke="rgba(255,255,255,.7)" />
          <Outlined text={label} y={34} size={label.length > 3 ? 78 : 100} lw={16} fill={P.white} />
        </>
      ) : (
        <>
          <Part d={circ(0, 0, 120)} fill={P.red} shade={P.redD} sh={12} lw={12} />
          <Line pts={[[-54, -54], [54, 54]]} px={36} /><Line pts={[[54, -54], [-54, 54]]} px={36} />
          <Line pts={[[-54, -54], [54, 54]]} px={22} col={P.white} /><Line pts={[[54, -54], [-54, 54]]} px={22} col={P.white} />
        </>
      )}
    </Scaled>
  );
};

// ───────── 生命：小头盔图标（crack = 0..1：裂开、弹起、掉落）─────────
export const LifeIcon: React.FC<{ x: number; y: number; s?: number; crack?: number; blink?: number; dead?: boolean }> = ({ x, y, s = 1, crack = 0, blink = 0, dead }) => {
  const c = crack;
  let fx = x, fy = y, rot = 0, al = 1;
  if (c > 0) { fy = y + (c < 0.25 ? -30 * Math.sin((c / 0.25) * Math.PI) : Math.pow((c - 0.25) / 0.75, 2) * 700); fx = x + c * 90; rot = c * 2.2; al = 1 - seg(c, 0.7, 1); }
  if (blink) al *= blink;
  return (
    <g opacity={al}>
      <Scaled x={fx} y={fy} s={s} rot={rot}>
        <Line pts={[[0, -46], [0, -70]]} px={5} />
        <Part d={circ(0, -74, 11)} fill={dead ? P.gray : P.orange} shade={dead ? P.grayD : P.orangeD} sh={3} lw={5} />
        <Part d={circ(0, 0, 48)} fill={dead ? "#4a3e6a" : "rgba(150,230,255,.9)"} shade={dead ? "#3a2e58" : "#6ab8e0"} sh={6} lw={7} />
        {!dead && <><Part d={circ(3, 6, 30)} fill={P.skin} shade={P.skinD} sh={4} lw={5} /><Dot x={-8} y={4} r={4.5} col={P.ink} /><Dot x={12} y={4} r={4.5} col={P.ink} /><path d="M9.86 17.39A7 7 0 0 1 -3.86 17.39" fill="none" stroke={P.ink} strokeWidth={4} /></>}
        <path d={`M${Math.cos(Math.PI * 1.1) * 38} ${Math.sin(Math.PI * 1.1) * 38}A38 38 0 0 1 ${Math.cos(Math.PI * 1.4) * 38} ${Math.sin(Math.PI * 1.4) * 38}`} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth={7} strokeLinecap="round" />
        {c > 0 && <Line pts={[[-10, -46], [4, -14], [-6, 6], [10, 40]]} px={5} />}
        <Part d={ell(0, 44, 36, 10)} fill={P.cyan} shade={P.cyanD} sh={3} lw={5} />
      </Scaled>
    </g>
  );
};

/** 生命板：3 个头盔。x,y = 板子左上角；crack = [第几个, 0..1]；blink = 最后一条命的闪烁亮度（0.55+0.45*cos(t*12)） */
export const LivesBoard: React.FC<{ n: number; x: number; y: number; s?: number; crack?: [number, number] | null; blink?: number; max?: number }> = ({ n, x, y, s = 1, crack, blink = 0, max = 3 }) => (
  <Scaled x={x} y={y} s={s}>
    <Part d={rrect(0, 0, max * 118 + 40, 150, 28)} fill={P.deep} shade={P.night} sh={8} lw={7} />
    {Array.from({ length: max }, (_, i) => {
      const cx = 60 + i * 118, cy = 78;
      const cr = crack && crack[0] === i ? crack[1] : 0;
      if (i < n || (cr > 0 && cr < 1)) return <LifeIcon key={i} x={cx} y={cy} s={0.95} crack={cr} blink={n === 1 && i === 0 ? blink : 0} />;
      return <circle key={i} cx={cx} cy={cy} r={44} fill="none" stroke={P.vio} strokeWidth={5} strokeDasharray="10 8" opacity={0.35} />;
    })}
  </Scaled>
);

/** 关卡牌：金色圆角牌“STAGE / 02”。x,y = 左上角 */
export const StageBadge: React.FC<{ n: number | string; x: number; y: number; s?: number; label?: string }> = ({ n, x, y, s = 1, label = "STAGE" }) => (
  <Scaled x={x} y={y} s={s}>
    <Part d={rrect(0, 0, 260, 110, 24)} fill={P.gold} shade={P.goldD} sh={8} lw={7} />
    <Outlined text={label} x={130} y={44} size={36} weight={FONT.display} lw={0} fill={P.ink} />
    <Outlined text={typeof n === "number" ? String(n).padStart(2, "0") : n} x={130} y={98} size={60} lw={9} fill={P.white} />
  </Scaled>
);

// ───────── 字幕牌：金色圆角牌 + 描边 + 硬投影 + 小图标；常驻，只换字 ─────────
export type MicroCaption = { text: string; from: number; to: number };
export const MicroCaptions: React.FC<{
  /** 分句（秒，相对镜头开头），一般 = captionsOf("NN") */
  captions: MicroCaption[];
  /** 说话人图标：host = 秒表，hero = 头盔 */
  icon?: "host" | "hero";
  /** 关卡里（引线上方）还是舞台上 */
  inGame?: boolean;
}> = ({ captions, icon = "host", inGame }) => {
  const { t } = useT();
  const { W, H, scale } = useDesign();
  const { caption: C } = useStageLayout();
  if (!captions.length || t < captions[0].from) return null;
  let cur = captions[0];
  for (const c of captions) if (t >= c.from) cur = c;
  const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");
  const size = C.size;
  // SAFE is in frame pixels; this layer draws in design pixels (frame / scale)
  const maxW = Math.min(W - 80, Math.max(...captions.map((c) => textW(clean(c.text), size))) + 150, SAFE.left + SAFE.right ? W - (SAFE.left + SAFE.right) / scale - 24 : Infinity);
  const lt = t - captions[0].from;
  const k = lt < 1 / 12 ? 0.82 : lt < 2 / 12 ? 0.95 : 1;
  const fit = Math.min(1, (maxW - 150) / Math.max(1, textW(clean(cur.text), size)));
  const h = 86, y = Math.min(inGame ? C.gameY : C.y, SAFE.bottom ? H - (SAFE.bottom / scale + 24) - h / 2 : Infinity);
  const cx = SAFE.left + SAFE.right ? safeCenterX(W * scale) / scale : W / 2;
  return (
    <Layer>
      <Scaled x={cx} y={y} s={k}>
        <Part d={rrect(-maxW / 2, -h / 2, maxW, h, 26)} fill={P.gold} shade={P.goldD} sh={6} lw={7} />
        <text x={-maxW / 2 + 108} y={4} fontFamily={FONT.family} fontWeight={FONT.round} fontSize={size * fit} fill={P.ink} dominantBaseline="middle">{clean(cur.text)}</text>
        <Scaled x={-maxW / 2 + 56} y={0}>
          {icon === "host" ? (
            <>
              <Part d={circ(0, 0, 28)} fill={P.gold} shade={P.goldD} sh={3} lw={6} />
              <Part d={circ(0, 0, 20)} fill={P.dial} lw={3} />
              <Line pts={[[0, 0], [0, -15]]} px={4} col={P.red} />
              <Part d={rrect(-7, -40, 14, 10, 3)} fill={P.gold} lw={4} />
            </>
          ) : (
            <LifeIcon x={0} y={8} s={0.55} />
          )}
        </Scaled>
      </Scaled>
    </Layer>
  );
};
