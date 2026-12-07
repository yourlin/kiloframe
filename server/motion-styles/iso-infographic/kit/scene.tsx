// <IsoScene>：一个等距世界。子元素分两类——
//   1) 世界部件（Block、Cylinder、Plinth……以及 defineIsoPart 定义的组合件）：排队、深度排序后画成一层 SVG；
//   2) 其它任何 React 元素（IsoLabel、TermCard……）：画在世界上面，可以用 useIso() 把世界坐标投到屏幕。
// 世界部件不是普通组件：它们只在 <IsoScene> 里被“读取参数”，不能用 hooks；直接渲染会报错。
import React, { createContext, useContext } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { IsoCamera, IsoEngine, LocalTransform, V2, V3 } from "./engine";
import { EmphSpec, EnterSpec, ExitSpec, solidMotion } from "./motion";
import { H, W } from "./theme";

export type QueueCtx = {
  iso: IsoEngine;
  /** 镜头本地时间（秒） */
  t: number;
  fps: number;
  frame: number;
  /** 往覆盖层加一个屏幕元素（组合件给自己加标注时用） */
  overlay: (node: React.ReactNode) => void;
};

const PRIM = Symbol.for("iso-kit.primitive");
const PART = Symbol.for("iso-kit.part");
type QueueFn<P> = (props: P, ctx: QueueCtx) => void;
type PartFn<P> = (props: P, ctx: QueueCtx) => React.ReactNode;
type Tagged = { [PRIM]?: QueueFn<any>; [PART]?: PartFn<any>; displayName?: string };

/** 定义一个世界图元（库内部用）。在 IsoScene 外渲染会抛错 */
export function definePrimitive<P>(name: string, queue: QueueFn<P>): React.FC<P> {
  const C: React.FC<P> & Tagged = () => {
    // nosemgrep: html-in-template-string -- plain error text
    throw new Error(`<${name}> 是等距世界部件，只能直接放在 <IsoScene> 里（或 defineIsoPart 组合件里），不能单独渲染。`);
  };
  C.displayName = name;
  C[PRIM] = queue;
  return C;
}

/**
 * 定义一个组合件：把几个世界部件包成一个可复用的“机器 / 建筑”。
 * render 是纯函数（不要用 hooks），时间从 ctx.t 读取（秒）。
 * @example
 * const Rack = defineIsoPart<{ x: number; y: number }>("Rack", ({ x, y }) => (
 *   <><Block x={x} y={y} w={1} d={1} h={2.4} color={PAL.graphite} detail="rack" /></>
 * ));
 */
export function defineIsoPart<P>(name: string, render: PartFn<P>): React.FC<P> {
  const C: React.FC<P> & Tagged = () => {
    // nosemgrep: html-in-template-string -- plain error text
    throw new Error(`<${name}> 是等距组合件，只能放在 <IsoScene> 里。`);
  };
  C.displayName = name;
  C[PART] = render;
  return C;
}

/** 把子元素分进世界队列和覆盖层 */
export function walk(children: React.ReactNode, ctx: QueueCtx, overlays: React.ReactNode[]) {
  React.Children.forEach(children, (ch) => {
    if (ch === null || ch === undefined || typeof ch === "boolean") return;
    if (!React.isValidElement(ch)) {
      if (typeof ch === "string" || typeof ch === "number") overlays.push(ch);
      return;
    }
    const el = ch as React.ReactElement<any>;
    if (el.type === React.Fragment) { walk(el.props.children, ctx, overlays); return; }
    const tp = el.type as unknown as Tagged;
    if (typeof el.type !== "string" && tp[PRIM]) { tp[PRIM]!(el.props, ctx); return; }
    if (typeof el.type !== "string" && tp[PART]) { walk(tp[PART]!(el.props, ctx), ctx, overlays); return; }
    overlays.push(el);
  });
}

// ---------- 投影上下文（给覆盖层用） ----------
export type IsoProjection = {
  /** 世界点 → 屏幕点 */
  P: (x: number, y: number, z: number) => V2;
  camera: IsoCamera;
  /** 镜头本地时间（秒） */
  t: number;
};
const Ctx = createContext<IsoProjection | null>(null);
/** 在 IsoScene 的覆盖层里拿到投影；不在 IsoScene 里时返回 null */
export const useIso = () => useContext(Ctx);
/** 位置参数：pos = 世界坐标（需要在 IsoScene 里），screen = 屏幕像素坐标 */
export type Place = { pos?: V3; screen?: V2 };
export function usePlace(p: Place, name = "组件"): V2 {
  const iso = useIso();
  if (p.screen) return p.screen;
  if (p.pos) {
    // nosemgrep: html-in-template-string -- plain error text
    if (!iso) throw new Error(`${name}：用 pos（世界坐标）时必须放在 <IsoScene> 里；在场景外请用 screen={[x, y]}。`);
    return iso.P(p.pos[0], p.pos[1], p.pos[2]);
  }
  throw new Error(`${name}：需要 pos（世界坐标）或 screen（屏幕坐标）。`);
}

// ---------- 渲染一个世界 ----------
export type RenderWorldOpts = { camera: IsoCamera; t: number; fps: number; frame: number; desat?: number; id: string; cx?: number; cy?: number; width?: number; height?: number };
export function renderWorld(children: React.ReactNode, o: RenderWorldOpts) {
  const iso = new IsoEngine(o.camera, o.id, { cx: o.cx, cy: o.cy, width: o.width, height: o.height });
  iso.desat = o.desat ?? 0;
  const overlays: React.ReactNode[] = [];
  const ctx: QueueCtx = { iso, t: o.t, fps: o.fps, frame: o.frame, overlay: (n) => overlays.push(n) };
  walk(children, ctx, overlays);
  const world = iso.flush();
  const P = (x: number, y: number, z: number) => iso.P(x, y, z);
  return { world, overlays, P, iso };
}

export type IsoSceneProps = {
  /** 相机：{x, y, z} 是对准画面中心（或 anchor）的世界点，k = 每个世界单位多少像素（常用 30–120） */
  camera: IsoCamera;
  /** 0..1：focus + context，除 keep 的部件外都褪成暖灰 */
  desat?: number;
  /** 相机对准的屏幕点，默认画面中心偏上（字幕区以上的中心） */
  anchor?: V2;
  children?: React.ReactNode;
  /** 场景整体透明度（只给转场用；立体物入场用位移，不要用透明度） */
  opacity?: number;
  /** 用于生成 SVG id，同一帧里有多个 IsoScene 时给不同的值 */
  id?: string;
};

/** 等距世界：底下是排序后的立体物，上面是覆盖层（标注、卡片） */
export const IsoScene: React.FC<IsoSceneProps> = ({ camera, desat = 0, anchor, children, opacity = 1, id = "scene" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const [cx, cy] = anchor ?? [W / 2, (H - 170) / 2 + 30];
  const { world, overlays, P } = renderWorld(children, { camera, t, fps, frame, desat, id, cx, cy });
  return (
    <AbsoluteFill style={{ opacity }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <HatchDefs id={id} />
        {world}
      </svg>
      <Ctx.Provider value={{ P, camera, t }}>
        {overlays.map((n, i) => (
          <React.Fragment key={i}>{n}</React.Fragment>
        ))}
      </Ctx.Provider>
    </AbsoluteFill>
  );
};

/** 剖面斜线填充（米色底 + 45° 墨线），id = `${sceneId}-hatch` */
export const HatchDefs: React.FC<{ id: string }> = ({ id }) => (
  <defs>
    <pattern id={`${id}-hatch`} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      <rect width={7} height={7} fill="#FBF4E6" />
      <line x1={0} y1={0} x2={0} y2={7} stroke="rgba(46,37,34,.55)" strokeWidth={1.4} />
    </pattern>
  </defs>
);

// ---------- 运动包装：所有立体部件共用 ----------
export type SolidMotionProps = {
  /** 入场（秒）。不给 = 第一帧就在场 */
  enter?: EnterSpec;
  /** 退场（秒） */
  exit?: ExitSpec;
  /** 强调：这些时间点小跳一下 */
  emph?: EmphSpec;
  /** focus + context：场景 desat 时这个部件保留颜色 */
  keep?: boolean;
};
/** 以 anchor（底面中心）为锚点套上入场/退场/强调的变换，再在局部坐标里画 */
export function withMotion(ctx: QueueCtx, p: SolidMotionProps, anchor: V3, draw: (ax: number, ay: number, az: number) => void, extra?: LocalTransform) {
  const m = solidMotion(ctx.t, p.enter, p.exit, p.emph);
  if (!m.show) return;
  const k0 = ctx.iso.keep;
  if (p.keep) ctx.iso.keep = true;
  const plain = m.dx === 0 && m.dy === 0 && m.dz === 0 && m.sx === 1 && m.sy === 1 && m.sz === 1 && !extra;
  if (plain) draw(0, 0, 0);
  else {
    ctx.iso.push({ x: anchor[0] + m.dx, y: anchor[1] + m.dy, z: anchor[2] + m.dz, sx: m.sx, sy: m.sy, sz: m.sz, ...extra });
    draw(-anchor[0], -anchor[1], -anchor[2]);
    ctx.iso.pop();
  }
  ctx.iso.keep = k0;
}
