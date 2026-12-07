// 镜头外壳：一块画布 = 场景层（布景 + 角色 + 字卡字幕）→ 胶片后期合成。画面只由当前帧决定。
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import { BG } from "./theme";
import { Tempo, makeTempo } from "./lib";
import { Toon, Mat } from "./toon";
import { SetDef, PaintedSet, paintSet } from "./bg";
import { FilmOpts, Gate, filmPost, gateOf } from "./film";
import { captionPlate, textWidth } from "./ui";
import { SAFE } from "../../slate/captions";

/** 机位：世界点 (x, y) 对准片门中心，z 缩放（1 = 1080p 下 1 世界单位 = 1 像素） */
export type Cam = { x: number; y: number; z: number };
export type Line = { text: string; from: number; to: number };

export type Stage = {
  g: CanvasRenderingContext2D;
  /** 画笔（矩阵、boil、恒定线宽） */
  T: Toon;
  /** 镜头内连续时间（秒）：机位、iris、卷帘用它（逐帧平滑） */
  t: number;
  /** 拍两格后的时间（12 张/秒）：角色表演、呼吸、群演用它 */
  tq: number;
  frame: number; fps: number;
  /** 镜头时长（秒） */
  dur: number;
  tempo: Tempo;
  /** 呼吸相位 −1..1（拍点拉长、反拍压扁，已按拍两格取样） */
  b: number;
  /** 拍两格后的拍数 */
  beats: number;
  /** 片门虚拟尺寸（横屏 1440×1080，竖屏 1080×1440） */
  VW: number; VH: number;
  gate: Gate;
  /** 画布景并设机位；set = sets 里的名字，null = 平涂底色。squash = 整面背景随拍压扁（高潮用 ~0.025），绕 pivotY（世界 y） */
  camera: (set: string | null, cam: Cam, o?: { squash?: number; pivotY?: number; fill?: string }) => void;
  /** 切到屏幕坐标（片门虚拟像素），画片名卡、iris、跳跳球 */
  screen: () => void;
  /** 当前机位下世界点 → 屏幕虚拟坐标 */
  toScreen: (x: number, y: number) => [number, number];
};

export type RubberHoseShotProps = {
  draw: (s: Stage) => void;
  /** 本镜用到的布景（定义成模块常量，按对象缓存，只画一次） */
  sets?: Record<string, SetDef>;
  /** 字幕（captionsOf 的分句，秒，相对镜头开头）：画成播音员字卡，跟着片门一起抖 */
  captions?: Line[];
  /** 字卡位置：bottom（默认）/ top（动作在下半时）；也可以按时间返回 */
  captionPos?: "bottom" | "top" | ((t: number) => "bottom" | "top");
  /** 胶片瑕疵种子：每镜不同（写镜头号） */
  seed?: number;
  /** 节拍（默认 144 BPM：1 拍 = 5 张） */
  bpm?: number;
  /** 胶片后期参数 */
  film?: FilmOpts;
  /** 镜头第一帧片门跳 3 像素（剪接跳），默认 true */
  cutJump?: boolean;
  /** 线条抖动幅度（像素，默认 1.2；0 = 不抖） */
  boil?: number;
};

const FAM = '"Noto Sans CJK SC"';
let fontsPromise: Promise<unknown> | null = null;
const loadFonts = () => {
  if (!fontsPromise) {
    fontsPromise = typeof document === "undefined" ? Promise.resolve() : Promise.all([500, 700, 900].map((w) => document.fonts.load(`${w} 40px ${FAM}`, "字幕片名ABC123"))).catch(() => undefined);
  }
  return fontsPromise;
};

const setCache = new Map<SetDef, Map<number, PaintedSet>>();
const getSet = (def: SetDef, u: number) => {
  let m = setCache.get(def);
  if (!m) { m = new Map(); setCache.set(def, m); }
  let ps = m.get(u);
  if (!ps) { ps = paintSet(def, u); m.set(u, ps); }
  return ps;
};

/** 把一句太长的字幕拆成两行（优先在标点处） */
const splitLine = (s: string): string[] => {
  const mid = s.length / 2;
  let best = -1;
  for (let i = 1; i < s.length - 1; i++) if ("，、；：,;: ".includes(s[i]) && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  const at = best > 0 && Math.abs(best - mid) < s.length * 0.3 ? best + 1 : Math.ceil(mid);
  return [s.slice(0, at), s.slice(at)];
};
const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

export function drawCaptions(T: Toon, captions: Line[], t: number, VW: number, VH: number, pos: "bottom" | "top", gate?: Gate) {
  if (!captions.length || t < captions[0].from) return;
  let cur: Line | null = null; // 两句之间保留上一句，最后一句停 max(1.8 秒, 说完 + 0.6 秒) 后整块消失
  for (const c of captions) if (t >= c.from) cur = c;
  const last = captions[captions.length - 1];
  if (cur === last && t > Math.max(last.from + 1.8, last.to + 0.6)) return;
  if (!cur) return;
  // Short-video safe zone (SAFE is frame pixels; captions draw in gate units: frame = gate.x/y + v * gate.u)
  let sl = 0, sr = VW, st = 0, sb = VH;
  if (gate) {
    const FW = gate.x * 2 + gate.w, FH = gate.y * 2 + gate.h;
    sl = (SAFE.left - gate.x) / gate.u; sr = (FW - SAFE.right - gate.x) / gate.u;
    st = (SAFE.top - gate.y) / gate.u; sb = (FH - SAFE.bottom - gate.y) / gate.u;
  }
  const zoned = !!gate && SAFE.left + SAFE.right > 0;
  const maxW = Math.min(VW * 0.86, zoned ? sr - sl - 24 : Infinity), base = 38;
  const fit = (s: string) => {
    const w = textWidth(T, s, base);
    if (w + base * 3.05 <= maxW) return { size: base, lines: [s] };
    const s2 = Math.max(32, Math.floor((base * (maxW - base * 3.05)) / w));
    if (textWidth(T, s, s2) + s2 * 3.05 <= maxW) return { size: s2, lines: [s] };
    return { size: 32, lines: splitLine(s) };
  };
  // 字卡宽度按本镜最长的一句定，整镜不变（框常驻、只换字）
  let w = 0;
  for (const c of captions) { const f = fit(clean(c.text)); w = Math.max(w, Math.max(...f.lines.map((l) => textWidth(T, l, f.size))) + f.size * 3.05); }
  w = Math.min(maxW, Math.max(w, VW * 0.4));
  const f = fit(clean(cur.text));
  const h = f.size * 1.9 + (f.lines.length - 1) * f.size * 1.32;
  const cy = pos === "top"
    ? Math.max(40 + h / 2, gate && SAFE.top ? st + 24 + h / 2 : -Infinity)
    : Math.min(VH - 40 - h / 2, gate && SAFE.bottom ? sb - 24 - h / 2 : Infinity);
  captionPlate(T, f.lines, zoned ? (sl + sr) / 2 : VW / 2, cy, { size: f.size, w });
}

export const RubberHoseShot: React.FC<RubberHoseShotProps> = ({ draw, sets, captions, captionPos = "bottom", seed = 0, bpm = 144, film, cutJump = true, boil = 1.2 }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  const [handle] = useState(() => delayRender("rubber-hose: fonts"));
  const [ready, setReady] = useState(false);
  useEffect(() => { loadFonts().then(() => { setReady(true); continueRender(handle); }); }, [handle]);
  const gate = useMemo(() => gateOf(width, height), [width, height]);
  const scene = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas"); c.width = width; c.height = height; return c;
  }, [width, height]);
  const tempo = useMemo(() => makeTempo(bpm), [bpm]);

  useLayoutEffect(() => {
    const cv = ref.current;
    if (!ready || !cv || !scene) return;
    const g = scene.getContext("2d") as CanvasRenderingContext2D;
    const main = cv.getContext("2d") as CanvasRenderingContext2D;
    const t = frame / fps, tq = tempo.q(t), u = gate.u;
    const VW = gate.w / u, VH = gate.h / u, gcx = gate.x + gate.w / 2, gcy = gate.y + gate.h / 2;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = "none"; g.fillStyle = "#000"; g.fillRect(0, 0, width, height);
    const screenM: Mat = [u, 0, 0, u, gate.x, gate.y];
    const T = new Toon(g, screenM, u, t, boil);
    let camM: Mat = screenM;
    const s: Stage = {
      g, T, t, tq, frame, fps, dur: durationInFrames / fps, tempo, b: tempo.breath(t), beats: tempo.beats(tq), VW, VH, gate,
      camera: (set, cam, o = {}) => {
        const z = cam.z * u;
        camM = [z, 0, 0, z, gcx - cam.x * z, gcy - cam.y * z];
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = o.fill ?? BG.wall; g.fillRect(gate.x, gate.y, gate.w, gate.h);
        const def = set && sets ? sets[set] : undefined;
        if (def) {
          const ps = getSet(def, u);
          g.setTransform(camM[0], 0, 0, camM[3], camM[4], camM[5]);
          if (o.squash) { const py = o.pivotY ?? def.y1; g.translate(0, py); g.scale(1 - o.squash * 0.4, 1 + o.squash); g.translate(0, -py); }
          g.drawImage(ps.cv, def.x0, def.y0, def.x1 - def.x0, def.y1 - def.y0);
        }
        g.restore();
        T.setBase(camM);
      },
      screen: () => { T.setBase(screenM); },
      toScreen: (x, y) => [(camM[0] * x + camM[4] - gate.x) / u, (camM[3] * y + camM[5] - gate.y) / u],
    };
    draw(s);
    if (captions && captions.length) {
      T.setBase(screenM);
      drawCaptions(T, captions, t, VW, VH, typeof captionPos === "function" ? captionPos(t) : captionPos, gate);
    }
    filmPost(main, scene, t, width, height, { seed, jump: cutJump && frame === 0 ? 3 : 0, ...film });
  }, [frame, ready, scene, width, height, fps, durationInFrames, gate, tempo, draw, sets, captions, captionPos, seed, film, cutJump, boil]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <canvas ref={ref} width={width} height={height} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
};
