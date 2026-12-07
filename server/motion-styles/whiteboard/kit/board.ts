// 搭一块白板：时间表 + 镜头 + 旧痕。在镜头组件里用 useMemo(() => buildBoard(...), []) 建一次。
import { BOARD } from "./theme";
import { Camera } from "./camera";
import { mulberry } from "./rand";
import { Stroke, arrow, circle, line, resetSeed } from "./stroke";
import { text } from "./text";
import { Timeline } from "./timeline";

export type BoardSpec = {
  tl: Timeline;
  cam: Camera;
  /** 旧痕（擦不干净的旧课），画在墨水下面 */
  ghosts: Stroke[];
  /** 白板大小（世界单位），默认 8000 × 4500；镜头拉到白板外才看得到边框、笔槽和墙 */
  W: number;
  H: number;
};

export type BoardInit = { tl: Timeline; cam: Camera; ghosts?: Stroke[]; W?: number; H?: number };

/** 建白板：先重置笔画种子，保证每次渲染的手抖一样。fn 里建 Pen、排笔画、写镜头键 */
export function buildBoard(fn: () => BoardInit): BoardSpec {
  resetSeed(1);
  const b = fn();
  b.tl.end();
  return { tl: b.tl, cam: b.cam, ghosts: b.ghosts ?? [], W: b.W ?? 8000, H: b.H ?? 4500 };
}

/**
 * 旧痕：n 个淡淡的旧字、圈、箭头、线（5～10% 不透明，灰或浅蓝），撒在 [x, y, w, h] 里。
 * words 是旧字的内容（自己编，和这支片子无关的课堂残迹，比如 "x = 4"、"作业"、"周五"）。
 */
export function ghostMarks(area: [number, number, number, number], n = 46, seed = 99, words: string[] = ["x = 4", "lab 3", "TUE", "q.2", "f(x)", "pH 7", "due fri", "→ 12", "ok!"]): Stroke[] {
  const R = mulberry(seed);
  const out: Stroke[] = [];
  const [ax, ay, aw, ah] = area;
  for (let i = 0; i < n; i++) {
    const x = ax + R() * aw, y = ay + R() * ah, k = R();
    const o = { w: 12, alpha: 0.05 + R() * 0.05, color: R() < 0.2 ? BOARD.ghostBlue : BOARD.ghost };
    if (k < 0.3) out.push(...text(words[i % words.length], x, y, { h: 50 + R() * 40, ...o }));
    else if (k < 0.55) out.push(circle(x, y, 40 + R() * 110, o));
    else if (k < 0.8) out.push(...arrow(x, y, x + (R() - 0.5) * 500, y + (R() - 0.5) * 300, o));
    else out.push(line(x, y, x + 200 + R() * 500, y + (R() - 0.5) * 80, o));
  }
  return out;
}

/**
 * "笔领着镜头走"：沿一笔（或几笔）正在画的笔尖生成镜头键，从 t0 到 t1 每 step 秒一个键。
 * lead 是镜头比笔尖超前的距离比例（0.15 = 往前看一点），dx/dy 是笔尖在画面里的偏移（世界单位）。
 */
export function rideKeys(strokes: Stroke[], t0: number, t1: number, z: number, o: { step?: number; dx?: number; dy?: number } = {}): [number, number, number, number, number?, ("l" | "s")?][] {
  const step = o.step ?? 0.25;
  const keys: [number, number, number, number, number?, ("l" | "s")?][] = [];
  const tipAt = (t: number) => {
    let cur = strokes[0];
    for (const s of strokes) if (s.t0 <= t) cur = s;
    return cur.at(cur.prog(t) * cur.len);
  };
  for (let t = t0; t <= t1 + 1e-6; t += step) {
    const [x, y] = tipAt(t);
    keys.push([t, x + (o.dx ?? 0), y + (o.dy ?? 0), z, 0, "l"]);
  }
  return keys;
}
