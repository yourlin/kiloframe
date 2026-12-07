// 墨层：每套画面三张画布（wet 湿墨 / dry 干墨 / col 朱砂），合成器 InkPaper 把它们乘到宣纸上。
// 还有：缓存层（山体这种逐像素算的东西只算一次）、贴层、墨晕显现、写在画上的字。
import { InkCtx, VERM, blot as blotLite, mass as massLite } from "./brush";
import { clamp, vn2 } from "./noise";

export type Layers = {
  W: number; H: number;
  wet: HTMLCanvasElement; dry: HTMLCanvasElement; col: HTMLCanvasElement;
  /** 三个 2D 上下文，传给 draw / blot / mass 等 */
  ink: InkCtx;
  clear: () => void;
  /** 三层统一 setTransform(s,0,0,s,tx,ty)：世界坐标 → 画布 */
  xf: (s: number, tx: number, ty: number) => void;
};

const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

export function layerSet(W: number, H: number): Layers {
  const wet = canvas(W, H), dry = canvas(W, H), col = canvas(W, H);
  const ink: InkCtx = { wet: wet.getContext("2d")!, dry: dry.getContext("2d")!, col: col.getContext("2d")! };
  const all = [ink.wet, ink.dry, ink.col];
  return {
    W, H, wet, dry, col, ink,
    clear: () => { for (const c of all) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; c.clearRect(0, 0, W, H); } },
    xf: (s, tx, ty) => { for (const c of all) c.setTransform(s, 0, 0, s, tx, ty); },
  };
}

const CACHE = new Map<string, Layers>();
/**
 * 缓存层：同一个 key 只画一次（山体、整幅手卷这种静态内容）。
 * W、H 是缓存层的像素尺寸（可以比画面大，比如一幅长手卷）。
 */
export function cached(key: string, W: number, H: number, paint: (L: Layers) => void): Layers {
  const k = `${key}|${W}x${H}`;
  let L = CACHE.get(k);
  if (!L) { L = layerSet(W, H); paint(L); CACHE.set(k, L); }
  return L;
}

/** 把缓存层贴进目标层：缓存层的 (0,0) 放到画布 (tx,ty)，缩放 s */
export function blit(dst: Layers, src: Layers, tx = 0, ty = 0, s = 1, am = 1) {
  for (const k of ["wet", "dry", "col"] as const) {
    const c = dst.ink[k]; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = am;
    c.drawImage(src[k], tx, ty, src.W * s, src.H * s); c.restore();
  }
}

const TMP = new Map<string, { L: Layers; m: HTMLCanvasElement; r: HTMLCanvasElement }>();
/**
 * 墨晕显现：把缓存层按"正在扩散的一滴墨"的形状贴进目标层，前沿加一圈积墨水线。
 * center 是缓存层坐标里的墨滴中心，R 是半径（缓存层像素），R 从 0 长到盖住画面。
 */
export function blitReveal(dst: Layers, src: Layers, center: number[], R: number, tx = 0, ty = 0, s = 1) {
  if (R <= 0) return;
  if (R > Math.hypot(src.W, src.H) * 1.6) return blit(dst, src, tx, ty, s);
  const MW = Math.ceil(dst.W / 4), MH = Math.ceil(dst.H / 4), key = `${dst.W}x${dst.H}`;
  let T = TMP.get(key);
  if (!T) { T = { L: layerSet(dst.W, dst.H), m: canvas(MW, MH), r: canvas(MW, MH) }; TMP.set(key, T); }
  const cm = T.m.getContext("2d")!, cr = T.r.getContext("2d")!;
  const im = cm.createImageData(MW, MH), ir = cr.createImageData(MW, MH);
  for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
    const wx = (i * 4 + 2 - tx) / s, wy = (j * 4 + 2 - ty) / s;
    const d = Math.hypot(wx - center[0], wy - center[1]);
    const n = vn2(wx * 0.0035 + 3, wy * 0.0035) * 0.55 + vn2(wx * 0.014, wy * 0.014 + 7) * 0.3 + vn2(wx * 0.05, wy * 0.05) * 0.15;
    const dn = d * (0.62 + 0.8 * n);
    const a = clamp((R - dn) / (R * 0.06 + 10));
    const rim = Math.exp(-Math.pow((dn - R * 0.985) / (R * 0.025 + 6), 2));
    const o = (j * MW + i) * 4 + 3; im.data[o] = a * 255; ir.data[o] = rim * 255;
  }
  cm.putImageData(im, 0, 0); cr.putImageData(ir, 0, 0);
  const L = T.L;
  for (const k of ["wet", "dry", "col"] as const) {
    const c = L.ink[k]; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.clearRect(0, 0, dst.W, dst.H);
    c.drawImage(src[k], tx, ty, src.W * s, src.H * s);
    c.globalCompositeOperation = "destination-in"; c.imageSmoothingEnabled = true; c.drawImage(T.m, 0, 0, dst.W, dst.H);
    c.globalCompositeOperation = "source-over";
    const d = dst.ink[k]; d.save(); d.setTransform(1, 0, 0, 1, 0, 0); d.drawImage(L[k], 0, 0); d.restore();
  }
  // 前沿积墨：缓存层的湿墨 × 前沿带，叠两次
  const c = L.ink.wet; c.clearRect(0, 0, dst.W, dst.H);
  c.drawImage(src.wet, tx, ty, src.W * s, src.H * s);
  c.globalCompositeOperation = "destination-in"; c.drawImage(T.r, 0, 0, dst.W, dst.H); c.globalCompositeOperation = "source-over";
  const w = dst.ink.wet; w.save(); w.setTransform(1, 0, 0, 1, 0, 0); w.globalAlpha = 0.9; w.drawImage(L.wet, 0, 0); w.drawImage(L.wet, 0, 0); w.restore();
}

export const FONT_INK = '"Noto Sans CJK SC", sans-serif';

export type InkTextOpts = {
  /** 字号 px */ size: number;
  /** 0..1 出现进度：先湿（进 wet 层晕开）再干（dry 层清晰） */ a?: number;
  weight?: number;
  /** 字距 px */ tracking?: number;
  /** 竖排：每个字一格往下排（中文）；rotate 时整行转 90°（西文） */ vertical?: boolean | "rotate";
  align?: "left" | "center";
};
/**
 * 写在画上的字（片名、题款）：画进墨层，跟着画面一起晕开、一起移动。
 * (x,y)：横排是第一个字的左基线；竖排是这一列顶端的中心。
 */
export function inkText(L: Layers, text: string, x: number, y: number, o: InkTextOpts) {
  const a = o.a ?? 1; if (a <= 0) return;
  const size = o.size, wt = o.weight ?? 500, tr = o.tracking ?? 0;
  for (const [ctx, k] of [[L.ink.wet, (1 - clamp(a)) * 0.6], [L.ink.dry, clamp(a)]] as [CanvasRenderingContext2D, number][]) {
    if (k <= 0.003) continue;
    ctx.save(); ctx.globalAlpha = clamp(k * 0.9); ctx.fillStyle = "#000";
    ctx.font = `${wt} ${size}px ${FONT_INK}`; ctx.textBaseline = "alphabetic";
    if (o.vertical === true) {
      ctx.textAlign = "center";
      [...text].forEach((ch, i) => ctx.fillText(ch, x, y + size * 0.88 + i * (size + tr)));
    } else if (o.vertical === "rotate") {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = `${tr}px`;
      ctx.translate(x - size * 0.35, y); ctx.rotate(Math.PI / 2); ctx.textAlign = "left"; ctx.fillText(text, 0, 0);
    } else {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = `${tr}px`;
      ctx.textAlign = o.align ?? "left"; ctx.fillText(text, x, y);
    }
    ctx.restore();
  }
}

/** 白文方印（朱砂方块里挖出篆意的白线）。画进 col 层。size px，(x,y) 左上角。glyph 选印文：水纹 / 山 / 一横 */
export function seal(L: Layers, x: number, y: number, size: number, am = 1, seed = 3, glyph: "water" | "mountain" | "dot" = "water") {
  if (am <= 0) return;
  const c = L.ink.col; c.save(); c.translate(x, y);
  const S = size, jit = S * 0.018, vn = (v: number) => vn2(v, seed * 0.37);
  c.beginPath();
  const N = 28;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * 4, side = Math.floor(t), u = t - side;
    let px: number, py: number;
    if (side === 0) { px = u * S; py = 0; } else if (side === 1) { px = S; py = u * S; } else if (side === 2) { px = S - u * S; py = S; } else { px = 0; py = S - u * S; }
    px += (vn(seed + i * 1.3) - 0.5) * jit * 2; py += (vn(seed + 40 + i * 1.3) - 0.5) * jit * 2;
    if (i) c.lineTo(px, py); else c.moveTo(px, py);
  }
  c.closePath(); c.fillStyle = `rgba(${VERM.join(",")},${clamp(am)})`; c.fill();
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = "#000"; c.strokeStyle = "#000"; c.lineCap = "round"; c.lineJoin = "round"; c.lineWidth = S * 0.085;
  const P = (pts: number[][]) => { c.beginPath(); pts.forEach(([a, b], i) => { const X = a * S + (vn(seed + i * 2.1 + a * 9) - 0.5) * jit, Y = b * S + (vn(seed + 7 + i * 2.1 + b * 9) - 0.5) * jit; if (i) c.lineTo(X, Y); else c.moveTo(X, Y); }); c.stroke(); };
  if (glyph === "water") {
    P([[0.5, 0.12], [0.5, 0.3], [0.42, 0.4], [0.5, 0.5], [0.58, 0.6], [0.5, 0.7], [0.5, 0.88]]);
    P([[0.3, 0.16], [0.3, 0.3], [0.2, 0.38], [0.2, 0.46]]);
    P([[0.17, 0.58], [0.28, 0.64], [0.28, 0.8], [0.34, 0.86]]);
    P([[0.7, 0.16], [0.7, 0.3], [0.8, 0.38], [0.8, 0.46]]);
    P([[0.83, 0.58], [0.72, 0.64], [0.72, 0.8], [0.66, 0.86]]);
  } else if (glyph === "mountain") {
    P([[0.5, 0.14], [0.5, 0.82]]); P([[0.2, 0.36], [0.2, 0.82], [0.8, 0.82], [0.8, 0.36]]);
  } else {
    P([[0.18, 0.5], [0.82, 0.5]]);
  }
  c.lineWidth = 1;
  for (let i = 0; i < 70; i++) { const a = vn(seed + i * 3.7), b = vn(seed + 91 + i * 2.9); c.globalAlpha = 0.5 + 0.5 * vn(i * 1.1); c.beginPath(); c.arc(a * S, b * S, S * (0.004 + 0.012 * vn(i * 5.3)), 0, 7); c.fill(); }
  c.restore();
}

/**
 * 一刀两断（劈开一块墨）：line = [x0,y0,x1,y1] 是切线（画布坐标），k 0..1 是劈开后的进度。
 * 切线上方的一半升起、微转、淡去；下方的一半下沉、压扁。paint(am) 按给定透明度把这块墨画一遍（会被调两次）。
 * 注意：切开要等那一笔完全扫过之后才开始（k 从 0 起）。
 */
export function splitDraw(L: Layers, line: number[], k: number, paint: (am: number) => void, o: { lift?: number; slump?: number } = {}) {
  const [x0, y0, x1, y1] = line, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = dy / len, ny = -dx / len; // 法线朝上
  const far = Math.max(L.W, L.H) * 3;
  const lift = (o.lift ?? 0.14 * L.H) * k, slump = (o.slump ?? 0.05 * L.H) * k;
  const all = [L.ink.wet, L.ink.dry, L.ink.col];
  const half = (up: boolean) => {
    const sg = up ? 1 : -1;
    for (const c of all) {
      c.save(); c.beginPath();
      c.moveTo(x0 - dx * far / len, y0 - dy * far / len); c.lineTo(x1 + dx * far / len, y1 + dy * far / len);
      c.lineTo(x1 + dx * far / len + nx * far * sg, y1 + dy * far / len + ny * far * sg); c.lineTo(x0 - dx * far / len + nx * far * sg, y0 - dy * far / len + ny * far * sg);
      c.closePath(); c.clip();
      if (up) { c.translate(cx, cy - lift); c.rotate(-0.06 * k); c.translate(-cx, -cy); }
      else { c.translate(cx, cy + slump); c.scale(1, 1 - 0.18 * k); c.translate(-cx, -cy); }
    }
    paint(up ? clamp(1 - k * 0.95) : clamp(1 - k * 0.25));
    for (const c of all) c.restore();
  };
  if (k <= 0) { paint(1); return; }
  half(true); half(false);
}

/** 溅墨：沿方向 (dx,dy) 飞出的一串墨点，age 秒后受重力下落、淡去（劈开、落笔时用） */
export function splatter(L: Layers, x: number, y: number, dx: number, dy: number, age: number, n = 30, s = 1, seed = 61) {
  if (age < 0) return;
  let a = mulberryLite(seed);
  for (let i = 0; i < n; i++) {
    a = (a * 16807) % 2147483647; const r1 = a / 2147483647; a = (a * 16807) % 2147483647; const r2 = a / 2147483647; a = (a * 16807) % 2147483647; const r3 = a / 2147483647;
    const sp = (300 + r1 * 900) * s, ang = Math.atan2(dy, dx) + (r2 - 0.5) * 0.9;
    const px = x + Math.cos(ang) * sp * age, py = y + Math.sin(ang) * sp * age + 900 * s * age * age;
    const al = clamp(1 - age / (0.9 + r3 * 0.8)) * 0.8;
    if (al > 0) blotLite(L.ink.wet, px, py, (2 + r3 * 7) * s, al, r1 * 3, 0.6 + r2 * 0.4, i);
  }
}
const mulberryLite = (s: number) => (Math.abs(Math.floor(s * 9301 + 49297)) % 2147483646) + 1;

/** 留白即物：把一块墨"提"掉，露出纸白（门开、人群分开）。poly 多边形 px，a 0..1 擦掉的程度，jit 边缘抖动 px */
export function liftInk(L: Layers, poly: number[][], a: number, jit = 4, seed = 0) {
  if (a <= 0) return;
  for (const c of [L.ink.wet, L.ink.dry]) {
    c.save(); c.globalCompositeOperation = "destination-out";
    massLite(c, poly, clamp(a), jit, seed);
    c.restore();
  }
}

/**
 * 云雾：水墨里雾是"留白"，不是灰色的块——把一条横带里的墨擦淡，露出纸。
 * y 带的中心线 px，h 带高 px，a 0..1 雾的浓度（擦掉多少），drift 横向漂移 px（随时间传 t*速度），seed 种子。
 * 擦的形状是两层噪声，带上下边缘是软的；多条雾带上下错开用。
 */
export function mistBand(L: Layers, y: number, h: number, a: number, drift = 0, seed = 1) {
  if (a <= 0) return;
  const MW = Math.ceil(L.W / 4), MH = Math.ceil(L.H / 4);
  const key = `mist|${MW}x${MH}`;
  let T = TMP.get(key);
  if (!T) { T = { L: layerSet(1, 1), m: canvas(MW, MH), r: canvas(1, 1) }; TMP.set(key, T); }
  const cm = T.m.getContext("2d")!, im = cm.createImageData(MW, MH);
  for (let j = 0; j < MH; j++) {
    const py = j * 4 + 2, dy = (py - y) / (h / 2);
    if (Math.abs(dy) > 1.6) continue;
    for (let i = 0; i < MW; i++) {
      const px = i * 4 + 2 + drift;
      const n = vn2(px * 0.004 + seed, py * 0.012) * 0.6 + vn2(px * 0.013, py * 0.03 + seed * 3) * 0.4;
      const edge = Math.abs(dy) + (n - 0.5) * 1.1;
      const v = clamp(1 - edge) * clamp(0.35 + n);
      im.data[(j * MW + i) * 4 + 3] = clamp(v * a) * 255;
    }
  }
  cm.putImageData(im, 0, 0);
  for (const c of [L.ink.wet, L.ink.dry]) {
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "destination-out"; c.imageSmoothingEnabled = true;
    c.drawImage(T.m, 0, 0, L.W, L.H); c.restore();
  }
}
