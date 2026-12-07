// 一个镜头的画面：GL 合成的静态页（纸 × 淡彩 × 墨线）→ 页面坐标里的动态层（人物、道具、风、手写字）→ 纸纹乘在最上面（人物也带纸纹）。
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import { Arrival, arrivalField } from "./arrival";
import { Cam, compositor } from "./compositor";
import { PAPER, n2, rgba, rng } from "./core";
import { Page } from "./page";
import { HAND_FONT } from "./text";
import { boilOf, unitOf } from "./camera";

export type ShotInfo = {
  /** 这一帧的镜头 */
  cam: Cam;
  /** boilOf(t)：人物、道具的沸腾种子 */
  boil: number;
  width: number;
  height: number;
  /** 1 页面像素 = unit × cam.z 屏幕像素 */
  unit: number;
};
export type SketchShotProps = {
  page: Page;
  /** 颜色到达场；不传 = 整页一开始就是彩色 */
  arrival?: Arrival;
  /** 镜头：固定值或按秒算的函数 */
  camera: Cam | ((t: number) => Cam);
  /** 动态层，页面坐标（已经套好镜头变换）：人物、道具、风线、手写字 */
  draw?: (ctx: CanvasRenderingContext2D, t: number, info: ShotInfo) => void;
  /** 镜头内时间的偏移（秒）：t = 帧 / fps + offset */
  offset?: number;
  /** 纸纹强度（默认 1） */
  tooth?: number;
  children?: React.ReactNode;
};

let TOOTH: HTMLCanvasElement | null = null;
/** 纸纹贴图（512 × 512，确定性），乘法叠在最上面 */
function toothTile() {
  if (TOOTH) return TOOTH;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d") as CanvasRenderingContext2D;
  const im = x.createImageData(512, 512);
  const R = rng(77);
  for (let j = 0; j < 512; j++)
    for (let i = 0; i < 512; i++) {
      const v = n2(i * 0.35, j * 0.35, 3) * 0.6 + n2(i * 0.09, j * 0.09, 5) * 0.4;
      const g = 255 - Math.max(0, v - 0.55) * 55 - (R() < 0.004 ? 25 : 0);
      const k = (j * 512 + i) * 4;
      im.data[k] = g;
      im.data[k + 1] = g * 0.995;
      im.data[k + 2] = g * 0.985;
      im.data[k + 3] = 255;
    }
  x.putImageData(im, 0, 0);
  TOOTH = c;
  return c;
}

export const SketchShot: React.FC<SketchShotProps> = ({ page, arrival, camera, draw, offset = 0, tooth = 1, children }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps + offset;
  const unit = unitOf(width, height);
  const arr = useMemo(() => arrival ?? arrivalField(page.W, page.H, []), [arrival, page]);
  const gl = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return { c, comp: compositor(c, page, arr, unit) };
  }, [page, arr, width, height, unit]);
  const ref = useRef<HTMLCanvasElement>(null);
  const [handle] = useState(() => delayRender("钢笔淡彩：等字体"));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const done = () => {
      setReady(true);
      continueRender(handle);
    };
    document.fonts.load(`300 40px ${HAND_FONT}`).then(done, done);
  }, [handle]);

  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d") as CanvasRenderingContext2D;
    const cam0 = typeof camera === "function" ? camera(t) : camera;
    const cam: Cam = { rot: 0, ...cam0 };
    const z = cam.z * unit, c = Math.cos(cam.rot ?? 0), s = Math.sin(cam.rot ?? 0);
    const toPage = () => ctx.setTransform(z * c, z * s, -z * s, z * c, width / 2 - z * (c * cam.cx - s * cam.cy), height / 2 - z * (s * cam.cx + c * cam.cy));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    if (gl.comp) {
      gl.comp(cam, t);
      ctx.drawImage(gl.c, 0, 0);
    } else {
      // 没有 WebGL 时的退路：纸色 + 颜色层乘上去（没有洇开和笔顺）
      ctx.fillStyle = rgba(PAPER);
      ctx.fillRect(0, 0, width, height);
      toPage();
      ctx.globalCompositeOperation = "multiply";
      ctx.drawImage(page.color, 0, 0);
      ctx.globalCompositeOperation = "source-over";
    }
    toPage();
    if (draw) draw(ctx, t, { cam, boil: boilOf(t), width, height, unit });
    // 纸纹：页面坐标里铺（随镜头移动），人物也带纸纹
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = Math.min(1, tooth);
    const pat = ctx.createPattern(toothTile(), "repeat");
    if (pat) {
      const k = 0.8;
      ctx.setTransform(z * c * k, z * s * k, -z * s * k, z * c * k, width / 2 - z * (c * cam.cx - s * cam.cy), height / 2 - z * (s * cam.cx + c * cam.cy));
      ctx.fillStyle = pat;
      const iz = 1 / (z * k), span = Math.max(width, height) * 1.5 * iz;
      ctx.fillRect(cam.cx / k - span / 2, cam.cy / k - span / 2, span, span);
    }
    ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }, [t, ready, gl, camera, draw, page, width, height, unit, tooth]);

  return (
    <AbsoluteFill style={{ backgroundColor: rgba(PAPER) }}>
      <canvas ref={ref} width={width} height={height} style={{ width, height, display: "block" }} />
      {children}
    </AbsoluteFill>
  );
};
