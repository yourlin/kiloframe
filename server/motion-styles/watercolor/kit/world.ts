// 一张连续的画出来的风景：四层视差（far/mid/main/fg）的平涂山脊和地面 + 植物 + 云 + 地平线墨笔。
// defineWorld 在 useWorld（useMemo）里只建一次；drawWorld 每帧按相机位置画。坐标是"设计单位"（横屏 1080 高 = 1080 单位，实际 px = 单位 × u）。
import { clamp, drawList, drawS, eio, fbm, hex2rgb, lerp, mistBand, mk, offscreen, qcurve, rgba, rnd, pick, polar, seg, sprite, ss, sway, washPoly, withSeed, type Sprite, type Stroke } from "./engine";
import { tussock, cloud as cloudGen, type Painted } from "./plants";
import { INK2, LAYERS, PAPER, PLANT, type LayerName, type ZonePalette } from "./theme";

/** 地面纹理：sand 长沙纹 · dry 短干痕 · grass 草簇 · leaf 绿叶点 · litter 深绿落叶 · none 无 */
export type GroundTexture = "sand" | "dry" | "grass" | "leaf" | "litter" | "none";
export type WorldZone = {
  name: string;
  /** 世界 x 范围（主层单位） */
  from: number; to: number;
  pal: ZonePalette;
  /** 远山、中景起伏幅度（单位，默认 45 / 22） */
  farAmp?: number; midAmp?: number;
  texture?: GroundTexture;
  /** 纹理颜色（默认按 texture 取） */
  texCols?: readonly string[];
  /** 地平线墨笔的颜色（默认 INK2，干旱区可用 #6e3a24） */
  horizon?: string;
};
export type WorldItem = {
  id?: string;
  layer: LayerName;
  /** 世界 x（主层单位；其他层按视差自动换算） */
  x: number;
  /** 生成器，参数是已乘层缩放的 sc */
  make: (sc: number) => Painted;
  scale?: number;
  /** 相对地平线下移（单位），默认 main 0～30 随机，其他 0～10 */
  dy?: number;
  /** 完成后的摇摆量：树 .006，灌木 .01，草蕨 .02～.03 */
  sway?: number;
  /** 按位置画入：进入画面后在多少单位的移动里画完（默认 380） */
  span?: number;
  alpha?: number;
  /** 按时间画入：[开始秒, 结束秒]（锁定画面时用），给了就不按位置 */
  paint?: [number, number];
  /** 爆发：这一秒起 0.9 秒内画完 */
  burst?: number;
  /** 画出来的变化：at 秒起 1.3 秒交叉淡到单色剪影（默认焦黑 #2a2320），regrow 秒起 2.4 秒画出新芽 */
  change?: { at: number; col?: string; regrow?: number };
};
export type WorldSpec = {
  seed: number;
  zones: WorldZone[];
  items: WorldItem[];
  /** 云：世界 x（视差 .2）、屏幕 y（单位） */
  clouds?: { x: number; y: number; scale?: number; col?: string }[];
  /** 地平线比例（占画面高），默认横屏 .69、竖屏 .6 */
  horizonAt?: number;
};
type Placed = WorldItem & { g: Painted; st: Stroke[]; spr: Sprite; dyv: number; ph: number; burnt?: Sprite; shoots?: Stroke[] };
type Strip = { cv: HTMLCanvasElement; x0: number; yTop: number; h: number; w: number; par: number };
export type World = { spec: WorldSpec; Wd: number; Hd: number; u: number; gy: (l: LayerName) => number; placed: Record<LayerName, Placed[]>; byId: Record<string, Placed>; strips: Record<"far" | "mid" | "ground", Strip>; horiz: { wx: number; s: Stroke }[]; clouds: { wx: number; y: number; spr: Sprite }[] };

const TEX: Record<GroundTexture, readonly string[]> = {
  sand: ["#c07e57"], dry: ["#b98f5f"], grass: PLANT.gold, leaf: ["#7f9268", "#6f835c", "#94a37c"], litter: ["#3f6b4f", "#56805a", "#2f5a45", "#6b8f5e"], none: [],
};

/** 建世界。W、H 是画面 px，u = min(W,H)/1080 */
export function defineWorld(spec: WorldSpec, W: number, H: number): World {
  const u = Math.min(W, H) / 1080, Wd = W / u, Hd = H / u;
  const mainGy = Hd * (spec.horizonAt ?? (W >= H ? 745 / 1080 : 0.6));
  const gy = (l: LayerName) => mainGy + (LAYERS[l].gy - LAYERS.main.gy) * 1080;
  const Z = spec.zones, X0 = Z[0].from, X1 = Z[Z.length - 1].to;
  const zoneOf = (wx: number) => Z.find((z) => wx < z.to) ?? Z[Z.length - 1];
  const ampAt = (wx0: number, key: "farAmp" | "midAmp", def: number) => {
    const wx = clamp(wx0, X0, X1);
    let v = 0, wid = 0;
    for (const z of Z) { const c = (z.from + z.to) / 2, half = (z.to - z.from) / 2 + 300, w = clamp(1 - Math.abs(wx - c) / half) ** 2; v += w * (z[key] ?? def); wid += w; }
    return v / (wid || 1);
  };
  const ridgeFar = (wx: number) => -ampAt(wx, "farAmp", 45) * (fbm(wx / 900) * 0.75 + fbm(wx / 260 + 9) * 0.35);
  const ridgeMid = (wx: number) => -ampAt(wx, "midAmp", 22) * (fbm(wx / 600 + 3) * 0.8 + fbm(wx / 180 + 5) * 0.3);
  const grad = (c: CanvasRenderingContext2D, par: number, key: keyof ZonePalette) => {
    const g = c.createLinearGradient(X0 * par, 0, X1 * par, 0);
    for (const z of Z) g.addColorStop(clamp(((z.from + z.to) / 2 - X0) / (X1 - X0)), z.pal[key]);
    return g;
  };
  return withSeed(spec.seed, () => {
    const mkStrip = (par: number, yTop: number, yBot: number): Strip & { c: CanvasRenderingContext2D } => {
      const x0 = X0 * par - Wd, x1 = X1 * par + Wd, w = x1 - x0, h = yBot - yTop, cv = offscreen(w * u, h * u), c = cv.getContext("2d")!;
      c.scale(u, u); c.translate(-x0, -yTop);
      return { cv, c, x0, yTop, h, w, par };
    };
    const bottom = Hd + 420;
    // 远山两层
    const F = mkStrip(0.25, gy("far") - 500, bottom);
    for (const [key, dy, a, k, off] of [["far2", -40, 0.5, 1.3, 3000], ["far", 0, 0.62, 1, 0]] as const) {
      const pts: [number, number][] = [];
      for (let wx = X0 - 4 * Wd; wx <= X1 + 4 * Wd; wx += 16) pts.push([wx * 0.25, gy("far") + dy + ridgeFar(wx + off) * k]);
      pts.push([(X1 + 4 * Wd) * 0.25, bottom], [(X0 - 4 * Wd) * 0.25, bottom]);
      washPoly(F.c, pts, grad(F.c, 0.25, key), a);
    }
    const M = mkStrip(0.55, gy("mid") - 450, bottom);
    { const pts: [number, number][] = []; for (let wx = X0 - 2 * Wd; wx <= X1 + 2 * Wd; wx += 12) pts.push([wx * 0.55, gy("mid") + ridgeMid(wx)]); pts.push([(X1 + 2 * Wd) * 0.55, bottom], [(X0 - 2 * Wd) * 0.55, bottom]); washPoly(M.c, pts, grad(M.c, 0.55, "mid"), 0.5); }
    const G = mkStrip(1, gy("main") - 12, bottom), gG = gy("main");
    {
      const pts: [number, number][] = [];
      for (let wx = X0 - Wd; wx <= X1 + Wd; wx += 20) pts.push([wx, gG + 2 + Math.sin(wx / 300) * 2]);
      pts.push([X1 + Wd, bottom], [X0 - Wd, bottom]);
      washPoly(G.c, pts, grad(G.c, 1, "ground"), 0.5);
      const v = G.c.createLinearGradient(0, gG, 0, gG + 335); v.addColorStop(0, rgba(PAPER, 0)); v.addColorStop(1, rgba(PAPER, 0.55));
      G.c.fillStyle = v; G.c.fillRect(X0 - Wd, gG, X1 - X0 + 2 * Wd, bottom - gG);
      for (let wx = X0; wx < X1;) {
        const z = zoneOf(wx), tex = z.texture ?? "none", cols = z.texCols ?? TEX[tex], y = rnd(gG + 20, Math.min(bottom, gG + 330) - 20);
        if (tex === "none" || !cols.length) { wx += 60; continue; }
        if (tex === "sand") { const L = rnd(80, 220); drawS(G.c, mk(qcurve(wx, y, wx + L, y + rnd(-6, 6), rnd(-10, 10), 10), rnd(2, 3.5), pick(cols), { prof: "leaf", nb: 0, a: 0.45 })); wx += rnd(20, 70); }
        else if (tex === "dry") { drawS(G.c, mk(qcurve(wx, y, wx + rnd(20, 60), y, rnd(-4, 4), 5), rnd(2, 3), pick(cols), { prof: "leaf", nb: 0, a: 0.4 })); wx += rnd(25, 70); }
        else if (tex === "grass") { for (let k = 0; k < 3; k++) drawS(G.c, mk(polar(wx + k * 4, y, -Math.PI / 2 + rnd(-0.4, 0.4), rnd(10, 22), 2, 4), 2, pick(cols), { prof: "tip", nb: 0, a: 0.6 })); wx += rnd(14, 40); }
        else if (tex === "leaf") { drawS(G.c, mk(qcurve(wx, y, wx + rnd(10, 25), y + rnd(-3, 3), 2, 4), rnd(4, 7), pick(cols), { prof: "leaf", nb: 0, a: 0.5 })); wx += rnd(12, 34); }
        else { drawS(G.c, mk(qcurve(wx, y, wx + rnd(8, 20), y + rnd(-4, 4), 2, 4), rnd(5, 8), pick(cols), { prof: "leaf", nb: 0, a: 0.55 })); wx += rnd(8, 22); }
      }
    }
    const horiz: { wx: number; s: Stroke }[] = [];
    for (let wx = X0 - Wd; wx < X1 + Wd; wx += 620) {
      const z = zoneOf(wx + 300);
      horiz.push({ wx, s: mk(qcurve(wx, gG + rnd(-2, 2), wx + 660, gG + rnd(-2, 2), rnd(-3, 3), 24), 5.2, z.horizon ?? INK2, { prof: "even", nb: 5, a: 0.88, rough: 0.3 }) });
    }
    const placed: Record<LayerName, Placed[]> = { far: [], mid: [], main: [], fg: [] }, byId: Record<string, Placed> = {};
    for (const it of spec.items) {
      const L = LAYERS[it.layer], g = it.make((it.scale ?? 1) * L.sc);
      if (!g.S.length) continue;
      const pl: Placed = { ...it, g, st: g.S, spr: sprite(g.S, null, u), dyv: it.dy ?? rnd(0, it.layer === "main" ? 30 : 10) + (it.layer === "far" ? ridgeFar(it.x) : 0), ph: rnd(0, 6.28) };
      if (it.change) {
        const woody = (g.woody as Stroke[] | undefined) ?? g.S;
        pl.burnt = sprite(woody, it.change.col ?? "#2a2320", u);
        pl.shoots = (g.shoots as Stroke[] | undefined) ?? tussock(rnd(0.6, 0.8), PLANT.shoots, 10).S;
      }
      placed[it.layer].push(pl);
      if (it.id) byId[it.id] = pl;
    }
    for (const k of Object.keys(placed) as LayerName[]) placed[k].sort((a, b) => a.dyv - b.dyv);
    const clouds = (spec.clouds ?? []).map((c) => ({ wx: c.x, y: c.y, spr: sprite(cloudGen(c.scale ?? 1, c.col ?? "#b6c0c0").S, null, u) }));
    const strip = (s: Strip & { c?: CanvasRenderingContext2D }): Strip => ({ cv: s.cv, x0: s.x0, yTop: s.yTop, h: s.h, w: s.w, par: s.par });
    return { spec, Wd, Hd, u, gy, placed, byId, strips: { far: strip(F), mid: strip(M), ground: strip(G) }, horiz, clouds };
  });
}

/** 区块权重混色（离区块 500 单位内渐变）：天空色、点睛色随相机变化 */
export function mixZone(world: World, camX: number, key: keyof ZonePalette) {
  let r = 0, g = 0, b = 0, s = 0;
  for (const z of world.spec.zones) {
    const w = clamp(1 - Math.max(z.from - camX, camX - z.to, 0) / 500);
    if (!w) continue;
    const c = hex2rgb(z.pal[key]); r += c[0] * w; g += c[1] * w; b += c[2] * w; s += w;
  }
  if (!s) return world.spec.zones[0].pal[key];
  return "#" + [r, g, b].map((v) => Math.round(v / s).toString(16).padStart(2, "0")).join("");
}

export type WorldView = {
  t: number;
  /** 相机：主层世界 x 在画面中心；camY 竖向上摇量（单位，向上为正） */
  camX: number; camY?: number;
  /** 刷边揭开 0～1（竖向波浪边从左扫到右），同时推着植物的画入前沿。默认 1 */
  reveal?: number;
  /** 地平线墨笔从左到右刷出 0～1，默认 1 */
  horizon?: number;
  /** 天色 0～1，默认 1 */
  sky?: number;
  /** 层间纸色雾带 0～1（湿润、远方），默认 0 */
  haze?: number;
  /** 天色之后、云和山之前调用（画太阳印、远处的东西）；c 在设计单位 */
  behind?: (c: CanvasRenderingContext2D) => void;
  /** 每画完一株主层植物后调用（画小动物、标注锚点、雨滴）；c 已平移到植物根部（单位） */
  hook?: (c: CanvasRenderingContext2D, pl: Placed, p: number) => void;
};

/** 植物在设计单位里的屏幕位置（根部） */
export function itemScreen(world: World, id: string, camX: number, camY = 0): [number, number] {
  const pl = world.byId[id];
  if (!pl) return [0, 0];
  const L = LAYERS[pl.layer];
  return [world.Wd / 2 + (pl.x - camX) * L.par, world.gy(pl.layer) + pl.dyv + camY * L.par];
}

/** 画整片风景（调用前 c 是 px 坐标；内部按 u 缩放） */
export function drawWorld(c: CanvasRenderingContext2D, world: World, v: WorldView) {
  const { Wd, Hd, u } = world, t = v.t, cx = v.camX, cy = v.camY ?? 0, rev = v.reveal ?? 1;
  c.save(); c.scale(u, u);
  const front = lerp(-300, Wd * 0.86, eio(rev));
  const skyA = v.sky ?? 1;
  if (skyA > 0) {
    const g = c.createLinearGradient(0, 0, 0, world.gy("main") + cy);
    g.addColorStop(0, rgba(PAPER, 0)); g.addColorStop(1, rgba(mixZone(world, cx, "sky"), 0.9 * skyA));
    c.fillStyle = g; c.fillRect(0, 0, Wd, world.gy("main") + cy);
  }
  if (v.behind) { c.save(); v.behind(c); c.restore(); }
  for (const cl of world.clouds) {
    const X = Wd / 2 + (cl.wx - cx) * 0.2, Y = cl.y + cy * 0.15;
    if (X + cl.spr.x1 < 0 || X + cl.spr.x0 > Wd) continue;
    c.globalAlpha = ss(seg(front, X - 200, X + 200));
    c.drawImage(cl.spr.cv, X + cl.spr.x0, Y + cl.spr.y0, cl.spr.x1 - cl.spr.x0, cl.spr.y1 - cl.spr.y0); c.globalAlpha = 1;
  }
  const stripAt = (s: Strip, r: number) => {
    const X = Wd / 2 - cx * s.par + s.x0, Y = s.yTop + cy * s.par;
    c.save();
    if (r < 1) {
      const R = lerp(-150, Wd + 180, r);
      c.beginPath(); c.moveTo(-10, -10);
      for (let y = -10; y <= Hd + 10; y += 40) c.lineTo(R + (fbm(y * 0.02) - 0.5) * 160, y);
      c.lineTo(-10, Hd + 10); c.closePath(); c.clip();
    }
    if (r > 0) c.drawImage(s.cv, X, Y, s.w, s.h);
    c.restore();
  };
  const plants = (lay: LayerName, hook?: WorldView["hook"]) => {
    const L = LAYERS[lay];
    for (const pl of world.placed[lay]) {
      const X = Wd / 2 + (pl.x - cx) * L.par, Y = world.gy(lay) + pl.dyv + cy * L.par;
      if (X + pl.spr.x1 < -60 || X + pl.spr.x0 > Wd + 60) continue;
      let p = pl.paint ? seg(t, pl.paint[0], pl.paint[1]) : clamp((front - X) / ((pl.span ?? 380) * Math.max(0.55, L.par)));
      if (pl.burst !== undefined) p = Math.max(p, seg(t, pl.burst, pl.burst + 0.9));
      if (pl.change && t > pl.change.at) p = 1;
      if (p <= 0) continue;
      const sk = pl.sway && p >= 1 ? sway(t, pl.sway, pl.ph) : 0;
      c.setTransform(u, 0, sk * u, u, X * u, Y * u);
      const al = pl.alpha ?? L.alpha;
      c.globalAlpha = al;
      const blit = (s: Sprite) => c.drawImage(s.cv, s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
      if (pl.change && pl.burnt && t > pl.change.at) {
        const k = seg(t, pl.change.at, pl.change.at + 1.3);
        if (k < 1) { c.globalAlpha = al * (1 - k); blit(pl.spr); }
        c.globalAlpha = al * k * (pl.g.woody ? 1 : 0.55); blit(pl.burnt); c.globalAlpha = 1;
        if (pl.change.regrow !== undefined && t > pl.change.regrow && pl.shoots) drawList(c, pl.shoots, seg(t, pl.change.regrow, pl.change.regrow + 2.4));
      } else if (p >= 1) blit(pl.spr);
      else drawList(c, pl.st, p);
      c.globalAlpha = 1;
      if (hook) hook(c, pl, p);
      c.setTransform(u, 0, 0, u, 0, 0);
    }
  };
  const haze = v.haze ?? 0;
  stripAt(world.strips.far, seg(rev, 0.12, 1));
  plants("far");
  mistBand(c, Wd, world.gy("far") - 120 + cy * 0.3, world.gy("far") + 80 + cy * 0.3, 0.55 * haze, PAPER);
  stripAt(world.strips.mid, seg(rev, 0.06, 0.94));
  plants("mid");
  mistBand(c, Wd, world.gy("mid") - 90 + cy * 0.6, world.gy("mid") + 90 + cy * 0.6, 0.35 * haze, PAPER);
  stripAt(world.strips.ground, seg(rev, 0, 0.88));
  const hz = v.horizon ?? 1;
  if (hz > 0) {
    const sweep = lerp(-100, Wd + 130, eio(hz));
    c.setTransform(u, 0, 0, u, (Wd / 2 - cx) * u, cy * u);
    for (const h of world.horiz) { const X = Wd / 2 + h.wx - cx; if (X > Wd || X + 700 < 0) continue; drawS(c, h.s, clamp((sweep - X) / 660)); }
    c.setTransform(u, 0, 0, u, 0, 0);
  }
  plants("main", v.hook);
  plants("fg");
  c.restore();
}
