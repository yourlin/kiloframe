// 旅人：斗笠、蓝色旅装（下摆掖起）、深色绑腿、草鞋、斜背包袱、手杖；雨天披蓑衣。小人物（整张纸上 80～130 高），平涂，轮廓清楚
// 局部坐标：脚底 (0,0)，身高约 100（含斗笠），面朝左（-x）
import React from "react";
import { PAL, clamp, lerp, TAU } from "./theme";
import { Pt, smooth, poly, limbPoly } from "./paths";

const INK = PAL.sumi, KIMONO = PAL.indigo, KIMONO_D = PAL.indigoD, GAITER = PAL.gaiter, BUNDLE = "#a9b48c", PATE = "#c5ccc8";
type El = React.ReactNode[];
const sh = (o: El, pts: Pt[], fill: string | null, lw: number, closed = true, sm = true) =>
  o.push(<path key={o.length} d={sm ? smooth(pts, closed) : poly(pts, closed)} fill={fill ?? "none"} stroke={lw ? INK : "none"} strokeWidth={lw} strokeLinejoin="round" strokeLinecap="round" />);
const ln = (o: El, d: string, w: number, col: string = INK) => o.push(<path key={o.length} d={d} fill="none" stroke={col} strokeWidth={w} strokeLinecap="round" />);
const lp = (a: Pt, b: Pt, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

const leg = (o: El, hip: Pt, knee: Pt, ankle: Pt, lw: number, far: boolean, toe = -1) => {
  sh(o, limbPoly([hip, knee, ankle], [6.4, 5, 3.4]), far ? "#dcc39c" : PAL.skin, lw, true, false);
  sh(o, limbPoly([lp(knee, ankle, 0.12), lp(knee, ankle, 0.45), lp(knee, ankle, 0.93)], [5.8, 5.9, 4]), far ? "#141f33" : GAITER, lw * 0.8, true, false);
  const f = ankle;
  sh(o, [[f[0] - 1.5, f[1] - 2.2], [f[0] + toe * 5.2, f[1] - 0.8], [f[0] + toe * 5.6, f[1] + 0.4], [f[0] + 2.2, f[1] + 0.4], [f[0] + 2, f[1] - 2]], far ? "#dcc39c" : PAL.skin, lw * 0.7, true, false);
  o.push(<rect key={o.length} x={Math.min(f[0] + toe * 6, f[0] + 2.6)} y={f[1] + 0.2} width={8.6} height={1.5} fill={PAL.straw} />);
};
/** 斗笠（侧视：低矮圆锥，笠沿略翘）。可单独放在画里（比如搁在凳上） */
export const Kasa: React.FC<{ x: number; y: number; tilt?: number; lw?: number; scale?: number; under?: boolean }> = ({ x, y, tilt = 0, lw = 2.2, scale = 1, under = true }) => {
  const o: El = [], Wd = 27, Hh = 11.5;
  if (under) sh(o, [[-Wd, 0], [-8, 3.4], [8, 3.4], [Wd, 0], [0, 1]], "#7d5d2c", 0);
  sh(o, [[-Wd - 1, 0.6], [-13, -5.6], [-2, -Hh], [2, -Hh], [13, -5.6], [Wd + 1, 0.6], [0, 2.2]], PAL.straw, lw, true, false);
  let d = "";
  for (let i = -6; i <= 6; i++) { if (!i) continue; d += `M${i * 0.25} ${-Hh + 0.8}L${(i / 6.3) * Wd} ${1.2 - Math.abs(i) * 0.05}`; }
  ln(o, d, lw * 0.4, "#7a5a2a");
  ln(o, `M${-Wd + 2} -0.8Q0 2.6 ${Wd - 2} -0.8`, lw * 0.5);
  return <g transform={`translate(${x} ${y}) rotate(${(tilt * 180) / Math.PI}) scale(${scale})`}>{o}</g>;
};
const headSide = (o: El, lw: number) => {
  sh(o, [[-7.5, -86], [-6.5, -91], [-2, -94.5], [4, -95], [7.5, -91], [8, -85], [5.5, -79.5], [1, -77.6], [-3.5, -77.8], [-5.2, -80], [-7.4, -81.2], [-6.4, -83.2], [-8.2, -85]], PAL.skin, lw * 0.8, true, false);
  sh(o, [[-6.4, -90.8], [-2, -94.4], [3, -94.9], [1.5, -91.5], [-3.5, -89.4]], PATE, 0);
  sh(o, [[3, -95.1], [7.6, -91.2], [8.2, -85], [6, -80.5], [3.6, -84], [4.2, -88], [1.5, -91.5]], INK, 0);
  sh(o, [[5.5, -95], [1, -97.6], [-3.4, -97.2], [-3.2, -96], [1, -96], [4.6, -93.6]], INK, 0, true, false);
  ln(o, "M-5.6 -88.4Q-4 -89.2 -2.2 -88.6M-5.4 -86.3L-2.8 -86.5M-5.6 -80.7L-3.6 -80.9M3.2 -86.5Q1.6 -85 2.8 -83.6", lw * 0.45);
};

export type TravelerProps = {
  /** 脚底位置和像素身高（设计单位，80～130 最像浮世绘里的小人物） */
  x: number; y: number; s: number;
  /** walk 侧面走 / stand 侧面站 / back 背影 */
  mode?: "walk" | "stand" | "back";
  /** 步态相位（walk 时）：用 q8(t) * 步频（约 1 步/秒） */
  ph?: number;
  /** 帽绳飘动用的时间（q8(t)） */
  t?: number;
  wind?: number; tilt?: number; lean?: number;
  holdHat?: boolean; mino?: boolean; noStaff?: boolean; flip?: boolean;
  /** 背影摘斗笠的进度 0～1 */
  hatOff?: number;
};
/** 旅人（原创角色，可以按题材换成别的人物，但保持这种比例和画法：小、平涂、墨线、斗笠遮住上半张脸） */
export const Traveler: React.FC<TravelerProps> = (p) => {
  const u = p.s / 100, lw = clamp(p.s / 60, 1.1, 2.6) / u;
  const o: El = [];
  if (p.mode === "back") back(o, lw, p); else side(o, lw, p);
  return <g transform={`translate(${p.x} ${p.y}) scale(${u * (p.flip ? -1 : 1)} ${u})`}>{o}</g>;
};

function side(o: El, lw: number, p: TravelerProps) {
  const walk = p.mode === "walk", ph = (p.ph ?? 0) * TAU, tw = p.t ?? 0;
  const bob = walk ? -Math.abs(Math.sin(ph)) * 1.4 + 0.7 : 0, lean = walk ? -0.1 : p.lean ?? 0;
  const hip: Pt = [1.5, -40 + bob];
  const gait = (q: number): [Pt, Pt] => {
    const sw = Math.sin(q), lift = Math.max(0, Math.cos(q));
    const th = walk ? 0.44 * sw : 0.05, kn = walk ? 0.05 + lift * 0.75 : 0.03;
    const knee: Pt = [hip[0] - Math.sin(th) * 19, hip[1] + Math.cos(th) * 19], a2 = th - kn;
    return [knee, [knee[0] - Math.sin(a2) * 21, knee[1] + Math.cos(a2) * 21]];
  };
  const [kF, aF] = gait(ph), [kB, aB] = gait(ph + Math.PI);
  const wind = p.wind ?? 0;
  if (wind) { const fl = Math.sin(tw * 9) * 2.5; ln(o, `M-1 -78Q9 ${-79 + fl} ${18 + wind * 5} ${-82 + fl * 1.5}M0 -78Q8 ${-75 - fl} ${15 + wind * 4} ${-74 - fl * 1.2}`, lw * 0.45); }
  leg(o, hip, kB, aB, lw, true);
  const b: El = [];
  const st = walk ? Math.sin(ph) * 0.07 : 0;
  if (!p.noStaff) { const s2: El = []; sh(s2, [[-1.3, -28], [1.3, -28], [1.3, 58], [-1.3, 58]], PAL.woodL, lw * 0.8, true, false); b.push(<g key="staff" transform={`translate(-13.5 -58) rotate(${((-0.1 + st) * 180) / Math.PI})`}>{s2}</g>); }
  sh(b, [[3, -75], [13, -77.5], [19, -70], [18.5, -60], [12, -54], [4, -57]], BUNDLE, lw);
  ln(b, [[9, -70], [14, -64], [11, -59]].map(([a, c]) => `M${a + 2 * Math.cos(0.3)} ${c + 2 * Math.sin(0.3)}A2 2 0 1 1 ${a + 2 * Math.cos(5.4)} ${c + 2 * Math.sin(5.4)}`).join(""), lw * 0.5, "#6f7a58");
  sh(b, [[5, -49], [10.5, -47], [11.5, -36], [7, -38.5]], KIMONO_D, lw, true, false);
  sh(b, [[-7.5, -74.5], [3.5, -76.5], [8, -66], [9, -50], [8.5, -36], [2, -33.5], [-4, -34.5], [-9, -31], [-9.5, -44], [-8.8, -60]], KIMONO, lw);
  ln(b, "M-5.5 -74Q-3 -62 -8.6 -50M-2 -47Q-3 -40 -4.5 -34.5M4 -47Q4 -41 3.5 -34.5", lw * 0.55);
  ln(b, [[-4, -68], [2, -65], [5, -58], [-3, -58], [1, -43], [-6, -40], [6, -40]].map(([a, c]) => `M${a - 1.2} ${c}L${a + 1.2} ${c}M${a} ${c - 1.2}L${a} ${c + 1.2}`).join(""), lw * 0.35, "rgba(236,228,206,.85)");
  sh(b, [[-7, -75], [-3.5, -76], [-5.6, -69.5]], PAL.white, lw * 0.5, true, false);
  sh(b, [[-9.2, -53], [9, -54], [9.2, -49], [-9.3, -48]], PAL.ochre, lw * 0.7, true, false);
  sh(b, [[-8, -71], [-4.4, -72], [-5.4, -67.4], [-8.6, -67.2]], BUNDLE, lw * 0.5, true, false);
  if (p.mino) {
    sh(b, [[-10, -79], [4, -81], [14, -74], [19, -54], [17, -38], [5, -36], [-6, -37], [-12, -41], [-12, -62]], "#a38650", lw);
    let d = "";
    for (let i = 0; i < 18; i++) { const a = -11 + i * 1.7; d += `M${a + 1} ${-76 + Math.abs(i - 8) * 0.4}L${a + 1.8 + (i - 9) * 0.3} ${-38 - (i % 3) * 1.4}`; }
    d += "M-12 -40" + Array.from({ length: 12 }, (_, i) => `L${-12 + i * 2.6} ${-37 + (i % 2) * 2.6}`).join("");
    ln(b, d, lw * 0.4, "#5a4526");
  }
  const hold = p.holdHat, sw = walk ? Math.sin(ph) * 1.5 : 0;
  if (hold) sh(b, [[-4, -74], [-10, -80], [-16, -86], [-19, -84], [-15, -78], [-8, -68], [0, -66]], KIMONO, lw);
  else sh(b, [[-4, -74], [-11, -65 + sw * 0.3], [-14, -56 + sw], [-15, -50 + sw], [-8, -49.5 + sw], [-4, -56], [1, -66]], KIMONO, lw);
  b.push(<circle key="hand" cx={hold ? -18.5 : -13.5} cy={hold ? -86.5 : -52 + sw * 0.6} r={hold ? 2.2 : 2.3} fill={PAL.skin} stroke={INK} strokeWidth={lw * 0.55} />);
  sh(b, [[-6.6, -84], [-6.4, -81], [-7.2, -80.4], [-5.6, -78], [-2, -76.8], [3, -78], [4.5, -83]], PAL.skin, lw * 0.75, true, false);
  ln(b, "M-5.4 -79.2L-3.8 -79.4", lw * 0.45);
  b.push(<Kasa key="kasa" x={-1} y={-84} tilt={p.tilt ?? 0} lw={lw} />);
  o.push(<g key="body" transform={`rotate(${(lean * 180) / Math.PI} ${hip[0]} ${hip[1]})`}>{b}</g>);
  leg(o, hip, kF, aF, lw, false);
}

function back(o: El, lw: number, p: TravelerProps) {
  leg(o, [-3.5, -40], [-4.2, -21], [-4.8, 0], lw, false, 0);
  leg(o, [3.5, -40], [4.2, -21], [4.8, 0], lw, false, 0);
  if (!p.noStaff) sh(o, [[14, -86], [16.4, -86], [18.6, 1], [16.2, 1]], PAL.woodL, lw * 0.8, true, false);
  sh(o, [[-11, -52], [11, -52], [12.5, -32], [4, -30], [-4, -31], [-12.5, -32]], KIMONO, lw);
  sh(o, [[-10.5, -76], [10.5, -76], [12.5, -63], [11, -51], [-11, -51], [-12.5, -63]], KIMONO, lw);
  sh(o, [[-11, -55], [11, -55], [11, -50], [-11, -50]], PAL.ochre, lw * 0.7, true, false);
  ln(o, "M0 -49L0 -31", lw * 0.5);
  sh(o, [[-8.5, -75.5], [8.5, -75.5], [10.5, -64], [7, -57], [-7, -57], [-10.5, -64]], BUNDLE, lw);
  const off = p.hatOff ?? 0;
  sh(o, [[-10.5, -75], [-14.5, -62], [-14, -51], [-9.5, -52], [-9, -68]], KIMONO, lw);
  if (off > 0) sh(o, [[10.5, -75], [14.5, -62], [15, -52], [10.5, -52], [9, -68]], KIMONO, lw);
  else sh(o, [[10.5, -75], [15.5, -76], [15.5, -84], [11.5, -82], [9, -71]], KIMONO, lw);
  sh(o, [[-5.8, -85], [-5, -91], [0, -93.5], [5, -91], [5.8, -85], [4, -78.5], [-4, -78.5]], INK, 0);
  sh(o, [[-1.5, -93], [1.5, -93], [1.2, -98], [-1.2, -98]], INK, 0, true, false);
  if (off > 0) {
    const hx = lerp(0, 21, off), hy = lerp(-86, -50, off), tl = lerp(0, 1.3, off), ry = 27 * lerp(0.26, 1, off) * lerp(1, 0.3, off) + 2;
    let d = "";
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; d += `M0 0L${Math.cos(a) * 26} ${Math.sin(a) * (ry - 1)}`; }
    o.push(<g key="hat" transform={`translate(${hx} ${hy}) rotate(${(tl * 180) / Math.PI})`}><ellipse rx={27} ry={ry} fill={PAL.straw} stroke={INK} strokeWidth={lw} /><path d={d} stroke="#7a5a2a" strokeWidth={lw * 0.4} /></g>);
  } else {
    o.push(<ellipse key="hb" cx={0} cy={-86} rx={27} ry={6.5} fill={PAL.straw} stroke={INK} strokeWidth={lw} />);
    o.push(<path key="ht" d="M-26 -86Q0 -101 26 -86Z" fill={PAL.straw} stroke={INK} strokeWidth={lw} />);
    let d = "";
    for (let i = -5; i <= 5; i++) d += `M0 -97L${i * 4.9} ${-85.5 + Math.abs(i) * 0.15}`;
    ln(o, d, lw * 0.4, "#7a5a2a");
  }
}
