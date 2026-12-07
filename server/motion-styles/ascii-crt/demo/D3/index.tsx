// 示范 D3：回信大字打出、光标眨两下 → 句子拆开，字母按墨量落成一幅月面和行星（画里只有这句话的字母）→
// 落完停住，强拍上行星换成全片唯一的第二色（冰蓝白）并亮一下。
import React from "react";
import {
  blink,
  buildFall,
  Cells,
  cellsFromFn,
  centeredView,
  CrtScreen,
  drawCells,
  drawFall,
  Fall,
  flash,
  hsh,
  logStripLayout,
  makeRamp,
  memoCells,
  sphereShade,
  Term,
  typedN,
  TYPE,
} from "../../kit/ascii-crt";

const MSG = "I AM STILL HERE.";
const T = { reply: 0.3, blinks: [2.4, 2.9], fall: 3.3, bloom: 5.8 };
const RAMP_KEY = "IAMSTILLHERE.";

const picture = (W: number, H: number, cw: number): Cells =>
  memoCells(`d3-${W}x${H}-${cw}`, () => {
    const cols = Math.ceil(W / cw);
    const rows = Math.ceil(H / (cw * 2));
    const portrait = H > W;
    const ex = W * (portrait ? 0.55 : 0.615);
    const ey = H * 0.36;
    const er = Math.min(W, H) * (portrait ? 0.3 : 0.243);
    const hz0 = H * 0.6;
    const bottom = logStripLayout(W, H).top - cw;
    const horizon = (x: number) => hz0 + Math.pow((x - W * 0.45) / W, 2) * H * 0.35;
    const craters = Array.from({ length: 14 }, (_, k) => ({ x: hsh(k, 1) * W, y: hz0 + 30 + hsh(k, 2) * (bottom - hz0 - 40), r: 20 + hsh(k, 3) * 70 }));
    return cellsFromFn(cols, rows, cw, (x, y) => {
      if (y > bottom) return [0, 0, 0];
      const hz = horizon(x);
      if (y >= hz) {
        const d = Math.min(1, (y - hz) / (bottom - hz));
        let v = 0.18 + 0.62 * d;
        if (y - hz < 10) v = 1;
        for (const c of craters) {
          const sc = 1 + (c.y - hz0) / (bottom - hz0);
          const dx = (x - c.x) / (c.r * sc);
          const dy = (y - c.y) / (c.r * sc * 0.32);
          const r = Math.hypot(dx, dy);
          if (r < 1) v = dx < 0 ? 0 : 0.55 + 0.4 * dx;
          else if (r < 1.18) v = 0.95;
        }
        return [v * (0.3 + 0.7 * d), 0, 0];
      }
      const s = sphereShade((x - ex) / er, (y - ey) / er);
      if (s > 0) return [0, Math.min(1, s * 1.05), 0];
      if (s < 0) return [0, 0, 1];
      return hsh(Math.floor(x / 9), Math.floor(y / 17)) > 0.996 ? [0.8, 0, 0] : [0, 0, 0];
    });
  });

let FALL: { key: string; f: Fall } | null = null;

const draw = (term: Term, t: number) => {
  const { W, H } = term;
  const big = Math.min(Math.round(H * 0.074), Math.floor(W / 18));
  const sv = centeredView(MSG, big, W, Math.round(H * 0.352));
  const cw = Math.round(Math.min(W, H) / 135);
  const view = { ox: 0, oy: 0, cw };
  const ramp = makeRamp(RAMP_KEY);
  const cells = picture(W, H, cw);
  const key = `${W}x${H}`;
  if (!FALL || FALL.key !== key) FALL = { key, f: buildFall(MSG, sv, cells, view, ramp, T.fall, { H }) };
  if (t < T.fall) {
    const n = typedN(t, T.reply, TYPE.line, MSG.length);
    term.text(MSG.slice(0, n), 0, 0, sv, 1);
    const done = T.reply + MSG.length * TYPE.line;
    term.cursor(n, 0, sv, t < done ? 1 : flash(t, [done, ...T.blinks]));
    return;
  }
  if (t < T.bloom) {
    drawFall(term, FALL.f, t, 1, 0);
    return;
  }
  const fl = 1 + 0.6 * Math.exp(-(t - T.bloom) / 0.25);
  drawCells(term, cells, view, ramp, 1, { filter: (i, j) => cells.E[j * cells.cols + i] <= 0.02 });
  drawCells(term, cells, view, ramp, fl, { filter: (i, j) => cells.E[j * cells.cols + i] > 0.02 });
  void blink;
};

const D3: React.FC = () => <CrtScreen draw={draw} />;
export default D3;
