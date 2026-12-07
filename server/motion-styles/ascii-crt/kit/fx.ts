// 招牌手法：握手乱码、文本面板、字母落成图（文字变成画面）、推进到一个字里面（分形推进）。
import { getAtlas, GH, GW } from "./atlas";
import { cellGlyph, CellGlyph, CellOpts, Cells } from "./picture";
import { clamp, EASE, hsh, lerp } from "./motion";
import { Chan, Level, Term, View } from "./term";

// ---------------- 文本面板 ----------------
/** "LABEL ........ VALUE"：点线引导，总宽 w 列 */
export const leader = (label: string, value: string, w = 40) =>
  label + " " + ".".repeat(Math.max(2, w - label.length - value.length - 2)) + " " + value;
/** 字符线框面板：+---- TITLE ----+ / | 内容 | / +-----+，返回行数组（内宽 w） */
export const panel = (title: string, rows: string[], w = 21): string[] => {
  const t = title ? ` ${title} ` : "";
  const l = Math.floor((w + 2 - t.length) / 2);
  const top = "+" + "-".repeat(l) + t + "-".repeat(w + 2 - l - t.length) + "+";
  return [top, ...rows.map((r) => "| " + r.padEnd(w).slice(0, w) + " |"), "+" + "-".repeat(w + 2) + "+"];
};
/** 画面板：框线 .5、内容 .85 */
export const drawPanel = (term: Term, lines: string[], col: number, row: number, view: View, amp = 1) =>
  lines.forEach((s, k) => term.text(s, col, row + k, view, (k === 0 || k === lines.length - 1 ? 0.5 : 0.85) * amp));

// ---------------- 握手乱码 ----------------
const GARB = "!\"#$%&'()*+,-./0123456789:;<=>?@[\\]^_`{|}~ABCDEFGHJKMNPQRSTUVWXYZ";
/** 乱码冲刷屏幕：rows 行从 t0 起每 .035 s 多一行，每秒换 24 次；amp 可以乘 decay() 做余辉收尾 */
export const garbage = (term: Term, t: number, t0: number, view: View, rows = 20, cols = 78, amp = 1) => {
  const f = Math.floor(t * 24);
  const env = (0.6 + 0.4 * Math.sin(t * 23) * Math.sin(t * 7.3)) * amp;
  for (let r = 0; r < rows; r++) {
    if (t < t0 + r * 0.035) continue;
    let s = "";
    const len = Math.floor(cols * 0.25) + Math.floor(hsh(r, f) * cols * 0.75);
    for (let c = 0; c < len; c++) s += hsh(r * 131 + c, f * 17) < 0.18 ? " " : GARB[Math.floor(hsh(c * 7 + r, f * 3 + 1) * GARB.length)];
    term.text(s, 0, r, view, env * (0.45 + 0.55 * hsh(r, f + 9)));
  }
};

// ---------------- 字母落成图 ----------------
export type FallPart = { i: number; j: number; X: number; Y: number; q: CellGlyph; s: number; sx: number; sy: number; dep: number; arr: number };
export type Fall = {
  parts: FallPart[];
  src: { ch: string; x: number; y: number; deps: number[] }[];
  view: View;
  srcView: View;
  t0: number;
};
/**
 * 一句话拆开、按墨量落成一幅字符画。句子里的字母就是密度表（ramp 用 makeRamp(句子) 建），画里只有这句话的字母。
 * - sentence / srcView：句子和它所在的网格（第 0 行、第 0 列起）
 * - cells / view / ramp：目标字符画（Negative.cells() 的结果）和它的网格
 * - t0：开始拆分的时刻；spread：从下往上铺满要多久（默认 1.35 s）
 * 用 drawFall(term, fall, t) 画；落位之后接着用 drawCells 画同一张图即可（drawFall 在全部落完后也会一直画着）。
 */
export const buildFall = (
  sentence: string,
  srcView: View,
  cells: Cells,
  view: View,
  ramp: Level[],
  t0: number,
  o: CellOpts & { spread?: number; H?: number; keep?: (i: number, j: number) => boolean } = {},
): Fall => {
  const src = [...sentence]
    .map((ch, k) => ({ ch, x: srcView.ox + (k + 0.5) * srcView.cw, y: srcView.oy + srcView.cw, deps: [] as number[] }))
    .filter((s) => s.ch !== " ");
  const parts: FallPart[] = [];
  const H = o.H ?? 1080;
  const spread = o.spread ?? 1.35;
  for (let j = 0; j < cells.rows; j++)
    for (let i = 0; i < cells.cols; i++) {
      if (o.keep && !o.keep(i, j)) continue;
      const q = cellGlyph(cells, i, j, ramp, o);
      if (!q) continue;
      const X = view.ox + (i + 0.5) * view.cw;
      const Y = view.oy + (j + 0.5) * view.cw * 2;
      const cand = src.map((s, k) => ({ s, k })).filter((e) => e.s.ch.toUpperCase() === q.ch.toUpperCase());
      const pool = cand.length ? cand : src.map((s, k) => ({ s, k }));
      let best = pool[0];
      let bs = Infinity;
      for (const e of pool) {
        const sc = Math.abs(e.s.x - X) + hsh(i + e.k, j) * 300;
        if (sc < bs) {
          bs = sc;
          best = e;
        }
      }
      const r = hsh(i * 3.1, j * 1.7);
      const d = clamp(Y / H);
      const arr = t0 + 0.6 + (1 - d) * spread + r * 0.28;
      const dep = arr - (0.62 + r * 0.2);
      best.s.deps.push(dep);
      parts.push({ i, j, X, Y, q, s: best.k, sx: best.s.x + (r - 0.5) * srcView.cw * 0.65, sy: best.s.y + (hsh(j, i * 0.3) - 0.5) * srcView.cw * 0.9, dep, arr });
    }
  src.forEach((s) => s.deps.sort((a, b) => a - b));
  return { parts, src, view, srcView, t0 };
};
/** 画字母落成图的这一刻：句子分裂（抖动 + 向下的残影 .45 s）、字母被用掉时变暗、粒子 .2 s 淡入、落位闪 1.9× 衰减 .12 s */
export const drawFall = (term: Term, F: Fall, t: number, amp = 1, forceChan?: Chan) => {
  const split = clamp((t - F.t0) / 0.45);
  const cw = F.srcView.cw;
  const s0 = (18 * term.H) / 1080;
  for (const s of F.src) {
    if (t < F.t0) {
      term.glyph(s.ch, s.x - cw / 2, F.srcView.oy, cw, amp);
      continue;
    }
    const last = s.deps.length ? s.deps[s.deps.length - 1] : F.t0 + 1;
    const left = s.deps.length ? s.deps.filter((d) => d > t).length / s.deps.length : 0;
    const a = t < last ? 0.25 + 0.75 * left : Math.exp(-(t - last) / 0.12);
    const jx = split > 0 && t < F.t0 + 0.7 ? (hsh(s.x, Math.floor(t * 24)) - 0.5) * cw * 0.075 * split : 0;
    term.glyph(s.ch, s.x - cw / 2 + jx, F.srcView.oy, cw, a * amp);
    if (split > 0 && t < F.t0 + 0.8) term.glyph(s.ch, s.x - cw / 2 - jx, F.srcView.oy + split * cw * 0.33, cw, 0.45 * split * a * amp);
  }
  const vw = F.view.cw;
  for (const p of F.parts) {
    if (t < p.dep) continue;
    if (t >= p.arr) {
      const fl = 1 + 0.9 * Math.exp(-(t - p.arr) / 0.12);
      term.glyph(p.q.ch, F.view.ox + p.i * vw, F.view.oy + p.j * vw * 2, vw, p.q.a * fl * amp, forceChan ?? p.q.chan);
      continue;
    }
    const fly = p.arr - p.dep;
    for (const [dt, aa] of [
      [0, 1],
      [0.035, 0.3],
    ]) {
      const tt = t - dt;
      if (tt < p.dep) continue;
      const u = clamp((tt - p.dep) / fly);
      const x = lerp(p.sx, p.X, EASE.smooth(u));
      const y = lerp(p.sy, p.Y, u * (0.6 + 0.4 * u));
      const sz = lerp(s0, vw, EASE.smooth(Math.min(1, u * 2.2)));
      const em = clamp((tt - p.dep) / 0.2);
      term.glyph(p.q.ch, x - sz / 2, y - sz, sz, Math.max(0.3, p.q.a) * 0.6 * aa * em * amp, forceChan ?? p.q.chan);
    }
  }
};

// ---------------- 推进到一个字里面 ----------------
/**
 * 一个大字由更小的字组成：在格宽 cw 的一个字（ch，左上角 x, y）里铺一张 K 列的子网格，
 * 落在字形笔画里的子格满亮（inside），外面压暗（outside）。sub(row) 给出子网格第 row 行的文字（会循环取）。
 * 推进到一个字的节奏：先停在整个字看得清的位置 1 s，再推到子字可读（子字约 28 px @1080），见说明书。
 */
export const glyphOfText = (
  term: Term,
  ch: string,
  x: number,
  y: number,
  cw: number,
  sub: (row: number) => string,
  o: { K?: number; inside?: number; outside?: number; chan?: Chan; amp?: number; rowBase?: number } = {},
) => {
  const K = o.K ?? 40;
  const A = getAtlas();
  const bits = A.thin[ch];
  if (!bits) return;
  const sw = cw / K;
  const amp = o.amp ?? 1;
  const si0 = Math.max(0, Math.floor(-x / sw));
  const si1 = Math.min(K, Math.ceil((term.W - x) / sw));
  const sj0 = Math.max(0, Math.floor(-y / (sw * 2)));
  const sj1 = Math.min(K, Math.ceil((term.H - y) / (sw * 2)));
  for (let sj = sj0; sj < sj1; sj++) {
    const row = sub((o.rowBase ?? 0) + sj);
    if (!row.length) continue;
    for (let si = si0; si < si1; si++) {
      const u = Math.floor(((si + 0.5) / K) * GW);
      const v = Math.floor(((sj + 0.5) / K) * GH);
      const inG = bits[v * GW + u] > 127;
      const a = (inG ? o.inside ?? 1.15 : o.outside ?? 0.06) * amp;
      term.glyph(row[si % row.length], x + si * sw, y + sj * sw * 2, sw, a, o.chan ?? 0);
    }
  }
};
