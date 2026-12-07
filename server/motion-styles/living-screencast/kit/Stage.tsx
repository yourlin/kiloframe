// 舞台：世界层（桌面 + 应用窗口，跟镜头走）→ 精灵层（像素角色、光标，跟镜头走）→ HUD 层（不跟镜头）。
// 亮暗主题切换时，世界画两遍，上面一层用圆形遮罩揭开（"整支片子换了状态"）。
// 方向模糊加在没有变换的外层包裹上，只有甩镜时才有。
import React, { createContext, useContext, useId } from "react";
import { AbsoluteFill } from "remotion";
import { Cam, camBlur } from "./camera";
import { useShot } from "./motion";
import { DARK, FONT, LIGHT, Palette, Pt } from "./theme";

export type ThemeName = "light" | "dark";
/** 主题状态：base 是底层主题；over 给了就在 at 处画半径 r 的圆，圆里是 over 主题 */
export type ThemeState = { base: ThemeName; over?: ThemeName; at?: Pt; r?: number };

type Ctx = { cam: Cam; camAt: (t: number) => Cam; W: number; H: number; pal: Palette; dark: boolean };
const StageCtx = createContext<Ctx | null>(null);
/** 镜头、尺寸和当前主题（光标、HUD 要用） */
export const useStage = (): Ctx => {
  const c = useContext(StageCtx);
  if (!c) throw new Error("useStage 只能在 <ScreencastStage> 里面用");
  return c;
};
const PalCtx = createContext<Palette>(LIGHT);
/** 当前图层的配色（界面组件内部用；主题揭开时两层各拿各的） */
export const usePalette = () => useContext(PalCtx);
export const palOf = (n: ThemeName) => (n === "dark" ? DARK : LIGHT);

export type ScreencastStageProps = {
  /** 镜头轨道（camTrack 的返回值） */
  cam: (t: number) => Cam;
  /** 世界：桌面、窗口、界面。主题揭开时会画两遍，所以写成函数，用 usePalette() 取色 */
  world: () => React.ReactNode;
  /** 精灵层（世界坐标，跟镜头走，不随主题重画）：Actor、Cursor、像素道具 */
  sprites?: React.ReactNode;
  /** HUD（屏幕坐标，世界单位）：字幕、章节胶囊、按键、快进标签、聚光、转场 */
  hud?: React.ReactNode;
  /** 主题状态，默认亮色 */
  theme?: ThemeState;
  /** 方向模糊强度，0 关闭，默认 1 */
  motionBlur?: number;
};

export const ScreencastStage: React.FC<ScreencastStageProps> = ({ cam, world, sprites, hud, theme = { base: "light" }, motionBlur = 1 }) => {
  const { t, u, W, H } = useShot();
  const c = cam(t);
  const id = useId().replace(/:/g, "");
  const [bx, by] = motionBlur > 0 ? camBlur(cam, t, motionBlur) : [0, 0];
  const blur = bx > 0.6 || by > 0.6;
  const tf = `translate(${W / 2}px, ${H / 2}px) scale(${c.z}) translate(${-c.x}px, ${-c.y}px)`;
  const layer: React.CSSProperties = { position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "0 0", transform: tf };
  const base = palOf(theme.base), over = theme.over ? palOf(theme.over) : null;
  const r = theme.r ?? 0, at = theme.at ?? { x: W / 2, y: H / 2 };
  // HUD 跟着"大部分画面"的主题走：揭开的圆超过半屏就算换了
  const hudPal = over && r > Math.hypot(W, H) * 0.6 ? over : base;
  return (
    <AbsoluteFill style={{ background: base.w0, overflow: "hidden", fontFamily: FONT.ui }}>
      <svg width={0} height={0} style={{ position: "absolute" }}>
        <filter id={`mb${id}`} x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation={`${(bx * u).toFixed(2)} ${(by * u).toFixed(2)}`} />
        </filter>
      </svg>
      <StageCtx.Provider value={{ cam: c, camAt: cam, W, H, pal: hudPal, dark: hudPal.dark }}>
        <div style={{ position: "absolute", inset: 0, filter: blur ? `url(#mb${id})` : undefined }}>
          <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${u})`, transformOrigin: "0 0" }}>
            <PalCtx.Provider value={base}>
              <div style={{ ...layer, color: base.ink }}>{world()}</div>
            </PalCtx.Provider>
            {over && r > 0 ? (
              <PalCtx.Provider value={over}>
                <div style={{ ...layer, color: over.ink, clipPath: `circle(${r}px at ${at.x}px ${at.y}px)` }}>{world()}</div>
              </PalCtx.Provider>
            ) : null}
            <PalCtx.Provider value={hudPal}>
              <div style={layer}>{sprites}</div>
            </PalCtx.Provider>
          </div>
        </div>
        <PalCtx.Provider value={hudPal}>
          <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${u})`, transformOrigin: "0 0" }}>{hud}</div>
        </PalCtx.Provider>
      </StageCtx.Provider>
    </AbsoluteFill>
  );
};

/**
 * 主题揭开的半径曲线（照旧版）：从 t0 起 dur 秒，半径从 20 涨到 rMax（ease-in 的 0.8 次方：先慢后快、铺满全屏）。
 * 返回 ThemeState。dur 结束后 base 换成 to。
 */
export function themeReveal(t: number, o: { t0: number; dur?: number; from: ThemeName; to: ThemeName; at: Pt; rMax?: number; ease?: "in" | "out" }): ThemeState {
  const dur = o.dur ?? 1.5, rMax = o.rMax ?? 3200;
  if (t < o.t0) return { base: o.from };
  if (t >= o.t0 + dur) return { base: o.to };
  const k = (t - o.t0) / dur;
  const e = o.ease === "out" ? 1 - Math.pow(1 - k, 3) : Math.pow(Math.pow(k, 3), 0.8);
  return { base: o.from, over: o.to, at: o.at, r: rMax * e + (o.ease === "out" ? 10 : 20) };
}
