// 一个部件的标准讲解节拍（旧版示范片的时间表）：锁定 → 拆开 → 引线 → 参数卡滚数 → 停靠。省得每镜手写一遍。
import type { HoloInfo } from "./holo";
import type { Theme } from "./theme";
import { targetBox, leader, specCard, chip, Spec } from "./hud";
import { seg, eo, eio, lerp } from "./ease";

/** 相对锁定时刻 at 的节拍（秒）。long = 第一个部件（慢讲，3 小节），否则 2 小节 */
export function calloutBeats(at: number, long = false) {
  const k = long ? 1 : 0.5;
  return {
    lock: at,
    ex0: at + 1.0 * k, ex1: at + 2.0 * k + (long ? 0 : 0.25),
    lab: at + (long ? 2.0 : 1.0),
    roll0: at + 2.0 * k + (long ? 0 : 0.5), roll1: at + 3.0 * k + (long ? 0 : 0.5),
  };
}

/** 拆开进度 0~1：按节拍三次缓出打开，到 closeAt 前 0.5 秒开始合上（不给 closeAt 就一直开着） */
export function explodeK(t: number, at: number, long = false, closeAt?: number) {
  const b = calloutBeats(at, long);
  const open = eo(seg(t, b.ex0, b.ex1));
  return closeAt === undefined ? open : open * (1 - eio(seg(t, closeAt - 0.55, closeAt - 0.05)));
}

/**
 * drawCallout：画一个部件的锁定框、引线和参数卡（标准节拍）。
 * part 零件 id；at 锁定时刻（秒）；card 卡片顶线左端（像素）；until 这个部件结束的时刻（卡片在它前 0.4 秒淡出，
 * 同时芯片开始停靠，芯片位置给 dock）；long 第一个部件慢讲。返回卡片是否还在。
 */
export function drawCallout(ctx: CanvasRenderingContext2D, T: Theme, info: HoloInfo, o: {
  t: number; frame: number; part: string; at: number; spec: Spec; index: string; card: { x: number; y: number };
  until?: number; long?: boolean; dock?: { x: number; y: number; w?: number }; cardW?: number; big?: number; box?: boolean;
}) {
  const { t, frame } = o, u = T.u, b = calloutBeats(o.at, o.long);
  const until = o.until ?? 1e9;
  const out = 1 - seg(t, until - 0.4, until - 0.05);
  if (t >= o.at - 0.05 && out > 0) {
    if (o.box !== false) targetBox(ctx, T, info.bbox[o.part], seg(t, o.at, o.at + 0.22), { alpha: out, flash: t >= o.at && t < o.at + 0.12, tag: `TGT ${o.index} · LOCK`, pad: 22 });
    const a = info.anchor[o.part];
    if (a) leader(ctx, T, a, [lerp(a[0], o.card.x - 30 * u, 0.55), o.card.y], [o.card.x - 12 * u, o.card.y], seg(t, b.lab - 0.25, b.lab + 0.25),
      { alpha: out, pulse: t > b.roll1 ? seg(t, b.roll1, b.roll1 + 0.5) : 0 });
    specCard(ctx, T, o.card.x, o.card.y, o.spec, {
      reveal: seg(t, b.lab, b.lab + 0.4), roll: seg(t, b.roll0, b.roll1), detail: seg(t, b.roll0, b.roll0 + 0.6), frame,
      flash: t >= b.roll1 && t < b.roll1 + 0.1,
    }, { index: o.index, alpha: out, w: o.cardW ?? 470, big: o.big ?? 136 });
  }
  if (o.dock && o.until !== undefined) {
    const inA = seg(t, until - 0.25, until + 0.1);
    if (inA > 0) chip(ctx, T, o.dock.x + lerp(30, 0, eo(inA)) * u, o.dock.y, o.spec, inA, { index: o.index, w: o.dock.w ?? 360 });
  }
  return out > 0;
}
