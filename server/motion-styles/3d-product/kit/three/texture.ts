// 贴图：只从 public/ 取（staticFile），sRGB；加载期间 delayRender，加载完手动让画布重画一帧。
// 没有图时用程序渐变贴图（CanvasTexture，确定性）。
import * as THREE from "three";
import { useEffect, useMemo, useRef, useState } from "react";
import { staticFile, useDelayRender } from "remotion";
import { useThree } from "@react-three/fiber";

/**
 * 用户图片 → 贴图（屏幕截图、标签 Logo）。src 是 public/ 下的路径，例如 "gen/screen.png"。
 * 只能在画布（ProductStage）里调用。失败会 cancelRender。
 */
export function useImageTexture(src?: string | null): THREE.Texture | null {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const advance = useThree((s) => s.advance);
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  const hold = useRef<number | null>(null);
  useEffect(() => {
    if (!src) { setTex(null); return; }
    hold.current = delayRender(`texture ${src}`);
    let alive = true;
    new THREE.TextureLoader().loadAsync(staticFile(src)).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 1;
      if (alive) setTex(t);
      else if (hold.current !== null) { continueRender(hold.current); hold.current = null; }
    }).catch((e) => cancelRender(e));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  // 贴图到了：画布不会自己重画（渲染时 frameloop=never），手动推一帧再放行
  useEffect(() => {
    if (!tex || hold.current === null) return;
    advance(1);
    continueRender(hold.current);
    hold.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tex]);
  return tex;
}

/**
 * 程序渐变贴图（屏幕壁纸、标签底色）：几个色标从上到下（angle 度旋转），确定性，不联网。
 * 可选 blocks：画几块半透明圆角矩形当"界面"的占位，让屏幕不是一张纯渐变。
 */
export function useGradientTexture(colors: string[], angle = 90, blocks = 0, w = 512, h = 1024): THREE.CanvasTexture {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d")!;
    const a = (angle * Math.PI) / 180, cx = w / 2, cy = h / 2, r = Math.hypot(w, h) / 2;
    const grad = g.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    colors.forEach((col, i) => grad.addColorStop(i / Math.max(1, colors.length - 1), col));
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const rr = (x: number, y: number, bw: number, bh: number, rad: number) => { g.beginPath(); g.roundRect(x, y, bw, bh, rad); g.fill(); };
    if (blocks > 0) {
      g.fillStyle = "rgba(255,255,255,0.14)";
      const pad = w * 0.08, bw = w - pad * 2, bh = h * 0.1, gap = h * 0.03;
      for (let i = 0; i < blocks; i++) rr(pad, h * 0.18 + i * (bh + gap), i === 0 ? bw : bw * (0.55 + 0.45 * ((i * 7) % 3) / 2), bh, w * 0.03);
      g.fillStyle = "rgba(255,255,255,0.35)";
      rr(pad, h * 0.08, w * 0.3, h * 0.035, w * 0.012);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 1;
    return t;
  }, [colors.join(","), angle, blocks, w, h]);
}
