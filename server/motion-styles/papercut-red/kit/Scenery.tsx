// 布景：远山（锯齿山脊 + 云纹）、房子（翘檐、锯齿瓦、窗洞、门、对联条）、梅枝（花是孔）、打孔雪 / 星、窗格、灯笼、视差层。
// 所有布景都是 <Piece>：直接放进 <PaperSvg>，用 transform 摆位置。
import React from "react";
import { Pt, Pl, P, TAU, circleD, rectD, rnd, toD, ellipsePoly } from "./geom";
import { along, cloudCut, crescent, crescentRows, dots, plum, sawEdge, sawRow, swirl, taperD } from "./motifs";
import { Add, Cut, Inset, Piece } from "./Paper";
import { FAMILY, PAL, useU } from "./theme";

/** 视差层：镜头横摇时，depth 越小（远）移动越少。camX/camY = 镜头位置（px），zoom 绕画面中心 */
export const Layer: React.FC<{ depth?: number; camX?: number; camY?: number; zoom?: number; children: React.ReactNode }> = ({ depth = 1, camX = 0, camY = 0, zoom = 1, children }) => {
  const { W, H } = useU();
  const z = 1 + (zoom - 1) * depth;
  return <g transform={`translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2 - camX * depth} ${-H / 2 - camY * depth})`}>{children}</g>;
};

export type HillsProps = { y: number; w?: number; x?: number; height?: number; color?: string; seed?: number; scale?: number; clouds?: boolean; z?: number; /** 山体向下延伸多少 px（盖住后面升起的东西） */ bottom?: number };
/** 一层山：锯齿山脊 + 山体云纹 + 脊下一道刻线。y = 山脚（画面 px），height = 起伏（px） */
export const Hills: React.FC<HillsProps> = ({ y, w, x = 0, height = 260, color = FAMILY.night.far, seed = 81, scale = 1, clouds = true, z = 1, bottom = 400 }) => {
  const { W, u } = useU();
  const ww = w ?? W * 1.4, hs = (height / 300) * scale;
  const top: Pt[] = [];
  for (let xx = -ww / 2; xx <= ww / 2; xx += 20 * u) { const uu = xx / ww; top.push([xx, -(160 + 140 * Math.sin(uu * 7.3 + seed) + 70 * Math.sin(uu * 17.1 + seed * 2) + 40 * Math.sin(uu * 31 + seed)) * hs * 0.9 - 60 * hs]); }
  const ridge = sawEdge(top, 16 * hs, 30 * u, 1, 0.9, seed);
  const pts = [...ridge, [ww / 2, bottom * u] as Pt, [-ww / 2, bottom * u] as Pt];
  let cl = "";
  if (clouds) for (let k = 0; k < 9; k++) cl += cloudCut(-ww / 2 + ((k + 0.5) * ww) / 9 + (rnd(k, seed) - 0.5) * 120 * u, -80 * hs - rnd(k, seed + 1) * 60 * hs, 26 * hs, 3.2 * u, rnd(k, seed + 2) * 6, k % 2 ? 1 : -1);
  return (
    <Piece box={[-ww / 2 - 4, -440 * hs, ww / 2 + 4, bottom * u + 4]} color={color} seed={seed} z={z} transform={`translate(${x + (W / 2)} ${y})`}>
      <Add d={toD(pts)} />
      {clouds ? <Cut d={cl} /> : null}
      <Cut d={taperD(top.map(([a, b]) => [a, b + 34 * hs] as Pt), 3.4 * u)} />
    </Piece>
  );
};

export type HouseProps = { x: number; y: number; s?: number; w?: number; h?: number; color?: string; seed?: number; win?: { x: number; y: number; w: number; h: number } | { x: number; y: number; r: number }; door?: boolean; z?: number };
/** 房子窗洞的位置（片坐标，原点 = 墙底中心），用来在房子后面放 GlowWindow */
export const houseWindow = (w = 420, h = 230) => ({ x: -w * 0.26, y: -h * 0.62, w: w * 0.26, h: h * 0.36 });
/** 房子：翘檐屋顶 + 锯齿瓦 + 屋脊卷 + 檐下圆孔 + 窗洞 + 门和对联条 + 菱形斗方 + 月牙砖墙基 + 内刻线。原点 = 墙底中心；s = 缩放 */
export const House: React.FC<HouseProps> = ({ x, y, s = 1, w = 420, h = 230, color = PAL.red, seed = 71, win, door = true, z = 1 }) => {
  const rh = h * 0.62, ew = w / 2 + 60, eave = -h + 6, ridge = -h - rh;
  const wn = win ?? houseWindow(w, h);
  const roof: Pt[] = [[-ew - 30, eave - 44], [-ew - 8, eave - 22], [-ew + 30, eave - 8], [0, eave - 2], [ew - 30, eave - 8], [ew + 8, eave - 22], [ew + 30, eave - 44], [ew + 10, eave - 34], [ew - 40, eave - 30], [w * 0.36, ridge + 14], [w * 0.36 + 24, ridge - 26], [w * 0.36 + 8, ridge - 30], [w * 0.34, ridge], [-w * 0.34, ridge], [-w * 0.36 - 8, ridge - 30], [-w * 0.36 - 24, ridge - 26], [-w * 0.36, ridge + 14], [-ew + 40, eave - 30], [-ew - 10, eave - 34]];
  const wall = toD(Pl([[-w / 2, eave - 4], [w / 2, eave - 4], [w / 2 + 4, -2], [w / 2 + 14, 0], [-w / 2 - 14, 0], [-w / 2 - 4, -2]], true, 0.3, seed + 1));
  let tiles = "";
  for (let k = 0; k < 4; k++) {
    const yy = ridge + 14 + ((eave - 34 - ridge - 14) * (k + 0.6)) / 4, half = w * 0.34 + ((ew - 30 - w * 0.34) * (k + 0.6)) / 4;
    tiles += sawRow([[-half, yy], [half, yy]], 11, 10, -1, 0.7) + taperD([[-half - 4, yy + 2], [0, yy + 3], [half + 4, yy + 2]], 2.4);
  }
  const dx = w * 0.2, dw = w * 0.24, dh = h * 0.7;
  const winD = "r" in wn ? circleD(wn.x, wn.y, wn.r) : rectD(wn.x - wn.w / 2, wn.y - wn.h / 2, wn.w, wn.h);
  const frame = "r" in wn ? circleD(wn.x, wn.y, wn.r + 10) + circleD(wn.x, wn.y, wn.r + 7) : rectD(wn.x - wn.w / 2 - 10, wn.y - wn.h / 2 - 10, wn.w + 20, wn.h + 20) + rectD(wn.x - wn.w / 2 - 7, wn.y - wn.h / 2 - 7, wn.w + 14, wn.h + 14);
  const ring = (x0: number, y0: number, ww: number, hh: number, g: number) => rectD(x0, y0, ww, hh) + rectD(x0 + g, y0 + g, ww - 2 * g, hh - 2 * g);
  return (
    <Piece box={[-ew - 40, ridge - 40, ew + 40, 12]} color={color} seed={seed} z={z} scale={s} transform={`translate(${x} ${y}) scale(${s})`}>
      <Add d={toD(Pl(roof, true, 0.4, seed))} />
      <Add d={wall} />
      <Cut d={swirl(w * 0.36 + 10, ridge - 14, 12, 1.5, 3.4, 0, 1) + swirl(-w * 0.36 - 10, ridge - 14, 12, 1.5, 3.4, Math.PI, -1)} />
      <Cut d={tiles + taperD([[-w * 0.33, ridge + 8], [0, ridge + 9], [w * 0.33, ridge + 8]], 3)} />
      <Cut d={dots(along([[-ew + 30, eave - 18], [ew - 30, eave - 18]], 22).map((p) => [p.x, p.y] as Pt), 3.2)} />
      <Cut d={winD} />
      <Cut d={frame} rule="evenodd" />
      {door ? (
        <>
          <Cut d={taperD([[dx, -dh + 4], [dx, -dh / 2], [dx, -4]], 3)} />
          <Cut d={ring(dx - dw / 2, -dh, dw, dh + 4, 4)} rule="evenodd" />
          <Cut d={crescent(dx - 9, -dh * 0.5, 5, 0, TAU - 0.01, 2.2) + crescent(dx + 9, -dh * 0.5, 5, 0, TAU - 0.01, 2.2)} />
          <Cut d={ring(dx - dw / 2 - 23, -dh + 6, 18, dh - 14, 2.5) + ring(dx + dw / 2 + 5, -dh + 6, 18, dh - 14, 2.5)} rule="evenodd" />
          <Cut d={ring(dx - dw / 2 - 4, -dh - 24, dw + 8, 15, 2.5)} rule="evenodd" />
          <Cut d={toD([[dx, -dh * 0.72 - dw * 0.2], [dx + dw * 0.2, -dh * 0.72], [dx, -dh * 0.72 + dw * 0.2], [dx - dw * 0.2, -dh * 0.72]]) + toD([[dx, -dh * 0.72 - dw * 0.2 + 3], [dx - dw * 0.2 + 3, -dh * 0.72], [dx, -dh * 0.72 + dw * 0.2 - 3], [dx + dw * 0.2 - 3, -dh * 0.72]])} rule="evenodd" />
        </>
      ) : null}
      <Cut d={crescentRows(-w / 2, -16, w / 2, -6, 9, 3, 0, 0.7)} />
      <Cut d={taperD([[-w / 2, -20], [0, -21], [w / 2, -20]], 2.4)} />
      <Inset d={wall} ins={4} gap={1.6} />
    </Piece>
  );
};

/** 梅枝：红纸枝干，花是梅花孔、花苞是圆孔。原点 = 枝根；s 缩放；dir = 1 向右上、-1 向左上 */
export const PlumBranch: React.FC<{ x: number; y: number; s?: number; dir?: number; color?: string; seed?: number; z?: number }> = ({ x, y, s = 1, dir = 1, color = PAL.red, seed = 91, z = 1 }) => {
  const segs: { a: Pt; b: Pt; w: number }[] = [];
  const grow = (x0: number, y0: number, a: number, L: number, w: number, d: number, k: number) => {
    const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L;
    segs.push({ a: [x0, y0], b: [x1, y1], w });
    if (d <= 0) return;
    grow(x1, y1, a - 0.45 - rnd(k, seed) * 0.3, L * 0.7, w * 0.62, d - 1, k * 2 + 1);
    grow(x1, y1, a + 0.35 + rnd(k, seed + 1) * 0.3, L * 0.62, w * 0.6, d - 1, k * 2 + 2);
  };
  grow(0, 0, -Math.PI / 2 + 0.35, 170, 22, 3, 1);
  let body = "";
  for (const sg of segs) {
    const dx = sg.b[0] - sg.a[0], dy = sg.b[1] - sg.a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    body += toD(P([[sg.a[0] + nx * sg.w / 2, sg.a[1] + ny * sg.w / 2], [sg.b[0] + nx * sg.w * 0.3, sg.b[1] + ny * sg.w * 0.3], [sg.b[0] + dx / l * sg.w * 0.4, sg.b[1] + dy / l * sg.w * 0.4], [sg.b[0] - nx * sg.w * 0.3, sg.b[1] - ny * sg.w * 0.3], [sg.a[0] - nx * sg.w / 2, sg.a[1] - ny * sg.w / 2]], true, 0.4, seed));
  }
  const tips = segs.filter((_, i) => i > 0);
  let flowers = "", holes = "";
  tips.forEach((sg, i) => {
    const fx = sg.b[0], fy = sg.b[1], r = 13 + rnd(i, seed + 3) * 6;
    flowers += circleD(fx, fy, r * 1.15);
    holes += plum(fx, fy, r, rnd(i, seed + 4) * 6);
  });
  return (
    <Piece box={[-260, -520, 260, 30]} color={color} seed={seed} z={z} scale={s} transform={`translate(${x} ${y}) scale(${s * dir} ${s})`}>
      <Add d={body} />
      <Add d={flowers} />
      <Cut d={holes} />
    </Piece>
  );
};

/** 打孔雪 / 星：一层浅色小圆纸点（画面 px）。fall = 每秒下落 px（雪，默认 #7a88ba）；0 = 星（默认奶白 #efe6cf，大小不一）。size 是倍数（不用再乘 u） */
export const PunchedSnow: React.FC<{ t: number; n?: number; color?: string; fall?: number; seed?: number; area?: [number, number, number, number]; size?: number }> = ({ t, n = 90, color, fall = 40, seed = 5, area, size = 1 }) => {
  const { W, H, u } = useU();
  const col = color ?? (fall ? FAMILY.night.snow : "#efe6cf");
  const [ax, ay, aw, ah] = area ?? [0, 0, W, H];
  return (
    <g>
      {Array.from({ length: n }, (_, k) => {
        const r = (2 + rnd(k, seed + 2) * 4.5) * u * size;
        const yy = ay + ((rnd(k, seed + 1) * ah + t * fall * u * (0.6 + rnd(k, seed + 3) * 0.8)) % ah);
        const xx = ax + rnd(k, seed) * aw + Math.sin(t * 1.3 + k) * 6 * u * (fall ? 1 : 0);
        return <circle key={k} cx={xx} cy={yy} r={fall ? r : r * 1.3} fill={col} opacity={0.75 + 0.25 * rnd(k, seed + 4)} />;
      })}
    </g>
  );
};

/** 窗格：外框 + 细格条，每个交点一个圆座、座上剪五瓣梅花孔。x,y = 左上，n × m 格 */
export const Lattice: React.FC<{ x: number; y: number; w: number; h: number; n?: number; m?: number; color?: string; frame?: number; bar?: number; z?: number }> = ({ x, y, w, h, n = 4, m = 4, color = FAMILY.night.near, frame = 48, bar = 16, z = 1 }) => {
  const { u } = useU();
  const F = frame * u, B = bar * u;
  let add = rectD(0, 0, w, h), cut = rectD(F, F, w - 2 * F, h - 2 * F), nodes = "", plums = "";
  const cw = (w - 2 * F) / n, ch = (h - 2 * F) / m;
  let bars = "";
  for (let i = 1; i < n; i++) bars += rectD(F + cw * i - B / 2, F, B, h - 2 * F);
  for (let j = 1; j < m; j++) bars += rectD(F, F + ch * j - B / 2, w - 2 * F, B);
  for (let i = 1; i < n; i++) for (let j = 1; j < m; j++) { const cx = F + cw * i, cy = F + ch * j; nodes += circleD(cx, cy, B * 1.5); plums += plum(cx, cy, B * 0.9); }
  return (
    <Piece box={[-4, -4, w + 4, h + 4]} color={color} z={z} seed={33} transform={`translate(${x} ${y})`}>
      <Add d={add} />
      <Cut d={cut} />
      <Add d={bars + nodes} />
      <Cut d={plums} />
      <Inset d={rectD(0, 0, w, h)} ins={6 * u} gap={2 * u} />
    </Piece>
  );
};

/** 灯笼（阴刻）：椭圆灯身 + 肋间竖缝 + 灯帽 + 流苏。x,y = 灯身中心，h = 灯身高（px） */
export const Lantern: React.FC<{ x: number; y: number; h: number; color?: string; seed?: number; z?: number; rot?: number }> = ({ x, y, h, color = PAL.red, seed = 51, z = 1, rot = 0 }) => {
  const w = h * 1.15;
  const body = toD(ellipsePoly(0, 0, w / 2, h / 2, 0, 48));
  let ribs = "";
  for (const v of [-0.36, -0.12, 0.12, 0.36]) { const pts: Pt[] = []; for (let i = 0; i <= 16; i++) { const yy = -h * 0.38 + (h * 0.76 * i) / 16, b = Math.sqrt(Math.max(0, 1 - (yy / (h * 0.5)) ** 2)); pts.push([v * w * b, yy]); } ribs += taperD(pts, w * 0.06); }
  const capT = rectD(-w * 0.28, -h * 0.58, w * 0.56, h * 0.12), capB = rectD(-w * 0.24, h * 0.46, w * 0.48, h * 0.12);
  const tassel = toD([[-h * 0.03, h * 0.58], [h * 0.03, h * 0.58], [h * 0.07, h * 0.95], [-h * 0.07, h * 0.95]]);
  return (
    <Piece box={[-w / 2 - 4, -h * 0.7, w / 2 + 4, h + 4]} color={color} seed={seed} z={z} transform={`translate(${x} ${y}) rotate(${rot * 57.3})`}>
      <Add d={body + capT + capB + tassel} />
      <Add d={rectD(-h * 0.015, -h * 0.75, h * 0.03, h * 0.2)} />
      <Cut d={ribs} />
      <Cut d={sawRow([[-h * 0.07, h * 0.9], [h * 0.07, h * 0.9]], h * 0.25, h * 0.03, -1, 0.5)} />
    </Piece>
  );
};
