// 字体加载与文字测量。Jost（数字）和 Noto Sans CJK SC（中文）由渲染器随镜头打包（字体目录，启动时下载到本地），这里只等它们就绪。
// 模块加载时就 delayRender，字体就绪前不会截帧；<IsoFrame> 在字体就绪前只画地面。
import { continueRender, delayRender } from "remotion";
import { CN, NUM } from "./theme";

let ready = false;
const listeners = new Set<() => void>();
export const fontsReady = () => ready;
export function onFontsReady(fn: () => void) {
  if (ready) { fn(); return () => {}; }
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

async function load() {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return;
  await Promise.all([
    document.fonts.load(`400 40px Jost`, "0123456789,.%"),
    document.fonts.load(`600 40px Jost`, "0123456789"),
    document.fonts.load(`400 40px "Noto Sans CJK SC"`, "中文字体"),
    document.fonts.load(`700 40px "Noto Sans CJK SC"`, "中文字体"),
  ]);
}

if (typeof document !== "undefined") {
  const handle = delayRender("加载 Jost / Noto Sans CJK SC 字体");
  load()
    .catch((e) => console.warn("[iso-kit] 字体加载失败，改用后备字体", e))
    .finally(() => {
      ready = true;
      measureCache.clear();
      listeners.forEach((f) => f());
      listeners.clear();
      continueRender(handle);
    });
}

// ---------- 文字测量 ----------
const measureCache = new Map<string, number>();
let ctx: CanvasRenderingContext2D | null = null;
/** 测文字宽度（px）。font 例：`700 36px ${CN}`；letterSpacing 为每字额外间距 px */
export function textWidth(s: string, font: string, letterSpacing = 0): number {
  const key = font + "|" + letterSpacing + "|" + s;
  const hit = measureCache.get(key);
  if (hit !== undefined) return hit;
  let w: number;
  if (typeof document !== "undefined") {
    if (!ctx) ctx = document.createElement("canvas").getContext("2d");
    ctx!.font = font;
    w = ctx!.measureText(s).width + letterSpacing * [...s].length;
  } else {
    // 估算：全角 1em，其余 0.56em
    const size = parseFloat(/(\d+(\.\d+)?)px/.exec(font)?.[1] ?? "40");
    w = [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e80 ? 1 : 0.56), 0) * size + letterSpacing * [...s].length;
  }
  if (ready) measureCache.set(key, w);
  return w;
}
export const cnFont = (size: number, weight = 500) => `${weight} ${size}px ${CN}`;
export const numFont = (size: number, weight = 400) => `${weight} ${size}px ${NUM}`;
