// 按 asset.json 的步骤拆开 / 合上：把"第几帧"换成每一步的进度数组，交给 pose.explode。
import { EASE, EaseFn, TIMING } from "./motion";
import type { BlueprintRig } from "./rig";

export type ExplodeTimelineOpts = {
  /** 开始帧 */
  start: number;
  /** 每一步位移用多少帧（默认 TIMING.step 秒） */
  stepFrames: number;
  /** 相邻两步开始的间隔帧数（小于 stepFrames 就重叠错开；默认 = stepFrames，一步做完再下一步） */
  gapFrames?: number;
  /** "open" 拆开（第 1 步先走），"close" 合上（最后一步先回） */
  mode?: "open" | "close";
  /** 只做前几步（默认全部） */
  count?: number;
  /** 缓动：拆开默认三次缓入缓出，合上默认回弹（"咔哒"装回） */
  ease?: EaseFn;
  /** 合上时的起始状态：每一步开始时的进度（默认全拆开 = 1） */
  from?: number[];
};

/**
 * 每一步的进度（0 装好 ~ 1 拆开）。例：
 *   const ex = explodeTimeline(rig, T.f, { start: T.s(0.4), stepFrames: T.s(0.9), gapFrames: T.s(0.42) });
 *   bp = useBlueprint(M01, { pose: { explode: ex }, ... })
 */
export function explodeTimeline(rig: BlueprintRig, frame: number, o: ExplodeTimelineOpts): number[] {
  const n = rig.steps.length;
  const count = Math.min(n, o.count ?? n);
  const gap = o.gapFrames ?? o.stepFrames;
  const mode = o.mode ?? "open";
  const ease = o.ease ?? (mode === "open" ? EASE.inOut : EASE.back);
  return rig.steps.map((_, i) => {
    if (mode === "open") {
      if (i >= count) return 0;
      return ease((frame - o.start - i * gap) / o.stepFrames);
    }
    const from = o.from?.[i] ?? 1;
    if (i >= count) return from;
    const order = count - 1 - i; // 最后一步先合上
    const p = ease((frame - o.start - order * gap) / o.stepFrames);
    return from * (1 - p);
  });
}

/** 第 frame 帧"正在拆"的是第几步（-1 = 还没开始），配合字幕和高亮 */
export function activeStep(progress: number[]): number {
  let k = -1;
  progress.forEach((p, i) => {
    if (p > 0.001) k = i;
  });
  return k;
}

/** 一步默认的帧数换算（fps 下） */
export const stepFramesAt = (fps: number) => Math.round(TIMING.step * fps);
