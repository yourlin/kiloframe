// 一个镜头的标准外壳：黑底 + 磁带画布（3D 空间 + VHS）+ OSD + 你放的字幕。
// useTape() 把"空间、镜头脚本、磁带事件、OSD"编译成这一帧要画的东西；<TapeShot> 负责画。
import React, { useEffect, useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { buildLayout, Layout, LayoutOpts, Light } from "./layout";
import { buildWorld, World } from "./world";
import { CamPose, CamScript, makeCamera } from "./camera";
import { TapeEvents, TapeState, tapeAt } from "./tape";
import { TapeCanvas, Rect, VhsLook } from "./TapeCanvas";
import { OSD } from "./OSD";
import { useFontsReady } from "./fonts";
import { VENUES, Venue, BR } from "./theme";
import { Key, monotone, seg, ss } from "./util";

/** 磁带画面在屏幕上的位置和字幕锚点 */
export type TapeFrame = { rect: Rect; capY: number; capScale: number; portrait: boolean };

/** 横屏：4:3 居中、左右黑边；竖屏：4:3 占满宽度、略高于中线，字幕放在画面下方的黑底里；方屏：4:3 占满宽度居中 */
export function tapeFrame(W: number, H: number): TapeFrame {
  if (W / H > 4 / 3) {
    const w = (H * 4) / 3;
    return { rect: { x: (W - w) / 2, y: 0, w, h: H }, capY: H * (858 / 1080), capScale: H / 1080, portrait: false };
  }
  const h = (W * 3) / 4;
  if (H / W > 1.4) {
    const y = (H - h) / 2 - H * 0.06;
    return { rect: { x: 0, y, w: W, h }, capY: y + h + W * 0.11, capScale: W / 1080 * 1.05, portrait: true };
  }
  const y = (H - h) / 2;
  return { rect: { x: 0, y, w: W, h }, capY: y + h * (858 / 1080), capScale: h / 1080 * 1.2, portrait: false };
}

export const useTapeFrame = () => {
  const { width, height } = useVideoConfig();
  return tapeFrame(width, height);
};

/** 按时间取"最近一个"值的阶梯轨道（时间码、电量） */
export function steps<V>(keys: Key<V>[] | V, t: number): V {
  if (!Array.isArray(keys) || keys.length === 0 || !Array.isArray(keys[0])) return keys as V;
  const ks = keys as Key<V>[];
  let v = ks[0][1];
  for (const [kt, kv] of ks) if (t >= kt) v = kv;
  return v;
}

export type TapeScript = {
  /** 场所材质：office（芥末黄办公层）、pool（泳池瓷砖）、school（学校走廊）、hospital（医院侧翼），或自定义 Venue */
  venue?: keyof typeof VENUES | Venue;
  /** 空间布局（见 layout.ts）。写成常量放在组件外，避免每帧重建 */
  layout: LayoutOpts;
  /** 镜头脚本（手持） */
  cam: CamScript;
  /** 磁带事件 */
  events?: TapeEvents;
  /** 门打开程度关键帧 [[秒, 0～1]]，原片 1.3 s 缓动打开 */
  door?: Key<number>[];
  /** 信号灯牌亮度关键帧，默认常亮 1 */
  signal?: Key<number>[];
  /** 远处的剪影：位置、出现区间、抬手程度（0 垂手 ～ 1 挥手，挥手一周 3.6 s） */
  figure?: { x: number; z: number; on: [number, number]; wave?: number; tilt?: number };
  /** 每盏灯的额外倍数（灭掉某一盏、头顶有东西经过） */
  lightK?: (L: Light, t: number) => number;
  /** 衰败程度 0～1（水渍、烟黄、翘边、黄板），默认 1；"干净"是风格的一部分，不要超过 1 */
  decay?: number;
  /** OSD */
  osd?: {
    clock?: Key<string>[] | string;
    date?: string;
    battery?: Key<number>[] | number;
    /** 电量 ≤ 1 时自动闪；写 false 关掉 */
    batteryBlink?: boolean;
    counter?: Key<string>[] | string;
    /** 字幕机片名：lines 每行一项，from～to 秒，逐字 16 字/秒 */
    title?: { lines: string[]; from: number; to: number; cps?: number };
  };
  look?: VhsLook;
};

export type Tape = {
  frame: TapeFrame;
  t: number;
  pose: CamPose;
  tape: TapeState;
  world: World | null;
  layout: Layout;
  script: TapeScript;
  state: { door: number; signal: number; figure: { x: number; z: number; visible: boolean; wave: number; ph: number; tilt?: number } | null; lightK?: (L: Light, t: number) => number };
};

/** 编译镜头脚本。script 里的 layout / cam / venue 请写成组件外的常量 */
export function useTape(script: TapeScript): Tape {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = f / fps;
  const fonts = useFontsReady();
  const venue: Venue = typeof script.venue === "object" ? script.venue : VENUES[script.venue ?? "office"];
  const layKey = JSON.stringify(script.layout);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const layout = useMemo(() => buildLayout(script.layout), [layKey]);
  const venueKey = JSON.stringify(venue);
  const world = useMemo(
    () => (fonts && typeof document !== "undefined" ? buildWorld(layout, venue) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, venueKey, fonts],
  );
  useEffect(() => () => world?.dispose(), [world]);
  const camKey = JSON.stringify(script.cam);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cam = useMemo(() => makeCamera(script.cam), [camKey]);
  const ev = script.events ?? {};
  const recOff = ev.recOff ?? Infinity;
  const tv = Math.min(t, recOff + 0.02);
  const pose = cam(tv);
  const zoomed = seg(pose.hfov, 52, 20);
  const tape = tapeAt(t, ev, pose.fear, zoomed);
  if (world) world.U.uDecay.value = script.decay ?? 1;
  const door = script.door ? ss(Math.min(1, Math.max(0, monotone(script.door)(tv)))) : 0;
  const signal = script.signal ? monotone(script.signal)(tv) : 1;
  const fg = script.figure;
  const figure = fg
    ? {
        x: fg.x,
        z: fg.z,
        visible: tv >= fg.on[0] && tv < fg.on[1],
        wave: (fg.wave ?? 1) * ss(seg(tv, fg.on[0] - 0.3, fg.on[0] + 0.5)),
        ph: (tv * Math.PI * 2) / 3.6,
        tilt: fg.tilt,
      }
    : null;
  return { frame: tapeFrame(width, height), t, pose, tape, world, layout, script, state: { door, signal, figure, lightK: script.lightK } };
}

/** 镜头外壳：黑底 → 磁带画布 → OSD → children（字幕放这里） */
export const TapeShot: React.FC<{ tape: Tape; children?: React.ReactNode }> = ({ tape, children }) => {
  const { frame, t, pose, tape: tp, world, script, state } = tape;
  const o = script.osd ?? {};
  const bat = o.battery != null ? steps(o.battery, tp.tv) : undefined;
  const ti = o.title;
  const showTitle = ti && t >= ti.from && t < ti.to;
  return (
    <AbsoluteFill style={{ background: BR.bar, overflow: "hidden" }}>
      {world ? <TapeCanvas world={world} pose={pose} tape={tp} rect={frame.rect} state={state} look={script.look} /> : null}
      <OSD
        rect={frame.rect}
        on={tp.osdOn}
        rec={tp.rec}
        t={t}
        clock={o.clock != null ? steps(o.clock, tp.tv) : undefined}
        date={o.date}
        battery={bat}
        batteryBlink={o.batteryBlink ?? (bat != null && bat <= 1)}
        counter={o.counter != null ? steps(o.counter, tp.tv) : undefined}
        title={showTitle ? ti!.lines : undefined}
        titleChars={showTitle ? Math.floor((t - ti!.from) * (ti!.cps ?? 16)) : undefined}
        track={tp.track}
        noiseFrame={tp.noiseFrame}
      />
      {children}
    </AbsoluteFill>
  );
};
