// 套色错位、上版和刷墨（旧版 film.js 的 regist() / plates()）。
// 规则：一个镜头一套固定错位（±1–3 px），不逐帧抖；重音处"跳一下"（kick），停顿处慢慢"漂开"（drift），拍点上"咔"地套准。
import { hash, lerp, seg, ss, eio } from "./ease";
import { PRINT } from "./theme";

export type Offsets = [number, number][];
/** 一次跳版：t 秒，幅度 amp px（1080p 下 8–14 px；小重音 4–5 px） */
export type Kick = [number, number];
/** 一次漂移：from 秒开始漂，snap 秒套准；dv = 三版各漂到多远（px） */
export type Drift = { from: number; snap: number; dv?: Offsets };

/**
 * 这一帧三版的错位（px）。
 * shot：镜头号（决定这一镜那套固定错位）；kicks：跳版列表；drift：漂移段；scale：画面短边 / 1080。
 * 跳版：e = exp(-11x)·cos(34x)，约 0.25 s 衰减完、带轻微振荡；版1 只跳一半。
 */
export function registration(t: number, o: { shot?: number; kicks?: Kick[]; drift?: Drift | null; scale?: number } = {}): Offsets {
  const sc = o.scale ?? 1, sh = (o.shot ?? 0) * 10;
  const off: Offsets = PRINT.baseOffset.map((b, i) => [
    b[0] + (hash(sh * 3 + i) - 0.5) * (i ? 3 : 1),
    b[1] + (hash(sh * 7 + i + 50) - 0.5) * (i ? 3 : 1),
  ]) as Offsets;
  for (const [tk, amp] of o.kicks || []) {
    const x = t - tk; if (x < 0 || x > 0.5) continue;
    const e = Math.exp(-x * 11) * Math.cos(x * 34);
    for (let i = 0; i < 3; i++) {
      const a = hash(tk * 13 + i * 5) * 6.283;
      off[i][0] += Math.cos(a) * amp * e * (i ? 1 : 0.5);
      off[i][1] += Math.sin(a) * amp * e * (i ? 1 : 0.5);
    }
  }
  const d = o.drift;
  if (d && t >= d.from && t < d.snap + 0.6) {
    const k = t < d.snap ? ss(seg(t, d.from + 0.05, d.snap - 0.1)) : Math.exp(-(t - d.snap) * 16) * Math.cos((t - d.snap) * 40);
    const dv = d.dv || [[-6, 5], [24, -13], [-22, 15]];
    for (let i = 0; i < 3; i++) { off[i][0] += dv[i][0] * k; off[i][1] += dv[i][1] * k; }
  }
  return off.map(([x, y]) => [x * sc, y * sc]) as Offsets;
}

/** 一块版上机：plate = 0/1/2；at = 开始刷墨的秒；dur = 滚筒从左扫到右用多久（默认 0.55 s，easeInOutCubic） */
export type Arrival = { plate: 0 | 1 | 2; at: number; dur?: number; sweep?: boolean };

/**
 * 上版开关和刷墨位置。没列在 arrivals 里的版全程开着。
 * 返回 gate（该版是否已上机）和 sweep（刷墨推进到的 x，px；已刷完 = 1e5）。
 */
export function plates(t: number, width: number, arrivals: Arrival[] = []) {
  const gate: [number, number, number] = [1, 1, 1];
  const sweep: [number, number, number] = [1e5, 1e5, 1e5];
  for (const a of arrivals) {
    const dur = a.dur ?? 0.55;
    if (t < a.at) { gate[a.plate] = 0; continue; }
    if (a.sweep !== false && t < a.at + dur + 0.05) sweep[a.plate] = lerp(-60, width + 200, eio(seg(t, a.at, a.at + dur)));
  }
  return { gate, sweep };
}
