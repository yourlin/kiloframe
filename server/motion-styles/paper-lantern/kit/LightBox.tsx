// 灯盒舞台：一个镜头 = 一只灯盒。提供相机投影（米制、y 向上、正面相机）、背光点、顶灯、景深、调色和暗角。
// 纸层（Sheet）、天幕、月亮、房间都放在 <LightBox> 里面，按各自的 z 自动排前后。
import React, { createContext, useContext } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { boxFor, clamp, flicker, seg, ss, vnoise } from "./theme";

export type Cam = {
  /** 相机位置（米）。灯盒内腔正面在 z = 0，纸层在 z −.14…0；盒内镜头 z ≈ .3–.56，房间里看灯盒 z ≈ 1.1–1.45 */
  x: number; y: number; z: number;
  /** 注视点（米，可省略 = 正前方）。只做小角度（镜头平移效果），不会斜看 */
  tx?: number; ty?: number; tz?: number;
  /** 视场角（度），按画面短边算，默认 26 */
  fov?: number;
};

export type Grade = {
  /** 曝光倍数，默认 1.05 */
  expo?: number;
  /** 暗角强度 0..1，默认 .42 */
  vig?: number;
  /** 饱和度，默认 1.05 */
  sat?: number;
  /** 对比，默认 .1 */
  contrast?: number;
  /** 整体亮度 0..1（淡入淡出黑场），默认 1 */
  fade?: number;
  /** 暗部偏色（叠加色，比如夜景 "#000510"、室内 "#0c0600"），默认无 */
  lift?: string;
};

export type LightBoxProps = {
  cam: Cam;
  /** 背光点（世界坐标 x, y，米），通常就是月亮或灯的位置 */
  light?: [number, number];
  /** 背光衰减半径（米），默认 .15 */
  lightR?: number;
  /** 背光颜色，默认 #ffe2ae */
  lightCol?: string;
  /** 背光总开关 0..1（开灯 / 关灯），默认 1 */
  lit?: number;
  /** 盒口顶灯 0..1：纸的正面亮度和层间投影，默认 1（不叫 key：key 是 React 保留字） */
  keyLight?: number;
  /** 环境光 0..1，默认 1 */
  amb?: number;
  /** 对焦平面的世界 z（米），默认故事层 −.062 */
  focusZ?: number;
  /** 光圈：虚化强度，默认 14（旧版 12–26） */
  aper?: number;
  /** 最大虚化（像素，1080p），默认 14 */
  maxCoc?: number;
  /** 层间投影：dy 向下偏移（米）、blur 模糊（米）、alpha 浓度 */
  shadow?: { dy?: number; blur?: number; alpha?: number };
  /** 手持微动（米），默认 .0006；0 = 完全锁定 */
  hand?: number;
  grade?: Grade;
  /** 盒外背景色（不放房间时），默认黑 */
  bg?: string;
  children?: React.ReactNode;
};

export type LampCtx = {
  W: number; H: number; f: number; t: number;
  cam: Required<Cam>;
  box: { w: number; h: number; d: number; front: number; border: number };
  light: [number, number]; lightR: number; lightCol: string; lit: number; key: number; amb: number;
  focusZ: number; aper: number; maxCoc: number; px: number;
  shadow: { dy: number; blur: number; alpha: number };
  /** 世界坐标 → 画面像素；s = 该深度上每米多少像素 */
  project: (X: number, Y: number, Z: number) => { x: number; y: number; s: number };
  /** 某个深度的虚化半径（像素） */
  coc: (Z: number) => number;
  /** 某个深度的叠放顺序 */
  zIndex: (Z: number) => number;
};

const Ctx = createContext<LampCtx | null>(null);
export const useLamp = (): LampCtx => {
  const c = useContext(Ctx);
  if (!c) throw new Error("纸雕灯影的组件要放在 <LightBox> 里面");
  return c;
};

export const LightBox: React.FC<LightBoxProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const hand = p.hand ?? 0.0006;
  const fov = p.cam.fov ?? 26;
  const cam: Required<Cam> = {
    x: p.cam.x + (vnoise(t * 0.35 + 3) - 0.5) * hand,
    y: p.cam.y + (vnoise(t * 0.35 + 17) - 0.5) * hand,
    z: p.cam.z,
    tx: (p.cam.tx ?? p.cam.x) + (vnoise(t * 0.28 + 40) - 0.5) * hand * 0.6,
    ty: (p.cam.ty ?? p.cam.y) + (vnoise(t * 0.28 + 55) - 0.5) * hand * 0.6,
    tz: p.cam.tz ?? p.cam.z - 0.6,
    fov,
  };
  const f = Math.min(W, H) / 2 / Math.tan(((fov / 2) * Math.PI) / 180);
  const dt = Math.max(0.01, cam.z - cam.tz);
  const offX = (cam.tx - cam.x) / dt, offY = (cam.ty - cam.y) / dt;
  const px = Math.min(W, H) / 1080;
  const project = (X: number, Y: number, Z: number) => {
    const d = Math.max(0.005, cam.z - Z);
    return { x: W / 2 + f * ((X - cam.x) / d - offX), y: H / 2 - f * ((Y - cam.y) / d - offY), s: f / d };
  };
  const focusZ = p.focusZ ?? -0.062;
  const aper = p.aper ?? 14, maxCoc = p.maxCoc ?? 14;
  const coc = (Z: number) => {
    const dF = Math.max(0.01, cam.z - focusZ), d = Math.max(0.01, cam.z - Z);
    return Math.min(maxCoc, aper * Math.abs(1 / dF - 1 / d)) * 0.75 * px;
  };
  const g = p.grade || {};
  const ctx: LampCtx = {
    W, H, f, t, cam, box: boxFor(W, H),
    light: p.light ?? [0, 0.05], lightR: p.lightR ?? 0.15, lightCol: p.lightCol ?? "#ffe2ae",
    lit: clamp(p.lit ?? 1), key: clamp(p.keyLight ?? 1), amb: clamp(p.amb ?? 1),
    focusZ, aper, maxCoc, px,
    shadow: { dy: p.shadow?.dy ?? 0.006, blur: p.shadow?.blur ?? 0.0035, alpha: p.shadow?.alpha ?? 0.6 },
    project, coc, zIndex: (Z: number) => Math.round(2000 + Z * 5000),
  };
  const expo = g.expo ?? 1.05, sat = g.sat ?? 1.05, con = g.contrast ?? 0.1, vig = g.vig ?? 0.42, fade = g.fade ?? 1;
  return (
    <AbsoluteFill style={{ backgroundColor: p.bg ?? "#000", overflow: "hidden" }}>
      <AbsoluteFill style={{ isolation: "isolate", filter: `brightness(${expo}) saturate(${sat}) contrast(${1 + con * 0.6})` }}>
        <Ctx.Provider value={ctx}>{p.children}</Ctx.Provider>
      </AbsoluteFill>
      {g.lift ? <AbsoluteFill style={{ backgroundColor: g.lift, mixBlendMode: "plus-lighter" }} /> : null}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse ${W > H ? "78% 98%" : "98% 78%"} at 50% 50%, rgba(0,0,0,0) 38%, rgba(0,0,0,${(vig * 0.95).toFixed(3)}) 100%)`,
        }}
      />
      {fade < 1 ? <AbsoluteFill style={{ backgroundColor: "#000", opacity: 1 - clamp(fade) }} /> : null}
    </AbsoluteFill>
  );
};

/**
 * 开灯时间表（旧版 S01 的数字）：t 是镜头内秒数，t0 是按下开关的时刻，speed > 1 加快。
 * 用法：const L = lampOn(t, 0.2); <LightBox lit={L.lit} keyLight={L.key} amb={L.amb} …>，每层 Sheet lit={L.layer(i)}，窗 glowLit={L.windows}
 */
export const lampOn = (t: number, t0 = 0, speed = 1) => {
  const T = (a: number) => t0 + a / speed;
  return {
    /** 月亮（.5–3.2 s） */
    moon: ss(seg(t, T(0.5), T(3.2))),
    /** 天幕亮度（.8–3.5 s，从 .03 起） */
    sky: 0.03 + 0.97 * ss(seg(t, T(0.8), T(3.5))),
    /** 背光总开关（和月亮同步） */
    lit: ss(seg(t, T(0.5), T(3.2))),
    /** 第 i 层（从后往前数，0 = 最后层）的透光：1.2 s 起每层错开 .42 s，各 2.4 s */
    layer: (i: number) => ss(seg(t, T(1.2 + i * 0.42), T(3.6 + i * 0.42))),
    /** 环境光（1.5–4.5 s） */
    amb: ss(seg(t, T(1.5), T(4.5))),
    /** 盒口顶灯（3.4–6.2 s） */
    key: ss(seg(t, T(3.4), T(6.2))),
    /** 树上的花、近处的小光（3.5–6 s） */
    small: ss(seg(t, T(3.5), T(6))),
    /** 窗户（5.2–7.2 s） */
    windows: ss(seg(t, T(5.2), T(7.2))),
    /** 灯笼（6–8 s），带闪烁 */
    lanterns: ss(seg(t, T(6), T(8))) * flicker(t),
  };
};

/** 关灯：开灯的反过程（d 秒内全部熄灭，窗最先、月亮最后） */
export const lampOff = (t: number, t0: number, d = 2.4) => {
  const k = (a: number, b: number) => 1 - ss(seg(t, t0 + a * d, t0 + b * d));
  return { windows: k(0, 0.35), lanterns: k(0, 0.3), small: k(0.1, 0.4), key: k(0.2, 0.7), layer: (i: number) => k(0.3 + 0.05 * (6 - i), 0.85), amb: k(0.4, 0.9), lit: k(0.5, 1), moon: k(0.55, 1), sky: 0.03 + 0.97 * k(0.6, 1) };
};
