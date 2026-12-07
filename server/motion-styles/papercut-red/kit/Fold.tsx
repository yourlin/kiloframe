// 折—剪—展开：一张方纸三折（对边、对边、对角）→ 沿刀路剪出楔形 → 三次展开成八瓣团花。
// 纸坐标 = 团花坐标（原点 = 纸中心，半边长 TR = 400）。整段放在一个 <g transform> 里（FoldCutUnfold 自带相机）。
import React from "react";
import { Mat, Pt, matStr, mul, pol, toD, circleD } from "./geom";
import { Add, Cut, Piece, PaperSvg } from "./Paper";
import { D4, TR, TRI, WedgeMask, outerR } from "./Tuanhua";
import { EASE, clamp, lerp, seg, track } from "./motion";
import { taperD } from "./motifs";
import { PAL, useU } from "./theme";

const Q = Math.PI / 4;
const SQ: Pt[] = [[-TR, -TR], [TR, -TR], [TR, TR], [-TR, TR]];
/** 沿法线 n 压缩到 s（s：1 平放 → 0 竖起 → -1 翻过来） */
export const flapM = (n: Pt, s: number): Mat => { const [nx, ny] = n; return [1 + (s - 1) * nx * nx, (s - 1) * nx * ny, (s - 1) * nx * ny, 1 + (s - 1) * ny * ny, 0, 0]; };
/** 折一下的进度 → s：cos(π·easeInOut(u))，1 → -1 */
export const foldS = (u: number) => Math.cos(Math.PI * EASE.inOut(clamp(u)));

/** 一层纸：在 poly 范围内的整块红纸（或背面色） */
const Layer: React.FC<{ poly: Pt[]; color: string; M?: Mat; z?: number; scale: number; stack?: number; shade?: number; hi?: number; seed?: number }> = ({ poly, color, M, z = 1, scale, stack = 0, shade = 0, hi = 0, seed = 77 }) => (
  <g transform={M ? matStr(M) : undefined}>
    <Piece box={[-TR - 4, -TR - 4, TR + 4, TR + 4]} color={color} z={z} scale={scale} stack={stack} seed={seed}>
      <Add d={toD(poly)} />
    </Piece>
    {shade > 0 ? <path d={toD(poly)} fill={`rgba(40,0,6,${shade})`} /> : null}
    {hi > 0 ? <path d={toD(poly)} fill={`rgba(255,225,205,${hi})`} /> : null}
  </g>
);
/** 翻起的一片：沿法线 n 压缩到 s，沿折线方向放大（近大远小的近似），竖起变暗，过 90° 露背面 */
const Flap: React.FC<{ poly: Pt[]; n: Pt; s: number; front: string; back: string; scale: number }> = ({ poly, n, s, front, back, scale }) => {
  const lift = Math.sqrt(Math.max(0, 1 - s * s));
  const tv: Pt = [-n[1], n[0]];
  const sc = 1 + 0.14 * lift; // 旧版逐条 1 + 0.28·高度，这里取整片平均
  const T: Mat = [1 + (sc - 1) * tv[0] * tv[0], (sc - 1) * tv[0] * tv[1], (sc - 1) * tv[0] * tv[1], 1 + (sc - 1) * tv[1] * tv[1], 0, 0];
  const M = mul(T, flapM(n, s));
  return (
    <>
      <Layer poly={poly} M={M} color={s > 0 ? front : back} z={1 + 7 * lift} scale={scale} shade={s > 0 ? 0.38 * lift : 0} hi={s > 0 ? 0 : 0.12 + 0.1 * lift} seed={78} />
      <line x1={-2000 * tv[0]} y1={-2000 * tv[1]} x2={2000 * tv[0]} y2={2000 * tv[1]} stroke="rgba(80,6,10,.45)" strokeWidth={1.6 / scale} />
    </>
  );
};

// 刀路（楔形坐标）：外缘花边 → 外圈叶脉 → 灯笼 → 中圈 → 内圈 → 花心
const PATH: Pt[] = (() => {
  const p: Pt[] = [[TR * 1.08, TR * 0.05]];
  for (let i = 0; i <= 10; i++) p.push(pol(outerR((i / 10) * Q) - 6, (i / 10) * Q));
  for (const a of [Q * 0.9, Q * 0.75, Q * 0.6, Q * 0.45, Q * 0.25, Q * 0.1]) p.push(pol(TR * 0.8, a));
  p.push(pol(TR * 0.62, Q * 0.5), pol(TR * 0.535, Q * 0.62), pol(TR * 0.45, Q * 0.5), pol(TR * 0.535, Q * 0.38));
  for (const a of [Q * 0.1, Q * 0.02, Q * 0.3, Q * 0.7, Q * 0.98, Q * 0.9]) p.push(pol(TR * 0.5, a));
  for (const a of [Q * 0.8, Q * 0.5, Q * 0.2]) p.push(pol(TR * 0.31, a));
  p.push(pol(TR * 0.18, Q * 0.5), pol(TR * 0.08, Q * 0.5), [6, 3]);
  return p;
})();
const PL = (() => { const L = [0]; for (let i = 1; i < PATH.length; i++) L.push(L[i - 1] + Math.hypot(PATH[i][0] - PATH[i - 1][0], PATH[i][1] - PATH[i - 1][1])); return L; })();
/** 刀路上进度 u 处：位置、方向、已走长度 */
export function cutPathAt(u: number) {
  const s = clamp(u) * PL[PL.length - 1];
  let i = 0;
  while (i < PL.length - 2 && PL[i + 1] < s) i++;
  const f = (s - PL[i]) / (PL[i + 1] - PL[i]), a = PATH[i], b = PATH[i + 1];
  return { p: [lerp(a[0], b[0], f), lerp(a[1], b[1], f)] as Pt, ang: Math.atan2(b[1] - a[1], b[0] - a[0]), s };
}

// ---------- 剪刀 ----------
/** 剪刀：两片刃铆在原点，刃尖朝 +x（约 46 单位长），open = 张开角（弧度，0.03 合上～0.55 张开） */
export const Scissors: React.FC<{ transform?: string; open?: number; color?: string; scale?: number; z?: number }> = ({ transform, open = 0.3, color = PAL.mid, scale = 1, z = 2.5 }) => {
  const blade = (flip: number) => {
    const f = (p: Pt): Pt => [p[0], p[1] * flip];
    const outline: Pt[] = [[0, -3], [14, -4.2], [30, -3.2], [46, 0], [30, 1.4], [12, 2.6], [0, 3], [-6, 4], [-12, 9], [-20, 14], [-30, 15], [-36, 10], [-34, 3], [-26, 1], [-12, 0], [-4, -1.6]].map(f);
    return (
      <Piece key={flip} box={[-40, -20, 50, 20]} color={color} transform={`rotate(${((flip * open) / 2) * 57.3})`} scale={scale} z={z} seed={19 + flip}>
        <Add d={toD(outline)} />
        <Cut d={circleD(-26, 8 * flip, 4.6)} />
        <Cut d={taperD([[6, -0.6 * flip], [20, -0.9 * flip], [36, -0.2 * flip]].map((p) => p as Pt), 1.2)} />
      </Piece>
    );
  };
  return (
    <g transform={transform}>
      {blade(1)}
      {blade(-1)}
      <circle cx={0} cy={0} r={2.6} fill="#5a0a12" />
    </g>
  );
};

// ---------- 纸屑 ----------
export type Scrap = { t0: number; x: number; y: number; k: number };
/** 飘落的纸屑：每片从 (x,y) 飘开 0.7 s 落定（片坐标）。color 交替正面 / 背面色 */
export const Scraps: React.FC<{ t: number; scraps: Scrap[]; scale: number; front?: string; back?: string }> = ({ t, scraps, scale, front = PAL.red, back = PAL.back }) => (
  <g>
    {scraps.filter((s) => t >= s.t0).map((s) => {
      const k = s.k, h = (v: number) => { const n = Math.sin(v * 127.1) * 43758.5453; return n - Math.floor(n); };
      const u = Math.min(1, (t - s.t0) / 0.7), e = EASE.out(u);
      const dir = h(k * 3.1) * 6.28, dist = 90 + h(k * 7.7) * 160;
      const x = s.x + Math.cos(dir) * dist * e + 40, y = s.y + Math.sin(dir) * dist * e + 60 * e;
      const rot = (h(k) - 0.5) * 6 * e + k, sc = 1 + 0.5 * Math.sin(u * Math.PI), sz = 10 + h(k * 5.3) * 16;
      return (
        <Piece key={k} box={[-sz - 2, -sz - 2, sz + 2, sz + 2]} color={k % 3 ? back : front} scale={scale * sc} z={1 + 3 * Math.sin(u * Math.PI)} seed={k} transform={`translate(${x} ${y}) rotate(${rot * 57.3}) scale(${sc})`}>
          <Add d={toD([[-sz, -sz * 0.3], [sz * 0.8, -sz * 0.6], [sz * 0.3, sz * 0.7]])} />
        </Piece>
      );
    })}
  </g>
);

// ---------- 整段 ----------
export type FoldTimeline = {
  /** 三次折的起点（秒），每折 0.55 s */
  folds: [number, number, number];
  /** 剪的起止 */
  cut: [number, number];
  /** 三次展开的起点（旧版相隔 0.25 s），每次 0.2 s */
  unfolds: [number, number, number];
  /** 团花绽开（放大一跳 + 暖光闪） */
  bloom: number;
};
/** 旧版示范的时间（从 0 开始）：折 0/1/2，剪 2.5–5.4，展开 6.0/6.25/6.5，绽开 7.0 */
export const FOLD_DEMO: FoldTimeline = { folds: [0.0, 1.0, 2.0], cut: [2.5, 5.4], unfolds: [6.0, 6.25, 6.5], bloom: 7.0 };
/** 折剪展开的相机（纸坐标的中心 x,y 和缩放 z；z = 1 时纸的半边长 = 0.37 × 画面短边） */
export function foldCamera(t: number, L: FoldTimeline): [number, number, number] {
  const [f1, f2, f3] = L.folds;
  const K = track([[f1 - 0.01, [0, 0, 0.95]], [f1 + 0.7, [0, 190, 1.22]], [f2 + 0.7, [190, 190, 1.62]], [f3 + 0.6, [262, 140, 2.25]], [L.cut[1] + 0.3, [262, 140, 2.2]], [L.unfolds[0] + 0.02, [240, 130, 2.0]], [L.unfolds[2] + 0.45, [0, 0, 1.12]], [L.bloom + 1, [0, 0, 1.14]]]);
  let [x, y, z] = K(t);
  if (t > L.cut[0] && t < L.cut[1] + 0.4) {
    const { p } = cutPathAt(seg(t, L.cut[0] + 0.1, L.cut[1]));
    const k = 0.32 * Math.min(seg(t, L.cut[0], L.cut[0] + 0.4), 1 - seg(t, L.cut[1], L.cut[1] + 0.4));
    x = lerp(x, p[0], k); y = lerp(y, p[1], k);
  }
  if (t > L.bloom - 0.05) { const uu = t - L.bloom; z *= 1 + 0.07 * Math.exp(-uu * 5) * Math.sin(Math.min(uu * 14, Math.PI)); }
  return [x, y, z];
}

export type FoldCutUnfoldProps = {
  t: number;
  timeline?: FoldTimeline;
  front?: string;
  back?: string;
  /** 用内置相机（推近折角、跟刀尖、展开时拉开）；false 时纸固定在画面中央 */
  camera?: boolean;
  /** 纸在画面上的基础大小：半边长 = base × 画面短边 */
  base?: number;
  cx?: number; cy?: number;
};
/** 折—剪—展开整段（俯拍桌面）。放在 <PaperShot ground="rice" vignette={1}> 里 */
export const FoldCutUnfold: React.FC<FoldCutUnfoldProps> = ({ t, timeline: L = FOLD_DEMO, front = PAL.red, back = PAL.back, camera = true, base = 0.37, cx, cy }) => {
  const { W, H } = useU();
  const unit = (Math.min(W, H) * base) / TR;
  const [camx, camy, camz] = camera ? foldCamera(t, L) : [0, 0, 1];
  const S = unit * camz;
  const X = (cx ?? W / 2) - camx * S, Y = (cy ?? H / 2) - camy * S;
  const [f1, f2, f3] = L.folds, D = 0.55;
  const scraps: Scrap[] = [];
  const nS = Math.floor((Math.min(t, L.cut[1]) - L.cut[0]) / 0.25);
  for (let k = 0; k < nS; k++) { const t0 = L.cut[0] + k * 0.25, p = cutPathAt(seg(t0, L.cut[0] + 0.1, L.cut[1])).p; scraps.push({ t0, x: p[0], y: p[1], k }); }
  let body: React.ReactNode;
  if (t < f1) body = <Layer poly={SQ} color={front} scale={S} />;
  else if (t < f1 + D) {
    const s = foldS((t - f1) / D);
    body = <><Layer poly={([[-TR, 0], [TR, 0], [TR, TR], [-TR, TR]])} color={front} scale={S} /><Flap poly={[[-TR, -TR], [TR, -TR], [TR, 0], [-TR, 0]]} n={[0, 1]} s={s} front={front} back={back} scale={S} /></>;
  } else if (t < f2) body = <Layer poly={[[-TR, 0], [TR, 0], [TR, TR], [-TR, TR]]} color={back} scale={S} stack={1} />;
  else if (t < f2 + D) {
    const s = foldS((t - f2) / D);
    body = <><Layer poly={[[0, 0], [TR, 0], [TR, TR], [0, TR]]} color={back} scale={S} stack={1} /><Flap poly={[[-TR, 0], [0, 0], [0, TR], [-TR, TR]]} n={[1, 0]} s={s} front={back} back={front} scale={S} /></>;
  } else if (t < f3) body = <Layer poly={[[0, 0], [TR, 0], [TR, TR], [0, TR]]} color={front} scale={S} stack={3} />;
  else if (t < f3 + D) {
    const s = foldS((t - f3) / D);
    body = <><Layer poly={TRI} color={front} scale={S} stack={3} /><Flap poly={[[0, 0], [TR, TR], [0, TR]]} n={[-Math.SQRT1_2, Math.SQRT1_2]} s={s} front={front} back={back} scale={S} /></>;
  } else if (t < L.unfolds[0]) {
    // 剪：下面是已经剪好的楔形（几层错开 = 厚度），上面整块三角用沿刀路的圆蒙版逐步挖掉
    const uu = seg(t, L.cut[0] + 0.1, L.cut[1]), tip = cutPathAt(uu);
    let circles = "";
    const n = Math.floor(tip.s / 10);
    for (let k = 0; k <= n; k++) { const q = cutPathAt((k * 10) / PL[PL.length - 1]).p; circles += circleD(q[0], q[1], 62); }
    const edgeLen = PL[11], thd = Math.min(1, tip.s / edgeLen) * Q * 1.02;
    let corner = "";
    if (thd > 0) { const pts: Pt[] = [[900, -30]]; for (let i = 0; i <= 40; i++) { const a = -0.05 + ((thd + 0.05) * i) / 40; pts.push(pol(outerR(a) - 1, a)); } pts.push(pol(900, thd)); corner = toD(pts); }
    const ph = (((t - L.cut[0]) / 0.25) % 1 + 1) % 1;
    const open = t < L.cut[1] ? 0.1 + 0.42 * (0.5 + 0.5 * Math.cos(ph * Math.PI * 2)) : 0.5;
    const lift = seg(t, L.cut[1], L.cut[1] + 0.35), bk = 22 * 1.75, ca = Math.cos(tip.ang), sa = Math.sin(tip.ang);
    body = (
      <>
        {[3, 2, 1].map((i) => <g key={i} transform={`translate(${(i * 1.1) / S} ${(i * 1.4) / S})`} style={{ filter: "brightness(.62)" }}><Piece box={[-10, -10, TR + 10, TR + 10]} color={back} z={0} edge={0} scale={S}><WedgeMask /></Piece></g>)}
        <Piece box={[-10, -10, TR + 10, TR + 10]} color={back} scale={S}><WedgeMask /></Piece>
        <Piece box={[-4, -4, TR + 4, TR + 4]} color={back} scale={S} stack={4}>
          <Add d={toD(TRI)} />
          <Cut d={circles} />
          {corner ? <Cut d={corner} /> : null}
        </Piece>
        <Scraps t={t} scraps={scraps} scale={S} front={front} back={back} />
        {t < L.cut[1] + 0.35 ? <Scissors transform={`translate(${tip.p[0] - ca * bk + lift * 60} ${tip.p[1] - sa * bk - lift * 160}) scale(${1.75 * (1 + lift * 0.25)}) rotate(${tip.ang * 57.3})`} open={open} scale={S * 1.75} z={2.5 + lift * 3} /> : null}
      </>
    );
  } else {
    // 展开：楔形 8 份（D4），三次翻开
    const [u1, u2, u3] = L.unfolds, Dd = 0.2;
    const sOf = (t0: number) => (t < t0 ? -1 : t > t0 + Dd ? 1 : -Math.cos(Math.PI * EASE.out((t - t0) / Dd)));
    const sA = sOf(u1), sB = sOf(u2), sC = sOf(u3);
    const Rx: Mat = [-1, 0, 0, 1, 0, 0], Ry: Mat = [1, 0, 0, -1, 0, 0];
    const fA = flapM([-Math.SQRT1_2, Math.SQRT1_2], sA), fB = flapM([1, 0], sB), fC = flapM([0, 1], sC);
    const baseSet: { M: Mat; s: number }[] = [{ M: D4[0], s: 1 }, { M: mul(fA, D4[1]), s: sA }];
    let set = baseSet;
    if (t >= u2) set = set.concat(baseSet.map((c) => ({ M: mul(fB, mul(Rx, c.M)), s: sB })));
    if (t >= u3) set = set.concat(set.map((c) => ({ M: mul(fC, mul(Ry, c.M)), s: sC })));
    const sorted = set.slice().sort((a, b) => Number(b.s > 0.999) - Number(a.s > 0.999));
    body = (
      <>
        {sorted.map((c, i) => (
          <Piece key={i} box={[-10, -10, TR + 10, TR + 10]} color={c.s < 0 ? back : front} transform={matStr(c.M)} scale={S} z={1 + 4 * (1 - Math.abs(c.s))} seed={78}>
            <WedgeMask />
          </Piece>
        ))}
        <Scraps t={t} scraps={scraps} scale={S} front={front} back={back} />
      </>
    );
  }
  return (
    <PaperSvg>
      <g transform={`translate(${X} ${Y}) scale(${S})`}>{body}</g>
    </PaperSvg>
  );
};
