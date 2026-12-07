// 手写字：英文、数字、符号用单线手写字形，按笔顺一笔一笔写；中文用思源黑体，按"从上到下三行、每行从左到右"的笔顺扫出来。
import { GLYPHS, Glyph } from "./glyphs";
import { mulberry } from "./rand";
import { Stroke, nextSeed } from "./stroke";

// 字形里没有的符号，用同一种手写补上（字形单位，y 向上）
const EXTRA: Record<string, Glyph> = {
  "μ": { w: 520, s: [[100, -260, 108, 300], [106, 130, 140, 40, 220, 5, 300, 30, 370, 120, 380, 300], [380, 300, 386, 60, 420, 5, 470, 12]] },
  "≈": { w: 500, s: [[60, 310, 120, 350, 200, 330, 280, 290, 360, 310, 430, 350], [60, 170, 120, 210, 200, 190, 280, 150, 360, 170, 430, 210]] },
  "→": { w: 640, s: [[40, 250, 580, 250], [450, 380, 590, 250, 450, 120]] },
  "←": { w: 640, s: [[600, 250, 60, 250], [190, 380, 50, 250, 190, 120]] },
  "×": { w: 470, s: [[90, 100, 380, 420], [380, 100, 90, 420]] },
  "÷": { w: 480, s: [[70, 260, 420, 260], [240, 420, 244, 424], [240, 96, 244, 100]] },
  "−": { w: 480, s: [[70, 260, 420, 260]] },
  "✓": { w: 520, s: [[40, 270, 170, 90, 470, 560]] },
  "²": { w: 260, s: [[40, 560, 90, 612, 160, 614, 196, 566, 176, 508, 44, 404, 210, 404]] },
  "³": { w: 260, s: [[50, 600, 120, 630, 190, 600, 180, 540, 110, 520, 190, 490, 190, 430, 110, 400, 40, 430]] },
  "↓": { w: 420, s: [[210, 640, 210, 40], [90, 170, 210, 30, 330, 170]] },
  "↑": { w: 420, s: [[210, 40, 210, 640], [90, 510, 210, 650, 330, 510]] },
  ".": { w: 190, s: [[92, 14, 98, 16]] },
  "±": { w: 470, s: [[235, 520, 235, 170], [80, 345, 390, 345], [80, 60, 390, 60]] },
  "°": { w: 260, s: [[130, 660, 80, 630, 80, 570, 130, 540, 180, 570, 180, 630, 130, 660]] },
  "%": { w: 560, s: [[110, 600, 70, 560, 90, 500, 150, 490, 180, 550, 150, 600, 110, 600], [470, 640, 90, 20], [420, 160, 380, 120, 400, 60, 460, 50, 490, 110, 460, 160, 420, 160]] },
};

const CAP = 677; // 字形的大写字高
const isCJK = (ch: string) => /[⺀-鿿豈-﫿　-〿＀-￯]/.test(ch);

export type TextOpts = {
  /** 字高（大写字母高度，世界单位）。标题 120～200，标签 30～70 */
  h?: number;
  align?: "left" | "center" | "right";
  color?: string;
  /** 笔宽，默认 max(5, h × 0.13) */
  w?: number;
  /** 字距倍数 */
  spacing?: number;
  /** 斜度（0.1 ≈ 右斜 6°） */
  slant?: number;
  seed?: number;
  alpha?: number;
  jitter?: number;
  /** 中文字重（默认 300，配上圆头描边后和马克笔一样粗） */
  weight?: number;
};

export type TextStrokes = Stroke[] & { width: number; x0: number };

/** 中文字号 = 字高 × 1.3（让中文和同字高的英文看起来一样大） */
export const CJK_SCALE = 1.3;

/** 写一行字：返回按书写顺序排列的笔画。x, y 是基线上的点（align 决定是左端、中点还是右端） */
export function text(str: string, x: number, y: number, o: TextOpts = {}): TextStrokes {
  const h = o.h ?? 60, k = h / CAP, sp = o.spacing ?? 1, sl = o.slant ?? 0;
  const R = mulberry(o.seed ?? nextSeed(13));
  const cs = h * CJK_SCALE;
  let adv = 0;
  const items: { ch: string; g: Glyph | null; x: number; w: number }[] = [];
  for (const ch of str) {
    if (isCJK(ch)) {
      const w = cs * 1.04 * sp;
      items.push({ ch, g: null, x: adv, w });
      adv += w;
    } else {
      const g = EXTRA[ch] || GLYPHS[ch] || GLYPHS["?"];
      const w = g.w * k * sp;
      items.push({ ch, g, x: adv, w });
      adv += w;
    }
  }
  const x0 = o.align === "center" ? x - adv / 2 : o.align === "right" ? x - adv : x;
  const out: Stroke[] = [];
  const sw = o.w ?? Math.max(5, h * 0.13);
  for (const it of items) {
    // 每个字 ±2° 旋转、±3.5% 基线和大小抖动
    const rot = (R() - 0.5) * 0.07, dy = (R() - 0.5) * h * 0.07, sc = 1 + (R() - 0.5) * 0.06;
    if (!it.g) {
      if (it.ch === "　") continue;
      // 中文字的抖动加大一倍左右（±4° 旋转、±6% 基线），弥补字形本身太规整
      const s = cs * (1 + (sc - 1) * 1.5), cx = x0 + it.x + it.w / 2 + (R() - 0.5) * h * 0.06;
      const top = y + dy - s * 0.86, rowH = (s * 0.98) / 3;
      const isPunct = /[　-〿＀-￯]/.test(it.ch);
      const rows = isPunct ? 1 : 3;
      for (let r = 0; r < rows; r++) {
        const yy = isPunct ? y + dy - s * 0.3 : top + rowH * (r + 0.5);
        const half = isPunct ? s * 0.3 : s * 0.5;
        const st = new Stroke([cx - half, yy, cx + half, yy + rowH * 0.12], { w: isPunct ? s * 0.8 : rowH * 1.45, jitter: 0, kind: "cjk", color: o.color, alpha: o.alpha });
        st.cjk = { ch: it.ch, x: cx, y: y + dy * 1.7, size: s, rot: rot * 2, weight: o.weight ?? 300 };
        out.push(st);
      }
      continue;
    }
    const g = it.g, cx = x0 + it.x + it.w / 2;
    for (const s of g.s) {
      const p: number[] = [];
      for (let i = 0; i < s.length; i += 2) {
        let px = (s[i] - g.w / 2) * k * sc;
        const py = -s[i + 1] * k * sc;
        px += -py * sl;
        p.push(cx + px * Math.cos(rot) - py * Math.sin(rot), y + dy + px * Math.sin(rot) + py * Math.cos(rot));
      }
      if (p.length === 2) p.push(p[0] + 1, p[1] + 1);
      out.push(new Stroke(p, { w: sw, color: o.color, jitter: o.jitter ?? 0.35, wav: 90, kind: "text", smooth: 1, alpha: o.alpha }));
    }
  }
  const res = out as TextStrokes;
  res.width = adv;
  res.x0 = x0;
  return res;
}

/** 量一行字有多宽（世界单位），不生成笔画 */
export function textWidth(str: string, o: { h?: number; spacing?: number } = {}) {
  const h = o.h ?? 60, k = h / CAP, sp = o.spacing ?? 1;
  let adv = 0;
  for (const ch of str) {
    if (isCJK(ch)) adv += h * CJK_SCALE * 1.04 * sp;
    else adv += (EXTRA[ch] || GLYPHS[ch] || GLYPHS["?"]).w * k * sp;
  }
  return adv;
}
