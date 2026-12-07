// 字幕 = 终端输出：底部保留的 LOG 条（虚线分隔 + 反白 LOG 标签 + "> " + 一行字），跟着旁白逐字打出。
// 它不在推拉的网格里（像状态行一样固定），但和画面在同一块屏上（同样的扫描线和辉光）：在 CrtScreen 的 draw 里最后调用。
import { colsOf } from "./atlas";
import { blink, seg } from "./motion";
import { Term, View } from "./term";
import { SAFE } from "../../slate/captions";

export type Cue = { text: string; from: number; to: number };
export type Word = { t: number; v: string };

/** 这一刻该显示哪一句、打出了几个字。没有 words 时按句子时长的 80% 匀速打出；一句至少停留 1.8 s，念完再留 .6 s */
export const logLine = (cues: Cue[], t: number, words?: Word[]): { text: string; chars: number } | null => {
  let cur: Cue | null = null;
  let next = Infinity;
  for (let k = 0; k < cues.length; k++) {
    const c = cues[k];
    if (t >= c.from) {
      cur = c;
      next = k + 1 < cues.length ? cues[k + 1].from : Infinity;
    }
  }
  if (!cur) return null;
  const end = Math.min(next, Math.max(cur.to + 0.6, cur.from + 1.8));
  if (t >= end) return null;
  const text = cur.text.trim().replace(/[。，、；,;]+$/, "");
  const n = [...text].length;
  if (words && words.length) {
    const ws = words.filter((w) => w.t >= cur!.from - 0.05 && w.t < cur!.to + 0.05);
    if (ws.length) {
      let chars = 0;
      for (const w of ws) if (t >= w.t) chars += [...w.v].length;
      return { text, chars: Math.min(n, chars) };
    }
  }
  return { text, chars: Math.ceil(n * seg(t, cur.from, cur.from + Math.max(0.4, (cur.to - cur.from) * 0.8))) };
};

/** LOG 条的版式（按画面算）：横屏在 84.4% 高处、字格 H/60；竖屏在 84% 高处、字格 W/42，最多两行 */
export const logStripLayout = (W: number, H: number) => {
  const portrait = H > W;
  const cw = portrait ? Math.round(W / 42) : Math.round(H / 60);
  const u = Math.min(W, H) / 1080;
  const y0 = Math.round(H * (portrait ? 0.84 : 0.844));
  // 设了安全区时：整条抬到字的底边离画面底 ≥ SAFE.bottom + 24u；左缘不进左边距，折行宽度和分隔线不进右边距
  const textBottom = y0 + cw * (0.33 + (portrait ? 2.2 : 1.1));
  const y = SAFE.bottom ? Math.round(y0 - Math.max(0, SAFE.bottom + 24 * u - (H - textBottom))) : y0;
  const sepCw = portrait ? W / 46 : (W * 0.875) / 80;
  const sides = SAFE.left + SAFE.right;
  const sepOx = portrait ? W * 0.06 : W * 0.0625, lineOx = portrait ? W * 0.07 : W * 0.078;
  const sep: View = { ox: sides ? Math.max(sepOx, SAFE.left + 12 * u) : sepOx, oy: y - cw * 1.7, cw: sepCw };
  const line: View = { ox: sides ? Math.max(lineOx, SAFE.left + 12 * u) : lineOx, oy: y + cw * 0.33, cw };
  const maxCols = sides ? Math.floor((W - line.ox - Math.max(lineOx, SAFE.right + 12 * u)) / cw) - 8 : Math.floor((W - line.ox * 2) / cw) - 8;
  const sepCols0 = portrait ? 40 : 80;
  const sepCols = sides ? Math.min(sepCols0, Math.floor((W - sep.ox - Math.max(W - sepOx - sepCols0 * sepCw, SAFE.right + 12 * u)) / sepCw)) : sepCols0;
  return { portrait, cw, y, sep, line, maxCols, top: sep.oy + cw * 0.3, sepCols };
};

export type LogStripOpts = {
  t: number;
  /** 当前一句（logLine 的结果）；没有时显示 idle */
  line?: { text: string; chars: number } | null;
  /** 没人说话时的状态（比如 "TRANSMIT [#####.....] 40%"）；不给就只有提示符和闪烁光标 */
  idle?: string;
  /** 反白标签，默认 LOG */
  tag?: string;
};

/** 画 LOG 条：先把底部涂黑，再画分隔线、标签和这一句 */
export const logStrip = (term: Term, o: LogStripOpts) => {
  const L = logStripLayout(term.W, term.H);
  term.blackRect(0, L.top, term.W, term.H - L.top);
  term.text("-".repeat(L.sepCols), 0, 0, L.sep, 0.28);
  const tag = ` ${o.tag ?? "LOG"} `;
  term.inverse(tag, 0, 0, L.line, 0.8);
  const c0 = tag.length + 1;
  if (o.line) {
    const chars = [...o.line.text.toUpperCase()];
    const shown = chars.slice(0, o.line.chars);
    // 按列宽折行（竖屏最多两行；横屏一行放不下时也折）
    const rows: string[] = [""];
    for (const ch of shown) {
      if (colsOf(rows[rows.length - 1] + ch) > L.maxCols && rows.length < 2) rows.push("");
      rows[rows.length - 1] += ch;
    }
    let end = 0;
    rows.forEach((r, k) => {
      end = term.text((k === 0 ? "> " : "  ") + r, c0, k * 1.1, L.line, 1);
    });
    if (o.line.chars < chars.length) term.cursor(end, (rows.length - 1) * 1.1, L.line, 0.9);
    return;
  }
  if (o.idle) {
    term.text("> " + o.idle, c0, 0, L.line, 0.9);
    return;
  }
  term.text(">", c0, 0, L.line, 0.75);
  term.cursor(c0 + 2, 0, L.line, blink(o.t) * 0.7);
};
